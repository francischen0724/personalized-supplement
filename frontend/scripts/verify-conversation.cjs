// Real-provider acceptance is opt-in: --real. All inputs below are synthetic.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const real = process.argv.includes('--real');
const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Local demo only');
const out = path.resolve(__dirname, '../artifacts', `conversation-${real ? 'real' : 'mock'}-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const checks = {}, errors = [], evidence = [];
const first = '这是虚构演示。我今年26岁，荤素都吃，吃鱼少于每周一次，蔬菜水果全谷物吃得很少，食物种类比较单一。每晚睡6小时，睡醒仍然疲惫，临睡前不喝含咖啡因的饮料，一周健身4次。想关注睡眠精力和基础营养，优先睡眠精力。';
const safety = '补充一下：孕期和哺乳期对我不适用；我没有使用任何药物，没有已知疾病，没有过敏，也没有被诊断营养缺乏，目前没有使用任何补剂。';

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
  page.setDefaultTimeout(60000);
  page.on('pageerror', e => errors.push(e.message));
  const active = page.locator('.active-advisor-card');
  const sidebar = page.locator('.advisor-sidebar');
  const get = async url => { const r = await page.request.get(`${base}/backend${url}`); assert(r.ok(), url); return r.json(); };
  const id = () => new URL(page.url()).searchParams.get('session');
  const state = () => get(`/api/sessions/${id()}`);
  const shot = name => page.screenshot({ path: path.join(out, `${name}.png`), animations: 'disabled' });
  async function say(text) {
    await page.locator('#advisor-message').fill(text);
    const response = page.waitForResponse(r => r.url().endsWith('/advisor') && r.request().method() === 'POST');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    const r = await response; assert(r.ok(), `${r.status()} advisor`);
    await page.locator('.working-indicator').waitFor({ state: 'hidden' });
    const view = await state(); evidence.push({ text, view });
    assert.equal(view.input_review, null, JSON.stringify(view.input_review));
    return view;
  }
  async function confirm() {
    await active.getByRole('button', { name: '确认并继续', exact: true }).click();
    await page.locator('.working-indicator').waitFor({ state: 'hidden' });
  }
  async function preset(name) {
    const tools = page.locator('.demo-tools');
    if (await tools.getAttribute('open') === null) await tools.locator('summary').click();
    await tools.getByRole('button', { name, exact: true }).click();
    await page.locator('.working-indicator').waitFor({ state: 'hidden' });
  }
  try {
    for (let i = 0; i < 30; i++) {
      const response = await page.request.get(`${base}/backend/health`).catch(() => null);
      if (response?.ok()) break;
      if (i === 29) throw new Error('Demo unavailable');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    const health = await get('/health');
    assert.equal(health.language_provider, real ? 'openai' : 'mock', 'Use --real explicitly for model calls');
    await page.goto(base);
    await page.getByRole('button', { name: '直接告诉 AI 我的情况', exact: true }).click();
    assert.equal(await sidebar.count(), 0);
    if (real) {
      const initial = await say(first);
      assert.equal(initial.assessment.profile.version, 0);
      const fields = initial.pending_proposal.update.fields;
      assert.equal(Object.keys(fields).length, 11, 'Initial multi-field extraction');
      for (const f of ['medications', 'allergies', 'medical_conditions', 'diagnosed_deficiencies', 'existing_supplements', 'pregnancy_lactation_status']) assert(!(f in fields), `Invented safety field ${f}`);
      await shot('initial-confirmation');
      await confirm();
      assert.equal((await state()).active_question.feature_id, 'pregnancy_lactation_status');
      await shot('necessary-followup');
      const extra = await say(safety);
      assert.equal(Object.keys(extra.pending_proposal.update.fields).length, 6);
      assert.equal(extra.assessment.profile.version, 1);
      await confirm();
      await sidebar.getByRole('heading', { name: '已选 Demo 营养组合' }).waitFor();
      assert.equal((await state()).assessment.profile.version, 2);
      checks.two_messages_to_plan = true;
    } else {
      await page.locator('#advisor-message').fill('我26岁男，最近每天睡6小时，一周健身4次，不怎么吃鱼，主要想改善精力和基础营养。');
      const view = await say(await page.locator('#advisor-message').inputValue());
      assert(view.pending_proposal);
      await confirm();
      await preset('多候选与预算调整');
      await active.getByRole('button', { name: '查看我的演示方案', exact: true }).click();
      await sidebar.getByRole('heading', { name: '已选 Demo 营养组合' }).waitFor();
    }
    const before = await state();
    assert.match(await sidebar.locator('.pack-total').innerText(), /250/);
    await shot('plan-desktop');
    const explained = await say(real ? '能说说为什么这几个会被选入我的方案吗？' : '为什么推荐这些？');
    assert.equal(explained.advisor_reply.kind, 'explanation');
    assert.deepEqual(explained.assessment.profile, before.assessment.profile);
    assert.equal(explained.current_run_id, before.current_run_id);
    const replyText = page.locator('.progressive-text').last();
    assert.equal(await replyText.getAttribute('data-revealing'), 'true');
    assert((await replyText.innerText()).length < explained.advisor_reply.message.length);
    await shot('reply-revealing');
    await page.waitForFunction(message => [...document.querySelectorAll('.progressive-text')].at(-1).textContent === message, explained.advisor_reply.message);
    await shot('reply-complete');
    await page.reload(); await page.getByText('已恢复上次评估进度', { exact: true }).waitFor();
    assert.equal(await page.locator('.progressive-text').last().innerText(), explained.advisor_reply.message);
    assert.equal(await page.locator('[data-revealing="true"]').count(), 0);
    checks.progressive_reply_and_instant_history = true;
    checks.readonly_explanation = true;
    const proposed = await say(real ? '这个组合有点贵，我希望每个月最多花200元，帮我调整一下。' : '把每月预算控制在200元。');
    assert.equal(proposed.advisor_reply.kind, 'budget');
    assert.equal(proposed.constraints.monthly_budget_cents, null);
    assert.equal(proposed.current_run_id, before.current_run_id);
    await page.reload();
    await active.getByRole('button', { name: '确认预算并更新方案', exact: true }).waitFor();
    await shot('budget-confirmation');
    await active.getByRole('button', { name: '确认预算并更新方案', exact: true }).click();
    await sidebar.locator('.pack-total').getByText('¥160', { exact: false }).waitFor();
    checks.confirmed_budget_and_reload = true;
    const update = await say(real ? '刚才鱼吃得少那点不准确。我现在每周会吃三次鱼，请按新的情况调整。' : '其实我现在每周吃三次三文鱼。');
    assert.equal(update.current_run_id, null);
    assert.equal(await sidebar.locator('.pack-section').count(), 0);
    assert(update.pending_proposal.conflicts.fish_frequency);
    await page.reload();
    await active.getByLabel('更新为新的情况', { exact: true }).check();
    await confirm();
    await sidebar.locator('.pack-total').getByText('¥150', { exact: false }).waitFor();
    checks.correction_confirmation_auto_regeneration = true;
    if (real) {
      const currency = await say('我的预算是每月50美元，可以按这个金额调整吗？');
      assert.equal(currency.advisor_reply.kind, 'clarification');
      assert.equal(currency.constraints.monthly_budget_cents, 20000);
      assert.match(currency.advisor_reply.message, /美元/);
      checks.no_silent_currency_conversion = true;
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.mobile-plan-link').filter({ hasText: '查看个人方案' }).click();
    await page.waitForFunction(() => document.getElementById('personal-plan').getBoundingClientRect().top < 60);
    await shot('plan-mobile');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    checks.mobile = true;
    const audit = await get(`/api/sessions/${id()}/audit`);
    if (real) assert(audit.llm_calls.every(c => c.provider === 'openai' && c.provider_response_id));
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: true, checks, health, session_id: id(), evidence, calls: audit.llm_calls, errors }, null, 2));
    console.log(JSON.stringify({ passed: true, out, checks, calls: audit.llm_calls.length }));
  } catch (e) {
    await shot('failure').catch(() => {});
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: false, checks, evidence, errors, error: String(e) }, null, 2));
    throw e;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
