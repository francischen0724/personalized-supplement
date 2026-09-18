# Stage 4 — 中文消费者 Web Demo

项目位于 `D:\Personalized Supplement`，前端位于 `frontend/`。品牌“知养”仅为本地演示的临时名称。

## 对本轮建议的取舍

采纳薄前端、两种入口、逐项确认、模糊信息、三种冲突处理、失败恢复、专业确认、空组合、预算优化、画像修改和可见数据提示。前端不调用模型，不决定问题顺序、就绪状态、冲突或商品选择。

两处服从现有契约：

- 画像没有性别字段，界面不会新增、保存或通过“男”推断孕期选项。
- `sleep_energy` 是一个“睡眠与精力”目标。首要目标在已选目标中确认，问题顺序由 Controller 决定，必要范围信息优先。

保留 Stage 3 的真实提取差异：六条虚构样例中，一条额外输出 `primary_goal: ambiguous`。Stage 4 没有调整提示词或模型，也没有把这个差异标记为已解决。

## 运行

需要 Python 后端环境，以及 Node.js 20.9+ 和 pnpm。当前验证环境为 Node 24、pnpm 11，依赖版本由锁文件固定。项目 pnpm 缓存与 store 配置在 `frontend/pnpm-workspace.yaml`，指向项目 D 盘目录。

```powershell
Set-Location 'D:\Personalized Supplement\frontend'
pnpm install --frozen-lockfile
pnpm build
Set-Location 'D:\Personalized Supplement'
.\scripts\start-demo.ps1
```

打开 <http://127.0.0.1:3000>。启动脚本默认 Mock，隐藏启动两个本地进程，只绑定 `127.0.0.1`。日志和 PID 位于 `frontend/artifacts/`；会话仍使用原来的 `backend/artifacts/demo.sqlite`。已占用的端口不会被脚本强制清理。

```powershell
# 停止脚本记录且仍匹配本项目的进程；保留数据库和日志
.\scripts\stop-demo.ps1
# 开发时启用 Next 热更新
.\scripts\start-demo.ps1 -Dev
# 真实模式：先在当前进程环境配置后端所需的密钥
.\scripts\start-demo.ps1 -Provider openai
```

真实模式只由后端读取密钥。前端根据 `/health` 展示服务商与数据提示；不会把密钥放进 `NEXT_PUBLIC_*`。`.env` 仍遵循后端既有行为，不自动加载。`store=false` 不是完整数据保留承诺。

可分别启动：后端使用 README 中的 Uvicorn 命令，前端运行 `pnpm dev`。前端通过同源 `/backend/*` 重写请求到后端，不添加后端 CORS 或新业务接口。默认目标为 `http://127.0.0.1:8000`；如修改 `SUPPLEMENT_BACKEND_URL`，生产模式需要重新构建前端。

## 演示顺序

1. 首页选择“直接告诉 AI 我的情况”，点击第一条 Mock 示例并整理。
2. 确认 5 项信息：年龄、目标、吃鱼频率、睡眠、运动。吃鱼频率保持模糊，证据引用原样展示。
3. 逐题明确填写范围信息；选择首要目标、饮食及作息。此流程没有固定题数或虚构进度百分比。
4. 生成方案。虚构低鱼、低植物食物、饮食单一场景得到 ¥250 模拟组合；点击“控制在 ¥200 / 月”，后端返回 ¥160 组合。
5. “用一句话更新”选择第六条 Mock 示例。新旧吃鱼频率并列展示，必须明确更新、保留或编辑后才能确认。
6. 确认后，旧方案标记失效；再次生成得到 ¥150 组合。历史记录继续保留。
7. 将预算输入 0，展示合法空组合。生活方式提示按后端原结果继续展示。
8. 输入未预设的虚构描述，展示失败页。可重试、手动填写取代失败描述，或放弃描述；刷新后依然可恢复。

页面底部“演示工具”默认折叠。四个快捷入口分别创建独立虚构会话：多候选/预算、无需新增商品、信息不足、专业确认。工具仅调用现有 API 写入仓库场景资料，没有前端硬编码结果。

专业确认页展示“当前情况超出本 Demo 自动配置支持范围”，提供已确认信息摘要供自行沟通，不模拟真实预约或已完成专业审查。信息不足页保留未知项，并调用后端 `/resume` 恢复。

## 前端边界

| 展示任务 | 权威来源 |
| --- | --- |
| 当前页面分支 | `assessment.status` 与 `next_action.action` |
| 问题、选项、澄清 | `active_question` |
| 信息提取与新旧冲突 | `pending_proposal`、`quotes`、`conflicts` |
| 处理中或回退 | `input_review` |
| 当前结果 | `current_run_id` 与 `/runs` 中的 `is_current` 同时匹配 |
| 入选、未选原因、生活提示 | `RecommendationRun` |
| 字段表单与商品展示名称 | `/api/config` |

前端只校验输入类型/范围和显式选择，不重写领域规则。更新时携带新 `request_id`、当前 `base_profile_version`；网络结果不确定时保留原始请求，重试沿用相同请求编号。幂等响应后再 GET 最新状态，避免把缓存快照覆盖到当前界面。过时的读取结果不覆盖较新的同步结果。

浏览器持久化仅保存会话 ID；描述、画像和模型原文不写入 localStorage。页面刷新后的提取重试从后端已有审计记录读取对应输入。模型调用仅在用户提交描述后发生，读取与轮询不调用模型。模拟数据仍会保存在本地后端数据库。

## 文件与维护

- `src/components/demo-app.tsx`：页面组合与用户命令。
- `src/components/confirmation.tsx`：证据确认、差异处理、显式编辑。
- `src/components/profile-editor.tsx`、`field-input.tsx`：统一字段输入。
- `src/components/results.tsx`：结果、排除原因、完整约束替换。
- `src/lib/use-demo.ts`：会话同步、请求编号、失败恢复。
- `src/lib/view.ts`：把服务端状态投影为页面，没有决策规则。
- `scripts/generate-contracts.mjs`：从后端 OpenAPI / 配置生成 TypeScript 类型与虚构场景数据。

```powershell
Set-Location 'D:\Personalized Supplement\frontend'
pnpm contracts        # 后端契约有意调整后重新生成
pnpm check:contracts  # 检查类型与演示夹具有无漂移
pnpm typecheck
pnpm test
pnpm build
```

## 本轮验收

- 前端 TypeScript、契约一致性检查、生产构建通过。
- 19 项前端测试：显式空值/false、模糊信息、冲突必选、编辑与冲突互斥、当前/过期结果、零预算、完整约束、数据提示、断线幂等重试、旧版本冲突以及处理中重试。
- 原有 129 项后端测试及 Ruff 通过；保留原有两条测试依赖弃用提示。
- 浏览器实测：自由描述完整路径、两种入口、预算与画像更新、空结果、失败后刷新/重试/手动补充/放弃、专业确认摘要、信息不足及恢复。
- 默认桌面布局、390×844 移动视口通过视觉检查；移动端首页与结果无横向溢出，实际操作预算及饮食编辑成功。浏览器无脚本错误。
- `frontend/artifacts/stage4-ui-report.json` 对照实际浏览器生成的 5 个会话与运行记录，校验 ¥250→¥160→¥150→¥0 以及纯素修改后的 ¥100 结果。这里的价格只验证演示逻辑。
- `backend/artifacts/stage4-backend-integrity.json`：34 个后端源码/配置文件哈希均未变化。

本轮使用 Mock，没有真实模型调用。真实模式提示已进行组件测试，真实 Provider 的浏览器完整路径、服务进程故障注入、更多浏览器与辅助技术检查，以及扩大真实语言质量评估留在 Stage 5。Stage 4 的通过不等于临床规则验证或生产部署完成。
