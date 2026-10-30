# M1 M2 交付与验收记录

日期：2026-10-30（America/Los_Angeles）。M1 四份设计材料已完成；M2 本地交付与远程 Linux 自动验收通过。应用业务版本继续为 V0 0.5.1，新增的是 PostgreSQL 数据基础；A+ 商品模型尚未实现。

## 改动与范围

- [M1 设计入口](V1_FOUNDATION.md)：A+ 范围、数据模型示例、迁移方案及公司依赖。
- 保留 SQLite 默认运行方式，新增 SQLAlchemy Core / psycopg PostgreSQL 适配器和 Alembic `0001_v0_records`。
- 保留六类记录、JSON 状态和原请求/响应；写事务锁保护画像版本及请求去重，读事务提供一致快照。
- 增加只读迁移预检、空目标导入、逐表核验及导出新 SQLite 文件的回退工具。
- PostgreSQL 本地容器、启动脚本、自动检查与 GitHub Actions 配置。

Controller、规则解释器、优化器、语言提供方、模拟 JSON 配置、领域契约和前端页面与 `v0.5.1` 无差异。画像服务仅修改存储接口类型注解。未新增营养规则、未调整问答顺序、未调用真实模型、未部署公网。

## 本地验收结果

完整执行命令：

```powershell
.\scripts\validate-m2.ps1 -ArtifactDirectory 'D:\Personalized Supplement\backend\artifacts\m2\delivery-20261030-01'
```

| 项目 | 结果 |
| --- | --- |
| SQLite 后端回归 | 157 通过；15 项 PostgreSQL 专项明确跳过 |
| PostgreSQL 模式后端回归 | 172 通过，包含 15 项新数据库专项 |
| 案例回放 | 12 案例、19 检查点通过 |
| Mock 语言 | 6/6，通过同一确认与回退流程 |
| SQLite 实际 HTTP | 结构化入口和语言入口通过 |
| PostgreSQL 实际 HTTP | 结构化、语言、两个独立后端进程的同时创建与修改通过 |
| PostgreSQL 失败检查 | 写入中断原子回滚、连接被终止后恢复、只读约束与一致快照通过 |
| 重启 | PostgreSQL 容器及 HTTP 进程实际重启后记录、审计与重复请求响应保留 |
| 迁移及回退 | 预检不写入、拒绝非空目标/坏源、复制失败回滚、完整复制、继续写入、导回新 SQLite 通过 |
| 原有故障验收 | 11 类通过，包括响应丢失后的同请求重试、进程中断后的语言预留恢复 |
| 前端 | 20 测试、契约同步、生产构建、类型检查通过 |
| 静态检查 | Ruff（含迁移脚本）、Git 差异格式检查通过 |

保留两项既有 Starlette / AnyIO 弃用提示；本轮不扩大依赖升级范围。前端未改动，本轮检查构建与接口，未重新执行浏览器逐页人工体验。

## 可追溯证据

完整结果位于 `backend/artifacts/m2/delivery-20261030-01/`：

- `checks/summary.json`：14 个交付检查步骤均退出 0，含逐项耗时。
- `checks/backend-tests.xml` 与 `checks/backend-tests-postgres.xml`：两种数据库的测试明细。
- `postgres/report.json`：迁移核验、两个 HTTP 进程、停启及回退结果。
- `postgres/source.sqlite`：18 个虚构会话的迁移源，核验前后文件 SHA-256 一致。
- `postgres/rollback.sqlite`：包含 PostgreSQL 后续新增记录的导出文件。

迁移前后分别核对六表：18 会话、27 证据、173 变更、156 事件、14 运行和 61 个请求记录。继续完成 HTTP 演练和修改后，导出核对 21 会话、60 证据、208 变更、305 事件、19 运行和 104 个请求记录。内容摘要按稳定主键及原始 seq 核对，避免不同数据库的文本排序规则造成误报。

专用测试库保留完整演练 schema `audit_58696f39081c425ba54746158990d02a`。原用户 SQLite 数据库保持原样，当前 PostgreSQL 演示使用独立数据库。凭据、报告及数据库均被 Git 忽略。

## 版本与远程检查

M1 提交为 `4e7d9ce`，M2 实现为 `67f561c`，故障脚本跨平台修正为 `6504e6d`。均已推送到私有仓库的 `codex/v1-foundation` 分支；`main` 与 `v0.5.1` 保持原基线。验收材料收口后使用 `foundation-m2-20261030` 标签固定版本。

[GitHub Actions 远程验收](https://github.com/francischen0724/personalized-supplement/actions/runs/41035945402) 对实现提交 `6504e6d8e51b3a9d16ecb3af6efb9c88aba2a072` 全部通过，包括 Linux 安装、SQLite/PostgreSQL 回归、迁移与 HTTP 演练、11 类故障检查、前端测试、契约、构建和类型检查。数据库容器实际停启由本地验收覆盖。

首轮 Linux 检查在故障脚本复用已关闭的 HTTP 连接时失败。修正为故障探测使用新连接，仍断言原响应失败、画像未变化、同一请求重试只提交一次。`backend/artifacts/m2/faults-linux-portability-01/` 保留修正后的本地 11 项通过记录；后续远程全套通过。最终文档提交仅记录已验证结果，不重复运行相同代码测试。

## 明早检查与后续

按 [PostgreSQL 启动与数据操作](POSTGRES_GUIDE.md) 阅读材料、启动 Demo、创建虚构会话并停启检查，也可运行一条命令重复完整验收。新数据库初始不包含原 SQLite 会话，界面需要从首页开始新测评。

后续进入 M3 前仍需公司商品样例、允许数量的审核依据和分装能力。M1/M2 没有解决 LLM 相对问卷的产品价值验证，也没有把 Stage 6 用户体验、真实推荐或生产安全标记为完成。

Docker Desktop 的残留临时通信文件问题已修复，未恢复出厂或删除 Docker 数据。完整 PostgreSQL 容器重启验收随后通过；无需用户为本轮再次授权。
