# Personalized Supplement — A+ Demo

**当前体验：Demo 2.0 已接回 1.0 的 AI 聊天页面，标准问卷保持原样。** 从首页「和 Advisor 聊聊」进入：文字多字段直接保存 → 动态补问 → 同一字段两次未明确后跳过 → 模拟初步方案；从「我的信息」修改后重新生成。沿用 ABL 原风格、页头、聊天画布、输入框与营养包侧栏。AI 与标准问卷各自保存进度，不自动互相覆盖。

当前分支 `codex/demo2-text-intake`。1.0 固定标签 `demo1-baseline-20261116`（50322e2），2.0 独立流程保存于 c2db921，原 UI 整合作为后续提交。未合并 main、未部署线上。见 [交付与验收说明](docs/DEMO2_TEXT.md) 和 [Git 更新方式](docs/GIT_WORKFLOW.md)。

运行 `.\scripts\start-demo2.ps1 -Provider openai` 后访问 http://127.0.0.1:3010 ，`/demo2` 同样进入原风格 AI 页面。配置仍为模拟规则，模型沿用现有服务；没有接入公司正式营养知识库。

以下保留早期阶段记录；与当前接受策略不一致的批量确认和旧入口描述，以 Demo 2.0 交付说明为准。

基于已确认用户信息、显式规则和可追溯决策的个性化营养配置 Demo。

**2026-11-03：自由描述闭环已实现，待用户重新体验。** 按 Stage A 反馈去掉双栏重复资料与展开的逐题气泡，增加真实语言入口：一次描述多项信息 → 必要确认与追问 → 自动方案 → 一句话修改 → 确认更新。6 次真实 OpenAI 浏览器调用通过；推荐规则和优化器保留，新增受限 Advisor API。见 [本轮改造与验收](docs/ADVISOR_CONVERSATION.md)。单品调整、英文 / USD、RAG 和 Wearables 继续后置。

**当前交付：M3 / 0.6.0，固定 SKU → 可追溯每日模拟方案。** 支持成分/标签口径、有限允许数量、30 天组合、快照、JSON/CSV 导出及独立重放；仍使用六件模拟商品。MVP 仅包含用户评估到个人方案，不含下单、工厂或履约。见 [M3 验收](docs/M3_VALIDATION.md)、[实施范围](docs/M3_PLAN.md) 和 [公司资料接入清单](docs/M3_DATA_HANDOFF.md)。

**2026-10-30：V1 Foundation M1/M2 本地与远程 Linux 验收通过。** 已完成 A+ 设计包、PostgreSQL 适配、迁移/回退工具、本地数据库容器及自动检查；业务规则、问答和前端保持 V0 0.5.1。查看 [设计入口](docs/V1_FOUNDATION.md)、[本轮验收](docs/M2_VALIDATION.md) 和 [PostgreSQL 启动说明](docs/POSTGRES_GUIDE.md)。

启动 PostgreSQL 版：`.\scripts\start-postgres-demo.ps1`；真实语言模式在已有密钥时加 `-Provider openai`。完整复验继续使用 `.\scripts\validate-m2.ps1`。SQLite 方式继续可用，不自动搬迁数据。引导评估、Stage A、M3、M2 与 `v0.5.1` 历史基线保留。

Stage 6 测试前修正版 **0.5.1** 已准备：修正蛋奶素分支和未选原因、补充安全分支测试，原业务规则数量与提问优先级不变。当前等待用户体验反馈，见 [修正说明](docs/STAGE6_PRECHECK.md) 和 [逐项测试](docs/STAGE6_USER_TEST.md)。
“知养”已完成真实 Provider 浏览器闭环、主动故障恢复、案例回放和纯源码安装验证。默认 Mock 无需密钥；所有领域判断仍由后端负责。真实提取复测严格匹配 10/12，两个已知语义差异保留，不宣称语言质量全绿。

先阅读 [五分钟演示与启动指南](docs/DEMO_GUIDE.md)、[Stage 5 验收记录](docs/STAGE5_VALIDATION.md) 和 [已知限制](docs/LIMITATIONS.md)。

项目工作目录：`D:\Personalized Supplement`。后续开发、虚拟环境、缓存与运行文件均优先留在 D 盘。

所有商品、价格、分数、成分标签与份数都是人工编写的演示数据。它们不构成营养缺乏诊断、真实剂量建议或补剂有效性的证据。

## 安装与启动

前端首次安装与本地启动（后端环境需先按下方命令安装）：

```powershell
Set-Location 'D:\Personalized Supplement\frontend'
pnpm install --frozen-lockfile
pnpm build
Set-Location 'D:\Personalized Supplement'
.\scripts\start-demo.ps1
```

打开 [中文消费者 Demo](http://127.0.0.1:3000)。脚本默认 Mock，后台启动前后端；用 `.\scripts\stop-demo.ps1` 停止并保留记录。本轮验证 Node.js 24 / pnpm 11.19.0，详见 [启动与演示指南](docs/DEMO_GUIDE.md)。

需要 Python 3.11–3.13 和 uv。PowerShell：

```powershell
Set-Location 'D:\Personalized Supplement\backend'
uv sync --locked --cache-dir 'D:\Personalized Supplement\.uv-cache'
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
```

启动后访问 [API 文档](http://127.0.0.1:8000/docs) 或 [健康检查](http://127.0.0.1:8000/health)。使用 uv 锁文件安装依赖；不会修改系统 Python 环境。默认数据库位于 `backend/artifacts/demo.sqlite`，重启保留记录。

可选：启动前用 `$env:SUPPLEMENT_DB_PATH = 'D:\Personalized Supplement\backend\artifacts\another.sqlite'` 指定数据库。当前不自动加载 `.env`。Mock 不需要 API key；真实模式读取进程环境中的 `OPENAI_API_KEY`（兼容 `LLM_API_KEY`）。

启用真实接口，在已配置密钥的 PowerShell 中运行：

```powershell
$env:LLM_PROVIDER = 'openai'
$env:LLM_MODEL = 'gpt-6-luna'
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
```

真实模式调用 OpenAI Responses API 做结构化意图识别及资料提取，推荐仍由确定性后端决定。密钥不写入数据库或报告。超时、拒答、非法输出或缺少密钥时返回结构化输入入口，不自动切换到 Mock。

## 一条命令验证完整 HTTP 流程

阶段 3 演示（临时服务固定使用 Mock，不产生模型调用）：

```powershell
.\.venv\Scripts\python.exe -m app.http_demo --language
```

覆盖自由描述、用户确认、必要问题、推荐、与旧画像冲突、显式解决冲突、未知输入回退以及放弃输入。结束后关闭临时服务，保留 `artifacts/http-language-demo.sqlite` 与报告。Mock 只支持六条固定文本，不代表一般语言理解。

原阶段 2 的结构化演示也可继续运行：

```powershell
.\.venv\Scripts\python.exe -m app.http_demo
```

该命令会在本机临时启动真实 Uvicorn 服务，按后端返回的问题逐题作答，然后生成组合、调至 200 元预算、将饮食改为纯素并重新生成。当前示例为 13 次结构化回答、3 份运行记录；这不是产品固定题数。结束后关闭临时服务，保留 `artifacts/http-demo.sqlite` 和 `artifacts/http-demo-report.json`。也可以通过 `--base-url http://127.0.0.1:8000` 使用已启动的服务。

演示商品变化：默认鱼源 Omega-3 + 纤维 + 基础营养组合 → 200 元预算下鱼源 Omega-3 + 纤维 → 改为纯素后 B12 + 纤维。所有数值只验证配置逻辑。

## 验收与回放

在项目根目录运行 `.\scripts\validate.ps1` 可执行整套离线交付检查，包括下面的后端检查、11 类故障注入和前端测试/类型/契约/生产构建。不会调用真实模型。浏览器测试与真实提取需要单独显式运行，见演示指南。

```powershell
.\.venv\Scripts\python.exe -m app.validate
.\.venv\Scripts\python.exe -m app.replay --report artifacts/replay-report.json
.\.venv\Scripts\python.exe -m app.language_demo --provider mock
.\.venv\Scripts\python.exe -m pytest --basetemp=artifacts/pytest-tmp
.\.venv\Scripts\ruff.exe check app tests
```

`app.validate` 只检查契约；`app.replay` 真实执行 12 个案例、19 个检查点，包含画像纠错、生活变化、预算调整、停止和非法离线提取结果。每次回放创建新会话，不删除旧记录。用 `--scenario P07` 可以单独回放预算场景。

当前测试覆盖契约、组合优化、语言适配器、冲突、超时、拒答、截断、过期结果、并发修改、幂等请求与重启恢复；自动测试不调用真实模型。验收结果和已知提取差异见 [语言层说明](docs/LANGUAGE_LAYER.md)。当前测试依赖会产生两条弃用提示，不影响检查结果。

可选真实提取回放，会调用 API 并产生用量：

```powershell
.\.venv\Scripts\python.exe -m app.language_demo --provider openai
```

六条虚构样例的逐项期望、实际提取、隔离检查、模型/延迟/tokens 写入 `artifacts/language-openai-report.json`。严格字段比较有差异时退出码为 1，报告保留差异；不为追求全绿而自动确认不一致的输出。

导出 JSON Schema 与包含配置内容、SHA-256 的快照：

```powershell
.\.venv\Scripts\python.exe -m app.validate --manifest artifacts/config-snapshot.json --export-schemas artifacts/schemas
```

`artifacts/` 为生成目录，不提交 Git。最终运行记录保存画像、约束、配置内容、代码指纹、规则和证据引用。

## 目前包含

- 17 个有明确用途的画像字段及 17 道标准问题。
- 4 条模拟营养候选规则、4 条生活方式/画像提示规则。
- 7 条支持范围检查规则、6 个模拟商品。
- 12 个固定案例、19 个检查点，以及 6 条精确匹配的 Mock 输入规格。
- Pydantic 契约、共享规则解释器、Controller、采集策略、候选聚合、穷举优化、SQLite 事务和 FastAPI。

所有就绪判断由 Controller 负责。未知安全信息保留未知；用户明确报告范围外情况时暂缓；预算、数量、份数、饮食和模拟成分去重都是硬约束。允许零商品结果。修改画像会使旧方案失效，旧方案及证据仍可读取。

## 阅读顺序

1. [架构与冻结边界](docs/ARCHITECTURE.md)
2. [状态机与转换规则](docs/STATE_MACHINE.md)
3. [数据契约与配置维护](docs/DATA_CONTRACTS.md)
4. [固定案例与验收条件](docs/SCENARIOS.md)
5. [实施顺序与当前进度](docs/IMPLEMENTATION_PLAN.md)
6. [API 请求与返回约定](docs/API_CONTRACT.md)
7. [语言层、配置、回退与评估](docs/LANGUAGE_LAYER.md)
8. [中文前端、演示步骤与 Stage 4 验收](docs/STAGE4_FRONTEND.md)
9. [V0 演示与本地交付指南](docs/DEMO_GUIDE.md)
10. [Stage 5 验收与证据](docs/STAGE5_VALIDATION.md)
11. [已知限制](docs/LIMITATIONS.md)

## 目录

```text
backend/
  app/
    domain/          # Pydantic 领域模型；不访问数据库、不调用 LLM
    data/            # 当前唯一的演示配置来源（JSON）
    services/        # 画像、三态规则、Controller/采集、组合优化
    language/        # 提取契约、提示词、Mock/OpenAI、调用与失败回退
    contracts.py     # 跨文件引用和业务约束校验
    service.py       # 应用命令、事务、版本与记录编排
    repository.py    # SQLite 持久化与幂等请求
    main.py          # FastAPI factory
    validate.py      # 契约校验与导出
    replay.py        # 12 案例 / 19 检查点的实际算法回放
    http_demo.py     # 自动启动服务并执行真实 HTTP 演示
    language_demo.py # 固定虚构样例的 Mock / 真实接口提取评估
  tests/            # 契约、算法、状态、持久化与 API 测试
  pyproject.toml
  uv.lock
docs/
```

`frontend/` 包含 Next.js / TypeScript / Tailwind 消费者界面、从后端生成的契约类型、20 项前端测试及契约检查脚本。`scripts/` 提供本地前后端启动与停止命令。API 文档仍是开发调试入口。

## Mock 约定

Mock mode only supports predefined demo utterances and is not intended to emulate general language understanding.

`mock_extractions.json` 定义六条已知输入。Mock 只忽略首尾空白，必须精确匹配；未匹配时提供结构化入口。夹具内的时间、证据 ID 和初始版本不进入运行时，均由服务器绑定当次会话。Mock 与真实 Provider 共用公开提取、验证、确认、冲突及回退流程。

## 交付状态

阶段 1–5、Stage 6 工程修正、M1/M2 和 M3 已完成。M3 0.6.0 通过 SQLite 181 项、PostgreSQL 196 项、前端 23 项、12 案例/19 检查点、11 类故障检查、浏览器验收和生产构建。用户产品验证仍需继续。历史 Stage 5 的 12 条真实提取样例严格匹配 10/12；M3 另验证一条真实 Provider 虚构输入到每日方案，不把单例通过解释为重新评估总体语言质量。这些检查不验证临床有效性。

私有源码仓库为 [francischen0724/personalized-supplement](https://github.com/francischen0724/personalized-supplement)，主分支 `main`，演示基线标签 `v0.5.1`。日常版本操作见 [Git 使用说明](docs/GIT_WORKFLOW.md)。仓库用于源码管理，尚未部署在线网站。

Git 建立前的源码包和逐文件哈希清单位于 `backend/artifacts/releases/v0.5.1/v0.5.1-demo-source.zip` 与同目录 `release-manifest.json`；旧 `backend/artifacts/stage5/` 源码包和验收证据继续保留。`v0.5.1` 标签用于原演示基线；M2 与 M3 有各自分支/标签，当前源码不是旧 ZIP 的逐字节副本。生成的 QA 报告留在本地 artifacts，不提交 Git。
## Demo 2.0 文字版（2026-11-16）

新入口 `/demo2`：一段话提取多个字段，明确内容直接保存，按需补问；同一字段两次未明确后跳过。可编辑画像、查看模拟方案和历史、下载可回放记录。15 个信息分组、55 个原子字段、50 个候选问题模板均可配置。

```powershell
# 本地独立端口与 demo2-local.sqlite，不修改原来的会话库。
.\scripts\start-demo2.ps1 -Provider openai
# 没有配置模型密钥时，使用固定示例和直接填写：
.\scripts\start-demo2.ps1 -Provider mock
# 停止本次启动的 Demo 2.0 进程，保留资料：
.\scripts\stop-demo2.ps1
```

访问 http://127.0.0.1:3010/demo2 。OpenAI 模式读取已有环境变量 `OPENAI_API_KEY` 或 `LLM_API_KEY`；失败不会静默切换成模拟提取。开发和验收说明见 [DEMO2_TEXT.md](docs/DEMO2_TEXT.md)。
