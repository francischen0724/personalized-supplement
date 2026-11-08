# ABL UI/UX 项目交接 Context

更新日期：2026-11-07。本文用于上传到 Claude，描述现有项目与本轮 UI 优化目标；代码和 Git 状态可能随后变化，开始开发前重新核对。

## What are you trying to achieve?

优化 ABL（Personalized Supplement）个性化营养补充剂 Demo 的 UI/UX，在已有可运行项目上提升首页、测评、AI 聊天和营养报告的视觉一致性、信息层级、交互流畅度与移动端体验。

参考 [Lemonbox 官网](https://www.lemonbox.com/en/) 的品牌呈现，以及项目中已记录的分阶段问卷、营养报告体验；参考 [Persona 官网](https://www.personanutrition.com/) 和 [Persona Wellness Advisor](https://ai.personanutrition.com/) 的健康顾问与连续聊天体验。保留 ABL 自身品牌，不照搬商家品牌资产或医疗效果宣称。

产品必须保留两种交互：标准问卷分阶段、单题展示；AI 模式连续聊天。两者共用问题逻辑、用户资料与推荐内核。本轮主要优化前端，保留现有业务行为和模拟营养规则，不引入 RAG，不做无关重构。每次完成一个明确功能或一轮 UI 验收，本地验证后再安排部署。

## 项目与工作目录

- ABL 是面向消费者的个性化营养体验 Demo：了解基本资料、目标、生活习惯与身体情况，展示个人营养报告和模拟每日补充方案。
- 唯一开发目录：`D:\Personalized Supplement`。不要使用空目录 `D:\Trading Agent\Personalized Supplement`。
- 上传此文档或在描述中填写路径不代表已连接本地文件系统；实际编辑前确认工具能够访问上述目录。
- 当前分支：`codex/conversation-shared-questions`；HEAD：`6d2f6eb`。
- 工作区存在重要未提交修改，包括最新交互修复、启动脚本和凭据忽略规则。开始前检查 Git 状态，保留这些修改，不要 reset、覆盖或只依据 GitHub 版本开发。
- 不要让两个开发助手同时修改同一批文件。

## 开始前阅读

以下路径均相对于项目根目录：

- `AGENTS.md`
- `docs/IMPLEMENTATION_PLAN.md`
- `docs/ARCHITECTURE.md`
- `docs/LANGUAGE_LAYER.md`
- UI 参考记录：`docs/LEMONBOX_STUDY.md`、`docs/PERSONA_INTAKE.md`、`docs/STANDARD_QUESTIONNAIRE_REPORT.md`。

文档含历史方案，以顶部最新说明、当前代码及用户最新要求为准。

## 技术与运行

- 前端：Next.js、React、TypeScript、Tailwind/CSS、Lucide；后端：Python/FastAPI；当前部署使用 SQLite。
- 主要 UI 文件位于 `frontend/src/components/`；样式位于 `frontend/src/app/globals.css`、`advisor.css`、`wellness.css`。
- 本地双击 `start-abl.cmd` 启动、`stop-abl.cmd` 停止；访问 <http://127.0.0.1:3000>。
- 修改后注意重新构建或使用开发模式查看，避免看到旧构建。依赖遵循仓库中的 `pnpm-lock.yaml` 和 `uv.lock`。

## 必须保留的交互

- 标准问卷：基本信息 → 营养目标 → 生活习惯 → 身体状况；分阶段单题展示，保留上一题。
- AI 模式：连续消息流、助手问题下方选项、底部输入框、“我的信息”；不要恢复逐条修改或返回上一题按钮。
- 明确的普通信息纠正直接保存；随后重新显示当前未答题及选项。含糊信息需澄清；隐含冲突、安全相关变更、涉及未成年年龄的纠正和预算变更仍需确认。完整策略见 `docs/LANGUAGE_LAYER.md`。
- AI 聊天中的明确身高输入如 `6'1`、`6 feet 1 inch` 支持转换为 `185.4 cm`；标准问卷数值输入仍遵循标明的单位。
- 两种模式共享资料、问卷进度、报告和推荐内核，切换及刷新不能丢失已保存信息。

## 设计参考与边界

- [Lemonbox 官网](https://www.lemonbox.com/en/)：此前问卷实测来自其微信小程序，详见本地研究记录；不要假定官网可以直接进入同一网页版问卷，也不要把有限实测当作其完整内部算法。
- [Persona 官网](https://www.personanutrition.com/)：参考健康顾问和个性化营养产品呈现；连续聊天重点参考 [Persona Wellness Advisor](https://ai.personanutrition.com/)。
- 优化留白、字体、颜色、按钮状态、进度表达、聊天滚动、报告层级和移动端布局；沿用 ABL 品牌及现有中文内容，除非用户另提要求。
- 营养规则、商品和分数仍为模拟数据，不改成真实医学结论；不更改推荐内核、API 契约或数据库结构来实现纯 UI 调整。
- LLM 处理语言理解与对话表达，后端负责问题适用性、数据校验、流程状态及推荐决策；不要把这些职责移到前端或交给模型自行决定。

## 验收与部署

- AWS Lightsail 已上线，HTTPS 和 reviewer 访问密码已配置；用户在本次部署后反馈主要流程正常。这是用户验收反馈，不代表所有分支均已穷举验证。
- 线上地址：<https://abl-demo.3-141-212-230.sslip.io>。
- 本地修改不会自动更新线上。先本地验收，再 Git 提交与推送，最后按用户安排部署；保留云端密钥、数据库和测试记录。
- UI 验证覆盖桌面与手机、两种入口、信息纠正、刷新恢复、加载和错误状态；运行相关前端测试、类型检查及生产构建。
- `.secrets/` 是本地凭据目录，本轮 UI 工作不读取、展示、提交或打包其中内容。也不要上传真实数据库、聊天记录或环境变量密钥到 Claude。
