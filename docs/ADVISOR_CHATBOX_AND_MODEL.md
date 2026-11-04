# Chatbox 与低成本模型调整

2026-11-03，分支 `codex/advisor-chatbox`，基于 `advisor-conversation-20261103`。本轮解决用户提出的 AI 追问仍像问卷、输入框不持续可见的问题，并评估 / 更换低成本模型。M3 规则、Controller、商品和优化器未改。

## 界面

- AI 模式：最新实际输入显示为用户消息；当前追问显示为助手消息，选项是消息内的紧凑按钮。底部独立输入框不随聊天滚动消失，支持中文输入法、Enter 发送与 Shift+Enter 换行。
- 点击单选或“没有”直接提交原 `/answers`；多选先选项再发送。均为用户明确操作，无模型调用，无需再次确认同一按钮答案。自由文本仍提取候选后确认。
- 提取确认、预算确认、处理中或回退时，输入框保持可见，显示需先处理的事项并阻止新消息绕过确认。
- 标准测评继续使用原表单，可以在顶部显式切换两种模式。两种入口共用 Session。
- 头部标明“真实 AI”或“Mock 演示”，底部显示当前模型。截图若仍有完整资料侧栏、旧逐题气泡和 Mock 标识，请刷新页面；当前健康检查与调用记录才是实际 Provider 的依据。
- 追问内容与先后顺序仍来自后端标准题库。LLM 负责理解自由描述，不额外花一次调用改写每道题，也不重新决定安全范围。
- 最近消息只使用本页真实发生的输入。刷新恢复状态及最新服务端回复，完整聊天历史仍未持久化。

## 模型与成本

原模型 `gpt-4.1-mini-2025-04-14`；当前默认 `gpt-6-luna`，Responses 设置 `reasoning.effort=none`，Standard 服务，不开启 Fast 加价。账号 models API 确认可用，真实 Structured Output 已验证。`LLM_MODEL` 仍可显式覆盖；没有失败后静默切换模型。

以下为 2026-11-03 核对的 [官方标准价格](https://developers.openai.com/api/docs/pricing)，每百万 tokens，USD：

| 模型 | 普通输入 | 输出 | 缓存读取 | 30 分钟缓存写入 |
| --- | ---: | ---: | ---: | ---: |
| GPT-4.1 mini | 0.40 | 1.60 | 0.10 | 无单独写入加价 |
| GPT-6 Luna | 0.10 | 0.50 | 0.01 | 0.125 |

Luna 支持无额外推理和结构化输出，见 [模型说明](https://developers.openai.com/api/docs/models/gpt-6-luna)；缓存默认 30 分钟及计费方式见 [缓存说明](https://developers.openai.com/api/docs/guides/prompt-caching#summary-of-model-differences)。

本项目实际用量：

| 样本 | 输入 / 输出 tokens | 估算模型费用 |
| --- | --- | --- |
| 上轮 mini 完整流程，6 次调用 | 17,079 / 600 | 普通输入价约 $0.00779，未计缓存折扣 |
| 本轮 Luna 完整流程，6 次调用 | 17,556 / 651 | 普通输入价约 $0.00208；将所有输入保守按 30 分钟缓存写入价计，约 $0.00252 |

估算公式为 `(输入 tokens × 输入单价 + 输出 tokens × 输出单价) / 1,000,000`。不是账户账单；现有审计没有细分缓存读写，实际命中缓存可更低。按每次体验 6–10 次、相近长度调用，演示预算可先按 **$0.003–0.005 / 次体验**，即 1,000 次约 **$3–5** 预留。较长输入、重试和更多轮次增加费用；不含云服务器、数据库、税费等。选项点击、规则执行和方案优化本身不调用模型。

对同一组 12 条虚构 Advisor 输入分别实测：mini 中位 975 ms，Luna 1,583 ms；Luna 新完整浏览器流程中位 1,413 ms。**本次 Luna 更便宜，没有测出比 mini 更快**。采用它是成本与约 1–2 秒响应的折中，网络、缓存和输入长度都会影响结果，不能当作延迟保证。

## 质量与验证

`advisor-intent-v1.1` 只新增口语澄清约束：“没有孩子”不能表示孕哺状态，“每天不睡觉”等没有明确小时数的极端口语不能换算成每晚 0 小时。保留 sleep_hours=ambiguous，等待明确时长。未修改标准字段允许范围、推荐规则或旧 `profile-extraction-v1.2`。

- 新 12 条 Advisor 样本：Luna 与 mini 均匹配，未确认输出未写入画像；覆盖该用户描述、模糊频率、资料修改、明确安全否认、预算、币种、解释、假设和跳过确认指令。
- Luna 初始评估有两项测试字段名误写为 `exercise_days_per_week`，实际注册表为 `exercise_sessions_per_week`。修正测试键后重算已有输出，保留初始报告及修正说明，未改模型输出或期望值；增加运行前检查以拒绝不存在的测试字段。
- 原独立 12 条提取样本在 Luna 上本轮严格匹配 12/12，未推断额外已知安全字段。原 mini 10/12 历史报告保留；新结果不表示一般准确率或临床能力。
- Luna 真实浏览器 6 次调用：描述 → 确认 → 安全补充 → 自动方案 → 解释 → 预算确认 → 画像纠正与冲突确认 → 新方案；USD 不改人民币约束。
- Mock 浏览器：13 次聊天选项回答不增加模型调用；两入口、刷新、空组合、专业确认、信息不足、回退、预算、导出和响应丢失重试通过。
- 前端 37 项测试、TypeScript、契约一致性与构建通过；桌面 1440×960、手机 390×844 输入框 / 发送按钮在视口内。后台回归沿用原检查，不增加 SQL 迁移或依赖。

本地虚构测试证据（Git 忽略）：

- `backend/artifacts/advisor-luna-eval-20261103.json` 与 `advisor-luna-eval-corrected-20261103.json`。
- `backend/artifacts/advisor-mini-paired-20261103.json`。
- `backend/artifacts/luna-language-holdout-20261103.json`。
- `frontend/artifacts/conversation-real-1793764760269/`：真实 Luna 流程、用量和截图。
- `frontend/artifacts/advisor-1793764855127/`：Mock 选项、分支和恢复。
- `frontend/artifacts/chatbox-layout-1793764893010/`：输入框视口检查及截图。

复测命令（显式调用 API，只用脚本内虚构资料，报告名不得覆盖）：`python -m qa.evaluate_advisor --provider openai --model gpt-6-luna --report artifacts/new-report.json`。原提取样本使用 `qa.evaluate_language`。

## 当前运行

已有密钥时，在项目目录运行 `scripts/start-postgres-demo.ps1 -Provider openai`，默认使用 Luna；如进程环境遗留 `LLM_MODEL`，其值优先，可显式设置 `$env:LLM_MODEL='gpt-6-luna'`。先用 `scripts/stop-demo.ps1` 停旧服务，不删除数据库。打开 [本地 Demo](http://127.0.0.1:3000)，刷新并选择“直接告诉 AI 我的情况”，核对底部真实模型标识。
