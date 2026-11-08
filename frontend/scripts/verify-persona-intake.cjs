// Synthetic browser checks; --real explicitly exercises the configured provider and NLM lookup.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Local demo only');
const real = process.argv.includes('--real');
const out = path.resolve(__dirname, '../artifacts', `persona-intake-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [], evidence = [];
  page.on('pageerror', error => errors.push(error.message));
  const question = page.getByRole('region', { name: 'Advisor 问题' });
  const sid = () => new URL(page.url()).searchParams.get('session');
  async function state() { return (await page.request.get(`${base}/backend/api/sessions/${sid()}`)).json(); }
  async function stable() { await page.locator('.working-indicator').waitFor({ state: 'hidden' }); }
  async function start() {
    await page.goto(base);
    if (!(await page.getByRole('button', { name: '和 Advisor 聊聊', exact: true }).count())) await page.getByRole('button', { name: 'ABL，返回首页', exact: true }).click();
    await page.getByRole('button', { name: '和 Advisor 聊聊', exact: true }).click();
    await question.waitFor();
  }
  async function say(text) {
    await page.locator('#advisor-message').fill(text);
    await page.getByRole('button', { name: '发送', exact: true }).click(); await stable();
  }
  try {
    for (let i = 0; i < 40; i++) {
      const health = await page.request.get(`${base}/backend/health`).catch(() => null);
      if (health?.ok()) { assert.equal((await health.json()).language_provider, real ? 'openai' : 'mock'); break; }
      if (i === 39) throw new Error('Demo did not become ready');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    await start();
    await page.waitForFunction(() => document.querySelector('.revealed-question')?.textContent.includes('你目前多少周岁？'));
    const opening = await question.boundingBox();
    assert(opening.y > 200 && opening.y < 650);
    assert.equal(await page.locator('.advisor-sidebar').count(), 0);
    await page.screenshot({ path: path.join(out, 'opening.png') });
    await say('我26岁');
    assert.equal((await state()).assessment.profile.fields.age.value, 26);
    assert.equal((await state()).pending_proposal, null);
    await question.getByRole('button', { name: '不适用', exact: true }).click(); await stable();
    assert.equal((await state()).active_question.feature_id, 'medications');
    assert.match(await page.locator('.advisor-history').innerText(), /我26岁/);
    await page.reload(); await question.waitFor();
    assert.match(await page.locator('.advisor-history').innerText(), /我26岁/);
    await page.screenshot({ path: path.join(out, 'conversation.png') });
    if (!real) await page.route('https://clinicaltables.nlm.nih.gov/**', route => route.fulfill({ json: [1, ['Demo Medicine (Oral)'], null, [['Demo Medicine (Oral)']]] }));
    await question.getByRole('button', { name: '搜索并选择药物', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: '搜索药物' }).fill(real ? 'metformin' : 'demo');
    await dialog.getByRole('checkbox').first().waitFor({ timeout: 15000 });
    const drug = await dialog.getByRole('checkbox').first().evaluate(el => el.parentElement.textContent);
    await dialog.getByRole('checkbox').first().check();
    await page.screenshot({ path: path.join(out, 'medication-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(out, 'medication-mobile.png') });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await dialog.getByRole('button', { name: '发送所选药物', exact: true }).click(); await stable();
    const medicated = await state();
    assert.deepEqual(medicated.assessment.profile.fields.medications.value, [drug]);
    assert.equal(medicated.assessment.status, 'REVIEW_REQUIRED');
    assert.equal(await page.locator('.advisor-sidebar').count(), 0);
    evidence.push({ case: 'drug-recording', session: sid(), drug, status: medicated.assessment.status });

    // A lookup outage never implies "no medications"; manual names remain possible.
    await start(); await say('26');
    await question.getByRole('button', { name: '不适用', exact: true }).click(); await stable();
    await page.unroute('https://clinicaltables.nlm.nih.gov/**');
    await page.route('https://clinicaltables.nlm.nih.gov/**', route => route.abort());
    await question.getByRole('button', { name: '搜索并选择药物', exact: true }).click();
    await dialog.getByRole('textbox', { name: '搜索药物' }).fill('Synthetic medicine');
    await dialog.getByRole('alert').waitFor();
    assert.equal((await state()).assessment.profile.fields.medications, undefined);
    await dialog.getByRole('button', { name: '记录我填写的名称：Synthetic medicine', exact: true }).click();
    await dialog.getByRole('button', { name: '发送所选药物', exact: true }).click(); await stable();
    assert.equal((await state()).assessment.status, 'REVIEW_REQUIRED');

    if (real) {
      await page.setViewportSize({ width: 1440, height: 960 });
      await start(); await say('我二十多岁，具体年龄先不说。');
      const ambiguous = await state();
      assert.equal(ambiguous.pending_proposal, null);
      assert.equal(ambiguous.active_question.feature_id, 'age');
      assert(!ambiguous.assessment.profile.fields.age?.confirmed);
      evidence.push({ case: 'ambiguous-age', session: sid(), profile: ambiguous.assessment.profile });
      await say('我26岁');
      await say('孕期或哺乳期对我不适用，我没有用药，也没有过敏。');
      const clear = await state();
      assert.equal(clear.pending_proposal, null);
      assert.equal(clear.assessment.profile.fields.pregnancy_lactation_status.value, 'not_applicable');
      assert.deepEqual(clear.assessment.profile.fields.medications.value, []);
      assert.deepEqual(clear.assessment.profile.fields.allergies.value, []);
      assert.equal(await page.locator('.confirmation').count(), 0);
      evidence.push({ case: 'explicit-multiple-facts', session: sid(), profile: clear.assessment.profile });
      await page.screenshot({ path: path.join(out, 'real-clarification.png') });
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: true, real, evidence, errors }, null, 2));
    console.log(JSON.stringify({ passed: true, real, out }));
  } catch (error) { await page.screenshot({ path: path.join(out, 'failure.png') }); throw error; }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
