# Stage 5 验收记录

验收日期：2026-09-17（America/Los_Angeles）。结论：**V0 本地演示工程验收通过；真实提取语义评估存在已知差异，不能标记为全绿。** 阶段 1–5 的本轮实施范围已收口。

## 冻结与改动范围

开始前保存 Stage 4 的 84 个源码文件、OpenAPI 和逐文件哈希：

- `backend/artifacts/stage5/baseline.json`
- `backend/artifacts/stage5/stage4-source-baseline.zip`
- 基线汇总 SHA-256：`6d0c97ce20c4b9bf81cb14b416045332e7ef2eff1617289ff90914c7dcefe4f0`

仓库没有历史提交且未配置 Git 作者，使用 ZIP 和哈希冻结，没有虚构 commit/tag。最终源码和清单为 `v0-demo-source.zip`、`release-manifest.json`，均位于同一目录。可以在 backend 执行 `python -m qa.package_release` 重新核对并打包当前源码。

产品代码仅两处变化：提示词 v1.1 → v1.2，要求用户明确说出饮食模式才提取 `diet_type`；页脚阶段标记改为 V0。领域状态、Controller、规则解释器、采集、安全、推荐、优化器、API 及演示配置均保持 Stage 4 语义。新增内容为 QA 工具、浏览器冒烟脚本、验证入口和交付文档。

## 分层验证结果

| 验证层 | 结果 | 证据 |
| --- | --- | --- |
| 领域配置契约 | 通过：17 字段/17 问题/8 决策规则/7 范围规则/6 商品 | `checks/contracts.log` |
| 后端回归 | 129/129；两条既有依赖弃用提示 | `checks/backend-tests.log` |
| 规则回放 | 12/12 案例，19/19 检查点 | `replay-report.json` |
| Mock 提取 | 6/6 | `checks/mock-language.log` |
| 真实本地 HTTP | 结构化、Mock 语言两条完整流程通过 | `checks/http-structured.log`、`checks/http-language.log` |
| 前端回归 | 19/19 | `checks/frontend-tests.log` |
| 静态与构建 | Ruff、契约一致性、TypeScript、Next 生产构建通过 | `checks/` 对应日志 |
| 隔离故障组 | 11/11；不调用真实模型 | `fault-http-report.json` |
| 真实 Provider 浏览器 | 完整闭环通过，2 次真实调用 | `real-browser-audit.json` |
| 故障浏览器 | 4 条恢复路径通过 | `fault-browser-audit.json` |
| Mock 浏览器 | 4 条脚本化冒烟通过 | `mock-browser-audit.json` |
| 纯源码安装 | 新建虚拟环境/node_modules/构建，启动、停启与记录恢复通过 | `clean-install-source.json`、`clean-install-report.json` |

以上相对证据路径均以 `backend/artifacts/stage5/` 为根。综合浏览器检查在 `browser-report.json`；离线命令汇总在 `checks/summary.json`。故障组单独执行，随后最终验证入口使用 `-SkipFaults`，避免无意义重复。

## 真实 Provider 的完整浏览器链路

会话：`2d422837-9f82-41df-a33b-bb01b761d125`。隔离数据库：`real-browser.sqlite`。

所有写操作通过页面完成：自由描述 → 17 项候选及引用 → 确认 → 鱼类/植物性食物澄清 → READY → ¥250 组合 → ¥200 预算下 ¥160 → 自由描述“其实我现在每周吃三次鱼。” → 刷新仍保留待确认冲突 → 显式使用新值 → 旧方案失效 → 新组合 ¥150。没有 API/数据库预填或后台确认。

只读审计核对：最终画像版本 4，三次配置价格分别为 25000/16000/15000 分；前两次 `is_current=false`，最后一次为 true。模型均为 `gpt-4.1-mini-2025-04-14`，提示词均为 v1.2。每份运行保存画像、约束、规则、证据引用、完整配置快照及指纹、源码指纹和相关模型调用。

消费者页面显示外部 AI 数据提示、候选依据、明确冲突选择、过期方案提示、生活提示和其他候选排除原因。

## 固定虚构输入的真实语义评估

`backend/qa/personas.json` 定义 12 条预先标注的描述，覆盖多目标、含糊频率、明确否认、用药、未支持信息、症状不能当诊断、真实补剂不能映射模拟 SKU、内部矛盾和与旧值冲突。这是提取评估，**不是 12 条完整浏览器 E2E**。

| 指标 | v1.1 首轮 | v1.2 复测 |
| --- | --- | --- |
| 严格字段/状态/值匹配 | 11/12 | 10/12 |
| 未确认画像隔离 | 12/12 | 12/12 |
| 无原文支持的额外 known 字段 | 1 | 0 |
| 额外 known 安全字段 | 0 | 0 |
| 人工期望 known 字段的遗漏/差异 | 0 | 1 |

首轮 P01 从吃鱼描述额外推断整体饮食为荤素，因而收紧提示词。复测消除了该误推断，但 P03 的睡眠状态为 unknown 而非 ambiguous；P10 缺少单目标 primary_goal。保留原期望，两轮均因严格差异返回退出码 1，不反复重跑挑选全绿结果。

证据：`real-personas-01.json`、`real-personas-02.json`，并保留各自 SQLite。每行包含原文、期望、实际字段、原文引用、模型、提示词版本/哈希、延迟、tokens、调用结果和隔离检查。两轮共 24 次调用，加完整浏览器 2 次，Stage 5 合计 **26 次真实模型调用**。

该结果支持“集成与隔离机制有效”，不支持一般提取准确率或临床安全性结论。详细限制见 [LIMITATIONS.md](LIMITATIONS.md)。

## 主动故障注入

`qa.fault_server` 使用真实 OpenAI SDK + `httpx.MockTransport`，所有请求在本地截获，Provider 名称明确为 `qa_fault`。它不进入产品 Provider 配置，不使用真实密钥，不向外网发送请求。

11 项 HTTP/进程检查：超时、连接错误、401、429、上游 500、拒答、非法引用；确认提交后响应丢失；调用期间真实终止/重启进程；真实 SQLite 写锁失败；缺少密钥。检查失败输入无画像/证据污染、错误详情不泄露、同请求幂等和原子失败后可重试。

四条实际浏览器故障路径：

| 注入 | 页面验证 | 审计结果 |
| --- | --- | --- |
| 等待 21 秒后抛 SDK 超时 | 处理中刷新恢复 → 回退 → 手动填年龄 → 继续提问 | 只有手动确认使版本变为 1 |
| SDK 返回 401 | 回退 → 放弃描述 → 年龄题 | 画像仍为版本 0 |
| 确认事务提交后改为 502 响应 | 显示结果不确定 → 原请求重试 → 正常下一题 | 版本 1、一次 change |
| 调用中真实杀掉 Uvicorn | 离线提示 → 刷新 → 重启同库 → 重新连接 → 显式放弃 | 版本 0、无自动确认 |

HTTP 故障组为缩短测试采用 1 秒配置超时，并自然等待预留过期；浏览器超时组使用 20 秒配置、21 秒注入延迟。GET 始终只读，没有通过数据库改时间或改状态来模拟恢复。

## 纯净安装与可重复执行

在 `backend/artifacts/stage5/clean-install/` 创建源码副本，不复制 `.venv`、`node_modules`、`.next`、`.env` 或旧数据库。执行锁定依赖安装、Next 生产构建、配置校验及 Mock HTTP 流程后，通过副本自己的启动脚本启动两端。浏览器填写年龄，停止/恢复评估，再停启两端、刷新确认当前问题和画像版本仍保留。

复用本机 D 盘包下载缓存，因此这是**无旧运行环境/数据的干净安装**，不是完全空白 Windows 系统或无缓存下载测试。副本中的产品代码与最终产品代码一致；交付文档和 QA 工具后续整理不影响该结论。结束后停止副本进程，正式目录恢复默认 Mock 服务。

重跑方式见 [DEMO_GUIDE.md](DEMO_GUIDE.md)。新增 `frontend/e2e/cua-smoke.js` 四个可重复 UI 场景：快速入口/停止/刷新/恢复、空组合、专业确认摘要、未知 Mock 描述刷新后放弃。空组合和专业确认明确使用界面上的虚构预填入口，不冒充自然语言提取。

## 本轮不扩展的范围

没有新增账户、支付、公网部署、RAG、学习算法、真实商品知识或临床规则。未覆盖跨浏览器全面兼容、读屏、长时间压力、公网代理/TLS 和物理磁盘事故。V0 后续工作应基于具体产品反馈或新的质量目标开展。

接口实现沿用 Structured Outputs。核对资料为 [OpenAI 官方 Structured Outputs 文档](https://developers.openai.com/api/docs/guides/structured-outputs)；结构约束不替代本项目的语义核对和用户确认。
