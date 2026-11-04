// Synthetic-only. --real opts into paid provider calls; no keys or raw provider errors are logged.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const real = process.argv.includes('--real'), base = 'http://127.0.0.1:3000';
const out = path.resolve(__dirname, '../artifacts', `streaming-${real ? 'real' : 'mock'}-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(65000);
  const errors = [], evidence = [];
  page.on('pageerror', error => errors.push(error.message));
  const get = async url => { const r = await page.request.get(`${base}/backend${url}`); assert(r.ok()); return r.json(); };
  const sid = () => new URL(page.url()).searchParams.get('session');
  const state = () => get(`/api/sessions/${sid()}`);
  const stable = () => page.locator('.working-indicator').waitFor({ state: 'hidden' });
  async function send(text, streaming = true, stop = false) {
    const started = Date.now();
    await page.locator('#advisor-message').fill(text);
    const response = page.waitForResponse(r => r.url().endsWith('/advisor'));
    await page.getByRole('button', { name: '发送', exact: true }).click();
    assert((await response).ok());
    if (streaming) {
      await page.locator('[data-streaming="true"]').waitFor();
      await page.waitForFunction(() => {
        const text = document.querySelector('[data-streaming="true"]')?.textContent;
        return text && text.length > 5 && !text.includes('正在组织回答');
      });
      const firstTextMs = Date.now() - started;
      assert.equal((await state()).advisor_turns.at(-1).status, 'streaming', 'First delta must appear before completion');
      if (stop) await page.getByRole('button', { name: '停止生成', exact: true }).click();
      await page.getByRole('button', { name: '停止生成', exact: true }).waitFor({ state: 'hidden' });
      const current = await state();
      evidence.push({ text, firstTextMs, completedMs: Date.now() - started, turn: current.advisor_turns.at(-1) });
      assert.equal(current.advisor_turns.at(-1).status, stop ? 'interrupted' : 'completed');
      return current;
    }
    await stable(); return state();
  }
  try {
    for (let i = 0; i < 40; i++) {
      if ((await page.request.get(`${base}/backend/health`).catch(() => null))?.ok()) break;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.equal((await get('/health')).language_provider, real ? 'openai' : 'mock');
    await page.goto(base);
    await page.locator('.demo-tools summary').click();
    await page.getByRole('button', { name: '多候选与预算调整', exact: true }).click();
    await stable();
    await page.getByRole('button', { name: '查看我的演示方案', exact: true }).click();
    await page.locator('.advisor-sidebar .pack-section').waitFor();
    const before = await state();
    await send('你支持中文吗？');
    await page.evaluate(() => sessionStorage.clear());
    await page.reload(); await page.locator('#advisor-message').waitFor();
    assert.match(await page.locator('.advisor-history').innerText(), /你支持中文吗/);
    assert.equal(await page.locator('[data-streaming="true"]').count(), 0);
    await send(real ? '我这份方案为什么有鱼油？请只解释当前演示依据。' : '那你刚才说的是什么？');
    if (real) {
      await send('你刚才说的那一项，30天的模拟价格是多少？');
      await send('帮我把鱼油减少一粒。');
    } else {
      await send('为什么推荐这些？', true, true);
      await page.getByRole('button', { name: '重新生成回答', exact: true }).click();
      await page.getByRole('button', { name: '停止生成', exact: true }).waitFor();
      await page.getByRole('button', { name: '停止生成', exact: true }).waitFor({ state: 'hidden' });
      assert.equal((await state()).advisor_turns.at(-1).status, 'completed');
    }
    const after = await state();
    assert.deepEqual(after.assessment.profile, before.assessment.profile);
    assert.equal(after.current_run_id, before.current_run_id);
    await page.screenshot({ path: path.join(out, 'conversation.png') });
    const budget = await send('把每月预算控制在200元。', false);
    assert.equal(budget.advisor_reply.kind, 'budget');
    assert.equal(budget.constraints.monthly_budget_cents, null);
    await page.getByRole('button', { name: '确认预算并更新方案', exact: true }).click(); await stable();
    assert.equal((await state()).constraints.monthly_budget_cents, 20000);
    const proposal = await send('其实我现在每周吃三次三文鱼。', false);
    assert.equal(proposal.current_run_id, null);
    assert(proposal.pending_proposal.conflicts.fish_frequency);
    await page.getByLabel('更新为新的情况', { exact: true }).check();
    await page.getByRole('button', { name: '确认并继续', exact: true }).click(); await stable();
    await page.locator('.advisor-sidebar .pack-section').waitFor();
    assert.equal((await state()).assessment.profile.fields.fish_frequency.value, 'three_or_more');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(out, 'mobile.png') });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    const audit = await get(`/api/sessions/${sid()}/audit`);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: true, real, evidence, calls: audit.llm_calls, errors }, null, 2));
    console.log(JSON.stringify({ passed: true, out, calls: audit.llm_calls.length }));
  } catch (error) { await page.screenshot({ path: path.join(out, 'failure.png') }); throw error; }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
