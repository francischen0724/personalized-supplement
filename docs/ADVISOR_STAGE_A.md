# Advisor Stage A — 连续界面交付与验收

**后续用户反馈：未通过产品体验验收。** 双栏资料重复、聊天仍像逐题问卷。已按新授权实现 [自由描述闭环](ADVISOR_CONVERSATION.md)。以下保留 Stage A 当时的工程证据，不代表最新界面和能力。

2026-11-03。基线 `m3-demo-0.6.0`；开发分支 `codex/advisor-ui`。M3 应用版本仍为 0.6.0，本轮用独立 Git 里程碑管理界面改造，不将产品路线中的“V0.2”作为软件版本倒退。

## 本轮交付

- ABL 品牌、标准测评和自由描述双入口。评估中切换输入方式沿用当前 Session。
- 桌面左侧连续 Advisor、右侧个人资料 / 当前方案；手机按对话、方案顺序布局，提供往返链接。
- 本页成功同步的输入、题目与操作记录保留在对话中。题卡、确认卡、冲突选择、结构化修改和失败回退均在同一工作区。
- 刷新从 SessionView 与 RunView 恢复当前问题、待确认候选、画像与方案。兼容 URL 会话编号及原 localStorage 键。
- 明示“已恢复上次评估进度”，不根据最新画像倒推历史对话。本页文字记录只存在内存中，刷新不会恢复逐字聊天；新会话不带入旧会话文字。
- 未完成必要确认时侧栏显示信息与下一步，不展示商品预测。只展示后端标记为当前、指针匹配且处于可生成状态的结果；未确认的网络操作也暂不展示当前方案。
- 空方案、范围外专业确认、停止 / 继续、未知输入、配置变化及失效历史均有明确状态。旧方案从快照展示并可导出。
- 原有解释、预算、组合限制及画像修改控件已迁入 Advisor。解释只读取当前运行，预算仍显式提交完整限制给 `/optimize`。自由描述明确用于个人资料更新。

`backend/` 的受版本控制文件相对 M3 没有差异；API schema、业务规则、问答顺序、Controller、优化器、数据库均未修改。界面复用 M3 每日数量、成分、价格与导出实现。报价仍是 CNY / 30 天，未引入 USD 或任何真实剂量。

## 验收结果

| 检查 | 结果与边界 |
| --- | --- |
| 前端单元 / 组件 | 33 项通过，包括既有 23 项；新增会话隔离、诚实恢复、方案显示门槛和只读解释验证 |
| TypeScript / 生产构建 | Next.js 生产构建通过，含 TypeScript 检查 |
| API 契约 | `generate-contracts.mjs --check` 通过，未重新生成或更改 API 类型 |
| 后端回归 | 181 项通过，15 项需专门 PostgreSQL 环境的测试跳过；Ruff 与配置契约检查通过 |
| 真实浏览器 | Chrome + Playwright，真实本地 Next / FastAPI / PostgreSQL，使用 Mock；无浏览器运行时错误 |
| 两入口与恢复 | 快速测评回答年龄后切换自由描述，Session 不变；问题、候选确认、冲突、结果及 localStorage 无 query 恢复通过 |
| 完整测评 | 预设描述经确认，再完成 13 次结构化回答，到正式方案；各未就绪步骤无商品组合 |
| 结果与调整 | 只读解释不改变 Session；多候选例 ¥250 → 限 ¥200 后 ¥160 → 确认吃鱼频率更新后 ¥150 |
| 历史与导出 | 更新候选时隐藏旧当前方案；确认后重新生成；JSON 导出的当前 / 失效标记正确 |
| 分支 | 空组合导出、专业确认、信息不足后继续、Mock 未匹配回退、刷新、重试及放弃通过 |
| 网络恢复 | 答案服务端已接收后丢弃响应；重试沿用同一 request_id，画像仅增加一个版本 |
| 手机 | 390 × 844，无横向溢出，方案跳转可用；桌面 1440 × 960 已检查截图 |

最终浏览器证据在忽略目录 `frontend/artifacts/advisor-1793760140940/`，包括报告、桌面 / 手机截图、当前 / 历史 / 空组合导出。测试过程中两次脚本检查失败分别来自测试枚举写错和服务刚启动尚未就绪；已修正测试枚举并加启动等待，保留早期报告，不将它们视为通过证据。

本轮没有重新调用真实 Provider，也未重跑包含容器停启的完整 M2 PostgreSQL 验收。上述真实 PostgreSQL 浏览器流程不等同于那 15 项专项测试。阶段 D 再做真实 Provider 与更完整的故障验证。

## 本地验收方法

```powershell
Set-Location 'D:\Personalized Supplement'
.\scripts\start-postgres-demo.ps1
```

服务已运行时直接打开 `http://127.0.0.1:3000`。如仍看到旧界面，刷新页面。可以先点击“直接告诉 AI 我的情况”，选第一条预设描述，再确认并回答剩余问题。页脚“演示工具”可快速载入多候选、空组合、专业确认及信息不足场景。

前端复验（已安装依赖时无需依赖全局 pnpm 命令）：

```powershell
Set-Location 'D:\Personalized Supplement\frontend'
node node_modules/vitest/vitest.mjs run
node scripts/generate-contracts.mjs --check
node node_modules/next/dist/bin/next build
```

浏览器测试为 `frontend/scripts/verify-advisor.cjs`。它只接受 localhost / 127.0.0.1 且要求 Mock，创建新虚构会话，不清理旧数据库。测试运行器独立于应用依赖，可安装 `playwright-core@1.58.2` 到忽略的工具目录并通过 `PLAYWRIGHT_MODULE` 指定绝对路径；通过 `CHROME_PATH` 指定已安装 Chrome。此次执行方式：

```powershell
$env:PLAYWRIGHT_MODULE='D:\Personalized Supplement\frontend\artifacts\browser-runtime\package'
$env:CHROME_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
node frontend/scripts/verify-advisor.cjs
```

最后一段在项目根目录执行；每次产生新证据目录。该本机工具路径不随 Git 分发。

## 后续验收门槛

阶段 A 技术检查已通过，等待用户体验验收。之后才开始阶段 B 的受约束 Intent Router；本轮快捷按钮不代表已实现任意自然语言的结果后 Agent。

阶段 B：区分回答、更新资料、只读解释、约束修改和未知意图；影响结果的操作走验证后的命令或提案。完整 AdvisorMessage 持久化作为单独增量，不从最新状态拼造历史。

阶段 C：单品排除 / 允许数量偏好、英文 UI、USD 模拟报价分别扩展后端并验证；不只改货币符号。

阶段 D：真实 Provider、更多异常 / 移动端路径与发布收口。继续暂缓 RAG、Wearables、论文抽取、真实专业规则、订单、订阅和工厂对接。

Persona 参考包已补为 `backend/artifacts/persona-research-20261103/persona-public-reference-v2.zip`：包含此前遗漏的 `browser-observations.json`，新增观察记录哈希，原四份公开文件哈希保持不变，逐项校验通过。原 ZIP 保留，参考源码仍在 Git 忽略目录，未进入应用。
