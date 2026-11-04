// Run against a local Mock demo. Uses synthetic data; creates new sessions only.
// PLAYWRIGHT_MODULE may point to an isolated playwright-core installation.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const demos = require('../src/lib/demo-data.json');
const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Local demo only');
const out = path.resolve(__dirname, '../artifacts', `advisor-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const checks = {}, errors = [];

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
  page.on('pageerror', e => errors.push(e.message));
  const sidebar = page.getByRole('complementary', { name: '个人方案侧栏' });
  const active = page.locator('.active-advisor-card');
  async function get(url) { const response = await page.request.get(`${base}/backend${url}`); assert(response.ok()); return response.json(); }
  function sessionId() { return new URL(page.url()).searchParams.get('session'); }
  async function state() { return get(`/api/sessions/${sessionId()}`); }
  async function stable() { await page.locator('.working-indicator').waitFor({ state: 'hidden' }); }
  async function restored() { await page.reload(); await page.getByText('已恢复上次评估进度', { exact: true }).waitFor(); }
  async function noPack() { assert.equal(await sidebar.locator('.pack-section').count(), 0); }
  async function shot(name) { await page.screenshot({ path: path.join(out, `${name}.png`), animations: 'disabled' }); }
  async function preset(name) {
    const tools = page.locator('.demo-tools');
    if (await tools.getAttribute('open') === null) await tools.locator('summary').click();
    await tools.getByRole('button', { name, exact: true }).click(); await stable();
  }
  async function describe(text) { await page.locator('#advisor-message').fill(text); await page.getByRole('button', { name: '发送', exact: true }).click(); await stable(); }
  async function quick() { const panel = active.locator('.advisor-actions'); if (await panel.getAttribute('open') === null) await panel.locator('summary').click(); }
  async function generate() { await page.getByRole('button', { name: '查看我的演示方案', exact: true }).click(); await sidebar.getByRole('heading', { name: '已选 Demo 营养组合' }).waitFor(); }
  async function download(scope, name) {
    const pending = page.waitForEvent('download');
    await scope.getByRole('button', { name: '下载完整演示记录（JSON）', exact: true }).click();
    const item = await pending; const file = path.join(out, name); await item.saveAs(file);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  try {
    for (let attempt = 0; attempt < 30; attempt++) {
      const response = await page.request.get(`${base}/backend/health`).catch(() => null);
      if (response?.ok()) break;
      if (attempt === 29) throw new Error('Demo health check did not become ready');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    await page.goto(base);
    assert.equal((await get('/health')).language_provider, 'mock');
    await page.getByRole('button', { name: '开始引导评估', exact: true }).click();
    await page.getByRole('button', { name: '使用标准测评', exact: true }).click();
    await active.getByLabel('年龄', { exact: true }).fill('26');
    await active.getByRole('button', { name: '确认，继续', exact: true }).click(); await stable();
    assert.match(await page.locator('.advisor-history').innerText(), /26 岁/);
    const standard = await state(), id = sessionId();
    await noPack(); await restored();
    assert.equal((await state()).active_question.instance_id, standard.active_question.instance_id);
    assert.equal(await page.locator('.chat-turn').count(), 1);
    await active.getByRole('button', { name: '用一句话回答', exact: true }).click();
    await describe(demos.mockExamples[0].text);
    assert.equal(sessionId(), id);
    await noPack(); await restored();
    assert((await state()).pending_proposal);
    await shot('confirmation-desktop');
    await active.getByRole('button', { name: '确认并继续', exact: true }).click(); await stable();
    checks.standard_to_ai_same_session_and_restore = true;

    const config = await get('/api/config');
    const answers = { ...demos.presets.find(p => p.id === 'P07').updates, primary_goal: 'sleep_energy', sleep_hours: 6, sleep_quality: 'unrested', late_caffeine: false };
    let answered = 0;
    while ((await state()).active_question) {
      const q = (await state()).active_question;
      const field = config.fields.fields.find(f => f.id === q.feature_id);
      const value = answers[field.id]; assert.notEqual(value, undefined, field.id);
      const bubble = active.locator('.chat-assistant-message');
      await bubble.getByRole('heading', { name: q.text, exact: true }).waitFor(); await noPack();
      assert.equal(await page.locator('#advisor-message').isVisible(), true);
      if (!answered) {
        const beforeClick = (await get(`/api/sessions/${sessionId()}/audit`)).llm_calls.length;
        await shot('followup-chat-desktop');
        checks.calls_before_options = beforeClick;
      }
      if (Array.isArray(value)) {
        for (const choice of value.length ? value.map(v => q.options[v]) : ['没有']) await bubble.getByRole('button', { name: choice, exact: true }).click();
        if (value.length) await bubble.getByRole('button', { name: '发送选择', exact: true }).click();
      } else {
        const label = typeof value === 'boolean' ? value ? '是' : '否' : q.options[value];
        assert(label, `${field.id}: ${value}`); await bubble.getByRole('button', { name: label, exact: true }).click();
      }
      await stable();
      assert(++answered < 25);
    }
    assert.equal((await state()).assessment.status, 'READY_FOR_DEMO');
    await sidebar.getByRole('heading', { name: '已选 Demo 营养组合' }).waitFor(); await shot('result-desktop');
    const beforeExplanation = await state();
    await quick(); await active.getByRole('button', { name: '为什么推荐这些？', exact: true }).click();
    await active.getByText('这份方案的依据', { exact: true }).waitFor();
    assert.deepEqual(await state(), beforeExplanation);
    await restored(); assert.equal((await state()).current_run_id, beforeExplanation.current_run_id);
    checks.full_mock_assessment_and_readonly_explanation = { passed: true, answered };
    assert.equal((await get(`/api/sessions/${sessionId()}/audit`)).llm_calls.length, checks.calls_before_options);
    checks.options_do_not_call_model = true;

    await preset('多候选与预算调整'); await generate();
    assert.match(await sidebar.locator('.pack-total').innerText(), /250/);
    const initial = await download(sidebar, 'current.json'); assert.equal(initial.run_view.is_current, true);
    await quick(); await active.getByRole('button', { name: '调整预算', exact: true }).click();
    await active.getByRole('button', { name: '控制在 ¥200 / 月', exact: true }).click();
    await sidebar.locator('.pack-total').getByText('¥160', { exact: false }).waitFor();
    await describe(demos.mockExamples[5].text); await noPack();
    await active.getByLabel('更新为新的情况', { exact: true }).waitFor();
    await restored(); await noPack();
    await active.getByLabel('更新为新的情况', { exact: true }).check();
    await active.getByRole('button', { name: '确认并继续', exact: true }).click(); await stable();
    await sidebar.locator('.pack-total').getByText('¥150', { exact: false }).waitFor();
    assert(!/Omega-3/.test(await sidebar.locator('.pack-section').innerText()));
    const history = sidebar.locator('.history-card'); await history.locator('summary').click();
    assert.equal((await download(history, 'historical.json')).run_view.is_current, false);
    await history.locator('summary').click();
    checks.budget_conflict_invalidation_and_exports = true;

    await page.setViewportSize({ width: 390, height: 844 });
    await active.getByRole('link', { name: '查看个人方案 ↓', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('personal-plan').getBoundingClientRect().top < 60);
    await shot('result-mobile');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await preset('无需新增补充剂'); await generate();
    await sidebar.getByRole('heading', { name: '这一次，可以不添加。', exact: true }).waitFor();
    assert.equal((await download(sidebar, 'empty.json')).run_view.run.daily_plan.lines.length, 0);
    await restored(); await sidebar.getByRole('heading', { name: '这一次，可以不添加。', exact: true }).waitFor();
    await preset('专业确认'); await active.getByRole('heading', { name: /当前情况超出本 Demo/ }).waitFor(); await noPack();
    await restored(); await active.getByRole('heading', { name: /当前情况超出本 Demo/ }).waitFor(); await noPack();
    await preset('信息不足'); await active.getByRole('heading', { name: /还需要一些信息/ }).waitFor(); await noPack();
    await restored(); await active.getByRole('button', { name: '继续测评', exact: true }).click(); await stable();
    assert((await state()).active_question);
    checks.mobile_empty_review_incomplete_resume = true;

    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByRole('button', { name: 'ABL，返回首页', exact: true }).click();
    await page.getByRole('button', { name: '直接告诉 AI 我的情况', exact: true }).click();
    await describe('这是一条不在 Mock 预设中的虚构测试描述。');
    await active.getByRole('heading', { name: '暂时无法自动整理这段描述。', exact: true }).waitFor(); await noPack();
    const failed = await state(); assert.equal(Object.keys(failed.assessment.profile.fields).length, 0);
    await restored(); await active.getByRole('button', { name: '重新尝试', exact: true }).click(); await stable();
    await active.getByRole('heading', { name: '暂时无法自动整理这段描述。', exact: true }).waitFor();
    await active.getByRole('button', { name: '放弃这段描述', exact: true }).click(); await stable();
    assert((await state()).active_question);
    checks.fallback_refresh_retry_discard = true;

    // Lose the HTTP response after the server has accepted an answer; retry must keep request ID.
    await page.getByRole('button', { name: '使用标准测评', exact: true }).click();
    const beforeLostResponse = await state();
    const bodies = []; let lost = false;
    await page.route('**/backend/api/sessions/*/answers', async route => {
      bodies.push(route.request().postDataJSON());
      if (!lost) { lost = true; await route.fetch(); await route.abort('failed'); }
      else await route.continue();
    });
    await active.getByLabel('年龄', { exact: true }).fill('26');
    await active.getByRole('button', { name: '确认，继续', exact: true }).click();
    await page.getByRole('button', { name: '重试并确认操作', exact: true }).waitFor(); await noPack();
    await page.getByRole('button', { name: '重试并确认操作', exact: true }).click(); await stable();
    await page.getByRole('button', { name: '重试并确认操作', exact: true }).waitFor({ state: 'hidden' });
    assert.equal(bodies.length, 2); assert.equal(bodies[0].request_id, bodies[1].request_id);
    const recovered = await state();
    assert.equal(recovered.assessment.profile.version, beforeLostResponse.assessment.profile.version + 1);
    assert.equal(recovered.assessment.profile.fields.age.value, 26);
    checks.lost_response_retry_same_request_id = true;
    const saved = sessionId();
    const savedTurns = await page.locator('.chat-turn').count();
    await page.goto(base);
    await page.getByText('已恢复上次评估进度', { exact: true }).waitFor();
    await page.locator('.toolbar-profile > summary').click();
    assert.match(await page.locator('.toolbar-profile').innerText(), /26 岁/);
    assert.equal(await page.locator('.chat-turn').count(), savedTurns);
    checks.local_storage_without_query_restores_progress = saved;
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: true, checks, errors, provider: 'mock', real_model_calls: false }, null, 2));
    console.log(JSON.stringify({ passed: true, out, checks }));
  } catch (e) {
    await shot('failure').catch(() => {});
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: false, checks, errors, error: String(e) }, null, 2));
    throw e;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
