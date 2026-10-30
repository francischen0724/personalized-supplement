# M2 PostgreSQL 启动与数据操作

本轮保留 V0 消费者流程和 SQLite 默认路径，新增可显式选择的 PostgreSQL。当前仍为模拟商品与规则，本地 PostgreSQL 容器仅监听 `127.0.0.1:55432`。不需要 OpenAI 密钥或云账号。

## 明早如何验收

1. 阅读 [M1 设计入口](V1_FOUNDATION.md) 与 [M2 交付记录](M2_VALIDATION.md)。
2. 在项目根目录运行以下命令，启动 PostgreSQL 版 Demo：

```powershell
Set-Location 'D:\Personalized Supplement'
.\scripts\start-postgres-demo.ps1
```

打开 <http://127.0.0.1:3000>，按原流程完成一个虚构案例。该脚本先启动本地数据库、显式执行结构升级，再启动原前后端。界面和规则保持原样；原 SQLite 会话不会自动出现在新的数据库中。若前后端端口已在使用，先用 `scripts/stop-demo.ps1` 停止本项目 Demo，再启动所需版本。

3. 停止并重新启动后端，刷新原页面，确认刚才的会话仍可读取：

```powershell
.\scripts\stop-demo.ps1
.\scripts\start-postgres-demo.ps1
```

4. 可重复执行整套验收。它使用专用测试数据库与独立报告目录，不清空应用数据库：

```powershell
.\scripts\validate-m2.ps1
```

该检查会短暂重启本项目 PostgreSQL 容器以验证持久化；运行时不要同时编辑 Demo 会话。新报告路径会在结束时打印。默认验证脚本每次创建新目录，旧 Stage 5/6 与 M2 报告均保留。

## 安装与手动启动

前置环境：Docker Desktop 的 Linux 引擎、Python 3.11–3.13、uv，以及现有 Node/pnpm 前端环境。首次更新依赖：

```powershell
Set-Location 'D:\Personalized Supplement\backend'
uv sync --locked --cache-dir 'D:\Personalized Supplement\.uv-cache'
```

仅启动数据库并选择连接：

```powershell
Set-Location 'D:\Personalized Supplement'
.\scripts\start-postgres.ps1
. .\scripts\use-postgres.ps1
Set-Location .\backend
.\.venv\Scripts\python.exe -m app.dbtool upgrade
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
```

`use-postgres.ps1` 前面的点表示将连接配置写入当前 PowerShell 环境；脚本不输出密码。首次启动生成的 `.env.postgres` 被 Git 忽略。端口首次默认 55432；已有环境以该文件中的端口为准。持久卷保存在 Docker 管理的磁盘中，源码、Python 环境和报告位于 D 盘项目；本轮不移动 Docker 的全局磁盘位置。

应用数据库为 `supplement`；验收数据库为 `supplement_test`。测试为每项用例创建独立 schema，结束时仅清理自己创建的测试 schema；完整回放保留 `audit_...` schema 及本地报告以供追溯。不要把真实数据放入测试数据库。

不使用数据库时可停止容器并保留数据：

```powershell
Set-Location 'D:\Personalized Supplement'
docker compose --env-file .env.postgres stop postgres
```

不要通过删除持久卷来处理普通启动问题。`.env.postgres` 中密码与数据库首次初始化时的密码一致；单独改动这个文件不会修改已有数据库账号密码。

## 迁移和回退

先停止前后端写入，保留源 SQLite 文件。目标需结构已升级且六张业务表为空；工具拒绝覆盖或合并现有记录。以下假定当前环境已选择预期的 PostgreSQL 目标。

```powershell
Set-Location 'D:\Personalized Supplement\backend'
.\.venv\Scripts\python.exe -m app.dbtool import-sqlite --source artifacts/demo.sqlite --dry-run --report artifacts/import-precheck-01.json
.\.venv\Scripts\python.exe -m app.dbtool import-sqlite --source artifacts/demo.sqlite --report artifacts/import-result-01.json
```

预检只读取，实际复制在单个目标事务中进行，校验主键、顺序、计数及内容摘要。源文件保持不变。复制不成功时不切换应用配置；不能把预检通过当作已迁移。报告文件必须使用新名称，避免覆盖旧证据。

没有 PostgreSQL 新记录时，关闭服务并清除当前进程的连接变量，按原 SQLite 方式启动即可。已有新记录时，先停止写入，导出到新 SQLite 文件并核验，再切换：

```powershell
.\.venv\Scripts\python.exe -m app.dbtool export-sqlite --target artifacts/rollback-01.sqlite --report artifacts/rollback-01.json
$env:SUPPLEMENT_DATABASE_URL = ''
$env:SUPPLEMENT_DB_PATH = 'D:\Personalized Supplement\backend\artifacts\rollback-01.sqlite'
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
```

导出只发布校验通过的新文件，拒绝覆盖已有文件。不要将“切回迁移前旧库”当作包含新记录的回退。迁移工具面向当前小型 Demo，采用全量内存快照；大规模在线迁移属于后续范围。

## 自动检查与排错

- `scripts/validate.ps1`：原离线流程、SQLite 测试、前端构建；PostgreSQL 专项会明确显示跳过。
- `scripts/validate-m2.ps1`：加上 PostgreSQL 回归、迁移、两个后端进程的幂等请求、数据库停启及回退。
- `.github/workflows/checks.yml`：Linux 上使用独立 PostgreSQL 服务运行回归和 HTTP 验收；远程运行状态以 GitHub Actions 实际记录为准。
- 应用不在启动时隐式建表。未初始化或版本不兼容时，先确认目标，再执行 `app.dbtool upgrade`。
- 数据库连接失败不会切回 SQLite；保留原 request_id 重试，避免将网络超时误认为命令一定未提交。
- `.env.postgres`、数据库和 `backend/artifacts/` 内报告不提交 Git。

本次 Docker Desktop 启动曾因两处残留通信文件报错：`%LOCALAPPDATA%\Docker\run\dockerInference` 与 `%LOCALAPPDATA%\docker-secrets-engine\engine.sock`。停止残留 Docker 进程后，同时将这两个只含临时通信文件的目录改名备份，再启动后恢复。未恢复出厂、未删除镜像或持久卷；遇到目录含其他内容时不应照搬目录操作。见 [Docker 的同类问题记录](https://github.com/docker/desktop-feedback/issues/531)。
