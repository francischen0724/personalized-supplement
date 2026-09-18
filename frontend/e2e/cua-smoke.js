// Paste this function into the approved cua_repl browser session, then call
// await runMockSmoke(tab). It uses visible UI only: no fetch, page-state writes,
// API seeding, browser launch, real model calls or extra automation dependencies.
// Requires the default Mock demo already running and a Tab handle on its page.
async function runMockSmoke(tab) {
  const page = tab.playwright;
  const results = [];
  const observe = () => tab.getAXState({ emit: false });
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function heading(name) {
    await observe();
    await page.getByRole("heading", { name }).waitFor({ state: "visible" });
  }
  async function record(name) {
    results.push({ case: name, passed: true, url: await tab.url() });
  }
  async function home() {
    await button("知养，返回首页").click();
    await heading(/从你的日常/);
  }
  async function preset(name) {
    await observe();
    const tools = page.locator("details.demo-tools");
    if ((await tools.getAttribute("open")) === null) {
      await page.locator("summary").filter({ hasText: "演示工具" }).click();
      await observe();
    }
    await button(name).click();
    await observe();
  }
  await observe();
  if (!(await page.locator("summary").filter({ hasText: "MOCK" }).isVisible())) {
    throw new Error("Run this smoke suite only against Mock mode.");
  }
  await home();
  await button("开始快速测评").click();
  await heading("你目前多少周岁？");
  await page.getByRole("spinbutton", { name: "年龄", exact: true }).fill("26");
  await button("确认，继续").click();
  await heading("目前是否处于孕期或哺乳期？");
  await button("先到这里，保留进度").click();
  await heading(/还需要一些信息/);
  await tab.reload();
  await heading(/还需要一些信息/);
  await button("继续测评").click();
  await heading("目前是否处于孕期或哺乳期？");
  await record("quick_entry_stop_refresh_resume");

  await preset("无需新增补充剂");
  await heading("已了解这次配置所需的信息。");
  await button("查看我的演示方案").click();
  await heading("你的营养探索方案");
  await heading("这一次，可以不添加。");
  await record("explicit_demo_preset_empty_pack");

  await preset("专业确认");
  await heading(/当前情况超出本 Demo/);
  await button("查看沟通摘要").click();
  await heading("可供沟通的信息摘要");
  await record("explicit_demo_preset_review_summary");

  await home();
  await button("直接告诉 AI 我的情况").click();
  await heading("最近的你，是什么样？");
  await page.getByLabel("你的日常描述", { exact: true }).fill("未收录的虚构演示输入");
  await button("整理我的信息").click();
  await heading("暂时无法自动整理这段描述。");
  await tab.reload();
  await heading("暂时无法自动整理这段描述。");
  await button("放弃这段描述").click();
  await heading("你目前多少周岁？");
  await record("mock_unknown_refresh_discard");
  return results;
}
