// Local synthetic UI acceptance. Runs with either Mock or real provider, but calls neither.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const demos = require('../src/lib/demo-data.json');
const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Local demo only');
const out = path.resolve(__dirname, '../artifacts', `guided-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [], languageRequests = [], answered = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() === 'POST' && /\/(advisor|extract-profile)$/.test(new URL(r.url()).pathname)) languageRequests.push(r.url()); });
  async function get(url) { const r = await page.request.get(`${base}/backend${url}`); assert(r.ok()); return r.json(); }
  function sid() { return new URL(page.url()).searchParams.get('session'); }
  const state = () => get(`/api/sessions/${sid()}`);
  const audit = () => get(`/api/sessions/${sid()}/audit`);
  const bubble = page.getByRole('region', { name: 'Advisor 问题' });
  async function stable() { await page.locator('.working-indicator').waitFor({ state: 'hidden' }); }
  async function start() {
    await page.goto(base);
    const home = page.getByRole('button', { name: 'ABL，返回首页', exact: true });
    if (!(await page.getByRole('button', { name: '和 Advisor 聊聊', exact: true }).count())) await home.click();
    await page.getByRole('button', { name: '和 Advisor 聊聊', exact: true }).click();
    await bubble.waitFor();
  }
  async function reply(q, field, value) {
    await bubble.getByRole('heading', { name: q.text, exact: true }).waitFor();
    if (typeof value === 'number') {
      await page.locator('#advisor-message').fill(String(value));
      await page.getByRole('button', { name: '发送', exact: true }).click();
    } else if (Array.isArray(value)) {
      for (const label of value.length ? value.map(v => q.options[v]) : ['没有']) await bubble.getByRole('button', { name: label, exact: true }).click();
      if (value.length) await bubble.getByRole('button', { name: '发送选择', exact: true }).click();
    } else {
      const label = typeof value === 'boolean' ? value ? '是' : '否' : q.options[value];
      await bubble.getByRole('button', { name: label, exact: true }).click();
    }
    await stable();
  }
  try {
    for (let i = 0; i < 40; i++) {
      const response = await page.request.get(`${base}/backend/health`).catch(() => null);
      if (response?.ok()) break;
      if (i === 39) throw new Error('Demo did not become ready');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    const health = await get('/health'), config = await get('/api/config');
    const answers = { ...demos.presets.find(p => p.id === 'P07').updates, selected_goals: ['basic_nutrition', 'sleep_energy'], primary_goal: 'sleep_energy', sleep_hours: 6.5, sleep_quality: 'unrested', late_caffeine: false };
    await start();
    assert.equal((await state()).active_question.feature_id, 'age');
    assert.equal(await page.getByRole('textbox').count(), 1);
    assert.equal(await page.getByRole('spinbutton').count(), 0);
    const style = await bubble.evaluate(el => ({ border: getComputedStyle(el).borderTopWidth, background: getComputedStyle(el).backgroundColor }));
    assert.equal(style.border, '0px'); assert.equal(style.background, 'rgba(0, 0, 0, 0)');
    assert.equal(await page.locator('#advisor-message').isVisible(), true);
    for (const text of ['这一步怎么回答？', '也可以一起补充的事项', '不确定', '暂不回答', '保留进度']) assert.equal(await bubble.getByText(text, { exact: true }).count(), 0);
    assert.equal((await audit()).llm_calls.length, 0);
    await page.screenshot({ path: path.join(out, 'guided-desktop.png') });
    await page.locator('#advisor-message').fill('25.5');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await page.getByRole('alert').getByText(/整数/).waitFor();
    assert.equal((await state()).assessment.profile.version, 0);
    assert.equal(languageRequests.length, 0);
    while ((await state()).active_question) {
      const q = (await state()).active_question;
      const field = config.fields.fields.find(f => f.id === q.feature_id);
      assert.notEqual(answers[field.id], undefined, field.id);
      assert.equal(await page.getByRole('complementary', { name: '个人方案侧栏' }).count(), 0);
      if (answered.length === 1) {
        const id = sid();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.reload(); await bubble.waitFor();
        assert.equal(sid(), id); assert.equal((await state()).active_question.instance_id, q.instance_id);
        await page.locator('.chat-turn').first().waitFor();
        assert.equal(await page.locator('.chat-turn').count(), 1);
        assert.equal(await page.locator('.chat-user-message').getByText('26', { exact: true }).count(), 1);
        assert.equal(await page.locator('#advisor-message').isVisible(), true);
        await page.waitForFunction(() => [...document.querySelectorAll('.chat-options button')].at(-1).getBoundingClientRect().bottom < document.querySelector('.advisor-composer').getBoundingClientRect().top);
        await page.screenshot({ path: path.join(out, 'guided-mobile.png') });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        const box = await page.locator('#advisor-message').boundingBox(); assert(box.y >= 0 && box.y + box.height <= 844);
        const lastOption = await bubble.locator('.chat-options button').last().boundingBox();
        const composer = await page.locator('.advisor-composer').boundingBox();
        assert(lastOption.y + lastOption.height < composer.y, 'Options must be above the fixed composer');
      }
      await reply(q, field, answers[field.id]); answered.push(field.id);
      assert(answered.length < 25);
    }
    await page.getByRole('heading', { name: '你的方案准备好了。', exact: true }).waitFor();
    const result = await state(), fullAudit = await audit();
    assert.equal(result.assessment.status, 'READY_FOR_DEMO'); assert(result.current_run_id);
    assert.equal(fullAudit.llm_calls.length, 0); assert.equal(languageRequests.length, 0);
    assert.equal(await page.locator('.chat-turn').count(), answered.length);
    await page.reload(); await page.getByRole('heading', { name: '你的方案准备好了。', exact: true }).waitFor();
    assert.equal(await page.locator('.chat-turn').count(), answered.length);
    assert.equal(await page.locator('.compact-history').count(), 0);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.locator('.conversation-scroll').evaluate(el => { el.scrollTop = 0; });
    await page.screenshot({ path: path.join(out, 'chat-history-desktop.png') });
    fs.writeFileSync(path.join(out, 'assessment-audit.json'), JSON.stringify(fullAudit, null, 2));
    // Explicit medication names must still stop the automatic plan, without needing an LLM.
    await page.setViewportSize({ width: 1440, height: 960 });
    await start();
    while ((await state()).active_question.feature_id !== 'medications') {
      const q = (await state()).active_question;
      await reply(q, config.fields.fields.find(f => f.id === q.feature_id), answers[q.feature_id]);
    }
    await bubble.getByRole('button', { name: '填写名称', exact: true }).click();
    await page.locator('#advisor-message').fill('虚构测试药物');
    await page.getByRole('button', { name: '发送', exact: true }).click(); await stable();
    assert.equal((await state()).assessment.status, 'REVIEW_REQUIRED');
    assert.equal((await audit()).llm_calls.length, 0);
    assert.equal(await page.getByRole('complementary', { name: '个人方案侧栏' }).count(), 0);
    assert.deepEqual(languageRequests, []); assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: true, provider: health.language_provider, model: health.model, answered, calls: 0, auxiliary_actions_removed: true, history_restored_without_duplicates: true, refresh_same_question: true, mobile: true, named_medication_review: true, errors }, null, 2));
    console.log(JSON.stringify({ passed: true, out, questions: answered.length, calls: 0 }));
  } catch (error) {
    await page.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
    fs.writeFileSync(path.join(out, 'failure.txt'), String(error.stack));
    throw error;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
