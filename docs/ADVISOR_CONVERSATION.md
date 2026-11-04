# Advisor 自由描述闭环

2026-11-03。开发分支 `codex/advisor-conversation`，基于 `advisor-stage-a-20261103`。应用版本沿用 M3 0.6.0，用独立分支和里程碑标签识别本次增量。

## 用户反馈与本次交付

Stage A 通过工程检查，但用户指出逐题问答变成聊天气泡、右侧重复个人资料，尚未体现 LLM 的价值。本轮按用户授权精简交互并增加受限语言入口，不把技术完成当作产品验收。

- 评估采用单栏输入。个人资料收在顶部可展开入口，本页已完成交流默认折叠。
- 追问阶段仍优先显示文本框，可以同时回答多项内容。只追问后端判定尚未确定的事项；安全信息未提到不能默认“没有”。标准测评仍可用，同一 Session 可切换。
- 提取结果需用户确认，依据可展开，新旧差异逐项处理。确认后若后端已返回 READY，界面自动请求现有生成接口。
- 结果后保留显眼输入框，右栏负责组合明细，生活方式提示和快捷操作可展开。
- 一次 OpenAI Structured Output 同时识别意图和字段，复用原 Responses 适配器，不串联多个 Agent。
- 支持个人资料更新、已有方案解释、人民币预算修改。预算先展示旧值 / 新值，确认后才运行原优化器。美元明确说明暂不支持，不暗中换算。
- 解释来自当前运行的冻结依据；模型不重新生成医学或选品结论。旧记录缺少每日明细时明确说明，不回填数量。
- 新资料形成候选后旧方案失效；确认且满足原有条件后生成新运行。失败输入需要重试、手动处理或明确放弃。
- 刷新恢复真实状态、最新有效回复及预算候选。完整聊天逐字历史仍不持久化，明确提示“已恢复上次评估进度”，不倒推旧消息。

## 后端范围

新增 `/advisor`、`/advisor/confirm`、`/advisor/dismiss` 与可选 `SessionView.advisor_reply`，原接口继续可用。详见 [API 契约](API_CONTRACT.md)。

意图为 `UPDATE_PROFILE / EXPLAIN_PLAN / ADJUST_BUDGET / UNKNOWN`。问题自由回答属于 UPDATE_PROFILE；选项回答仍走 `/answers`。同一句话同时改资料和预算时，先确认资料，明确说明预算未应用、需要之后单独提出。

先预留 request_id，再在事务外调用模型。回写绑定画像版本、约束、运行、候选和当前输入；同一请求重试不重复调用。过期、超时、拒答、非法结构、字段或引用均回退，不污染画像。解释成功后保持原画像与当前运行，处理中仍暂时关闭生成入口。

没有新建 SQL 表或迁移；最新回复保存在原 Session JSON/JSONB 中。新代码可读取旧记录。旧代码使用严格模型，**不能保证直接读取本轮写入的新记录**。如退回 Stage A，先停写并备份当前库，使用升级前备份或独立数据库运行旧代码，不覆盖当前记录。存储导出方法见 [PostgreSQL 指南](POSTGRES_GUIDE.md)。

`backend/app/data/`、Controller、规则解释器、优化器和每日方案服务未修改。没有新营养规则、SKU、美元目录、下单或工厂接口。RAG、Scientific Evidence Extraction、Wearables、单品数量偏好和完整聊天持久化仍后置。

## 验证

| 检查 | 结果与边界 |
| --- | --- |
| 后端 | SQLite 201 项通过、15 项 PostgreSQL 专项跳过；PostgreSQL 全套 216 项通过。测试库 UUID schema 与应用记录隔离 |
| 前端 | 34 项测试、TypeScript、OpenAPI 类型一致性与生产构建通过 |
| 原决策回放 | 12 案例 / 19 检查点通过 |
| 真实模型浏览器 | Next / FastAPI / PostgreSQL + `gpt-4.1-mini-2025-04-14`，6 次调用，保留实际 response ID |
| 多事实描述 | 第一段提取 11 字段，未生成六项安全事实；第二段明确补充 6 项，分别确认后自动生成方案 |
| 解释与预算 | 自由提问只解释保存依据；预算确认卡刷新可恢复，确认后 ¥250 → ¥160 |
| 一句话纠正 | 吃鱼频率差异进入冲突确认，刷新仍可处理；确认后自动生成 ¥150 方案 |
| 币种 | 实际提出每月 50 美元后提示不支持，人民币预算不变 |
| Mock 浏览器 | 两入口、13 次选项回答、预算、冲突、当前 / 历史导出、空方案、专业确认、信息不足恢复通过 |
| 故障恢复 | 未匹配回退、刷新 / 重试 / 放弃；答案提交后丢失响应，重试原 request_id，画像仅增加一个版本 |
| 手机与桌面 | 390 × 844 无横向溢出、方案跳转可用；桌面截图检查，输入框优先于生活方式提示 |

本地证据（忽略目录，全部为虚构资料）：

- `frontend/artifacts/conversation-real-1793762614113/report.json`：真实调用原文、候选、状态与用量。
- `frontend/artifacts/conversation-mock-1793762958531/report.json`：新增入口回归及调整后的布局截图。
- `frontend/artifacts/advisor-1793762961598/report.json`：两入口、分支、导出和响应丢失恢复。
- `backend/artifacts/advisor-conversation-replay.json`：原决策回放。

真实调用后仅微调输入框位置、旧版解释兼容和 Mock 审计标记，未改真实提示词。新版布局由 Mock 浏览器回归验证，未重复消耗真实调用。本轮小样本证明集成可运行，不代表一般文本准确率或临床验证；原 Stage 5 的 10/12 严格匹配及已知差异继续保留。没有把全部 B/C/D 能力标为完成。

## 启动与体验

在已配置 `OPENAI_API_KEY` 的 PowerShell 中：

```powershell
Set-Location 'D:\Personalized Supplement'
.\scripts\stop-demo.ps1
$env:LLM_TIMEOUT_SECONDS = '45'
$env:LLM_MAX_OUTPUT_TOKENS = '4000'
.\scripts\start-postgres-demo.ps1 -Provider openai
```

打开 [本地 Demo](http://127.0.0.1:3000)，选择“直接告诉 AI 我的情况”。原页面若显示 Mock，请刷新。密钥不进入源码或审计报告；首次输入旁保留外部 AI 数据提示。脚本默认仍是 Mock，不静默切换。

虚构起始描述：“我26岁，荤素都吃，每周吃鱼不到一次，蔬菜水果很少，食物种类比较单一。每天睡6小时，醒来仍累，睡前不喝咖啡，一周运动4次。关注睡眠精力和基础营养，优先睡眠精力。”

核对后按提示明确补充适用范围信息。方案出现后可说“为什么推荐这些？”、“把每月预算控制在200元。”或“其实我现在每周吃三次鱼。”观察确认与更新。用虚构资料演示。

浏览器脚本使用隔离的 `playwright-core`；`PLAYWRIGHT_MODULE` 可指向安装目录，`CHROME_PATH` 指向 Chrome。Mock 模式运行 `node frontend/scripts/verify-conversation.cjs` 与 `node frontend/scripts/verify-advisor.cjs`；真实模式明确加 `--real`，会产生模型用量。脚本拒绝非本机域名，每次写新报告目录。

沿用 [OpenAI Structured Outputs 官方说明](https://developers.openai.com/api/docs/guides/structured-outputs)。结构校验不证明语义正确，用户确认与后端验证仍必需。
