# V0 本地演示指南

## 双击启动当前本地版本（2026-11-06）

打开 `D:\Personalized Supplement`，双击 `start-abl.cmd`。它会找到本机现有 Node，使用已配置的环境变量密钥启动真实 AI 模式，等待前后端就绪后自动打开浏览器。启动窗口关闭后服务继续运行；双击 `stop-abl.cmd` 才会停止服务，已有会话保留。服务已运行时直接访问 `http://127.0.0.1:3000`，无需重复启动。

当前默认使用 `backend/artifacts/demo.sqlite`，不需要 Docker。仅显式配置 PostgreSQL 时需要对应数据库服务；启动器不会导入、清空或迁移数据库。日常启动使用已有生产构建，不自动安装依赖或重新构建。启动失败会保留窗口显示原因；密钥不写入脚本。原命令行启动方式仍保留。

当前分支 `codex/guided-onboarding`，基于 `a6c77d3`，未合并 main。首页选择「开始引导评估」，跟随问题点选；输入框用于补充说明。说明与验证见 [引导优先](GUIDED_ONBOARDING.md)。以下保留历史阶段记录。

当前 Chatbox 交互、GPT-6 Luna 启动及成本说明见 [最新演示说明](ADVISOR_CHATBOX_AND_MODEL.md)；以下内容包含历次演示步骤。

最新为 M3 0.6.0 上的 Advisor 自由描述闭环，见 [当前启动与体验说明](ADVISOR_CONVERSATION.md)。支持真实输入、多字段确认、自动生成及一句话修改。以下保留原 0.5.1 的安装与分支演示说明，部分按钮位置已改变；该轮代码位于 `codex/advisor-chatbox`。

这版演示验证的是：用户描述 → 待确认信息 → 必要追问 → 可解释的模拟组合 → 预算与画像变化。所有商品、价格和规则均为演示数据。

## 安装、启动、停止

工作目录固定为 `D:\Personalized Supplement`。本轮实际验证环境：Windows、Python 3.13.12、Node.js 24、pnpm 11.19.0、uv。依赖使用仓库中的 `uv.lock` 和 `pnpm-lock.yaml`。

```powershell
Set-Location 'D:\Personalized Supplement\backend'
uv sync --locked --cache-dir 'D:\Personalized Supplement\.uv-cache'
Set-Location '..\frontend'
pnpm install --frozen-lockfile
pnpm build
Set-Location '..'
.\scripts\start-demo.ps1
```

打开 [知养 Demo](http://127.0.0.1:3000)。默认 Mock，不需要密钥。首次启动后等待页面连接完成；后端健康检查是 [localhost:8000/health](http://127.0.0.1:8000/health)。端口 3000、8000 应空闲。

```powershell
.\scripts\stop-demo.ps1
```

停止保留会话和证据，不删除数据库。默认数据库为 `backend/artifacts/demo.sqlite`，日志和 PID 位于 `frontend/artifacts/`。如需独立演示记录，在启动前指定新文件：

```powershell
$env:SUPPLEMENT_DB_PATH = 'D:\Personalized Supplement\backend\artifacts\my-demo.sqlite'
.\scripts\start-demo.ps1
```

切换数据库后，浏览器旧会话可能显示“上次评估已不可用”；从首页重新开始即可。返回原数据库仍能读取原会话。不要通过删除数据库清理演示。

## 五分钟 Mock 演示

1. 首页选择“直接告诉 AI 我的情况”，点击预设示例 MOCK_01，再点“整理我的信息”。Mock 只支持页面展示的六条固定文本，不能任意改写后期待正常提取。
2. 确认页查看年龄、睡眠、运动和目标的原文依据；“不怎么吃鱼”保持模糊。点击“确认并继续”。按后端问题补充首要目标和适用范围；明确选择“没有”才表示否认，不能用“不确定”代替。
3. 为快速展示结果，可展开页脚“演示工具”，选择“多候选与预算调整”。这会创建**新的虚构预填会话**，不是前面自然语言会话的继续。点击生成，组合为 ¥250。
4. 点击“控制在 ¥200 / 月”，组合变为 ¥160；选择“用一句话更新”，使用 MOCK_06 的原文“其实我现在每周吃三次三文鱼。”。冲突页选择“更新为新的情况”，确认后旧方案失效，重新生成得到 ¥150。
5. 展开“其他候选为什么未选”。再通过演示工具分别展示“无需新增补充剂”和“专业确认”；后者可以查看沟通摘要，但不会联系医生。

如需完全不使用预填入口，选择快速测评并逐题回答，或按下面真实模式的完整文本开始。Demo 没有固定题数，问题由后端状态决定。

## 真实 Provider 演示

仅在自己已配置 `OPENAI_API_KEY` 的 PowerShell 环境中使用。也兼容 `LLM_API_KEY`；当前不自动读取 `.env`。不要将密钥写入命令记录、代码或报告。启动操作本身不调用模型，提交描述会产生 API 用量。

```powershell
Set-Location 'D:\Personalized Supplement'
.\scripts\stop-demo.ps1
$env:LLM_MODEL = 'gpt-6-luna'
$env:SUPPLEMENT_DB_PATH = 'D:\Personalized Supplement\backend\artifacts\my-real-demo.sqlite'
.\scripts\start-demo.ps1 -Provider openai
```

首页选择自由描述，使用以下**虚构案例**。页面应显示外部 AI 服务数据提示：

> 我26岁，荤素都吃，最近每天睡6小时，睡醒仍感疲惫，一周运动4次，睡前不喝咖啡。平时不怎么吃鱼，蔬菜很少吃，食物种类比较单一。想了解基础营养和睡眠精力，先关注基础营养。我没有用药、没有已知疾病、没有过敏、没有已诊断营养缺乏，也没有在用补剂。孕期和哺乳期对我不适用。

本轮实际提取出 17 项候选。确认后，吃鱼频率选择“每周不到一次”；如蔬菜频率需要澄清，选择“很少”。模型输出可能变化，始终检查证据和候选，不要跳过缺失问题。性别不是当前画像字段，不要求模型额外提取。

生成 ¥250 → 调整预算 ¥200 得到 ¥160 → “用一句话更新”输入“其实我现在每周吃三次鱼。” → 显式处理冲突 → 旧方案失效 → 重新生成 ¥150。整个过程无需 Swagger、手动 API 或数据库补状态。

结束真实演示后，停止服务，再使用 `start-demo.ps1` 恢复默认 Mock。切换 Provider 不等于自动切换数据库；如希望隔离记录，明确指定路径。

## 失败时如何继续

| 页面状态 | 可执行操作 |
| --- | --- |
| 暂时无法自动整理 | 继续结构化测评、重新尝试或放弃描述 |
| 操作可能已到达服务端 | 点“重试并确认操作”；复用原请求编号，避免重复更新 |
| 提取过程中刷新 | 等待自动同步，或显式放弃此次整理 |
| 后端中断 | 重启服务，再点“重新连接”；已中断的提取可显式放弃 |
| 信息不足 | 继续测评，未知字段仍保持未知 |
| 超出 Demo 范围 | 查看沟通摘要；此状态不等于医学禁忌 |

同一浏览器标签页内保留原始命令，支持幂等重试。整页刷新后不保留该命令正文，改为读取服务端状态；中断提取可通过“放弃这次整理”恢复。不要反复新建提交来猜测是否已经成功。

## 验证与记录

```powershell
Set-Location 'D:\Personalized Supplement'
.\scripts\validate.ps1
```

该命令检查后端、回放、Mock、真实本地 HTTP、故障注入、前端测试/契约/类型/生产构建，**不调用真实模型**。当前日志在 `backend/artifacts/stage6/checks/`，旧 Stage 5 记录保留。故障测试使用专门的 `qa.fault_server` 和隔离数据库；不要与手工运行的同一故障服务并行执行。`-SkipFaults` 可跳过已单独执行的进程故障组。

四条 Mock 浏览器冒烟测试脚本在 `frontend/e2e/cua-smoke.js`。在 Codex 已授权的 CUA 浏览器会话中载入函数，调用 `await runMockSmoke(tab)`；它通过可见页面操作执行，不是 `pnpm test` 内的无头浏览器 CI。

显式运行真实语义评估：

```powershell
Set-Location 'D:\Personalized Supplement\backend'
.\.venv\Scripts\python.exe -m qa.evaluate_language --provider openai --report artifacts/stage5/my-real-evaluation.json
```

报告文件必须是新名称；不覆盖已有结果。严格比较有差异时退出码为 1，报告仍保存。这不代表工程服务故障，也不能忽略差异后宣称准确率全绿。

页脚“查看本次演示记录”可查看会话编号、画像版本和调用数量。开发核对可只读访问 `/api/sessions/{id}/audit` 和 `/api/sessions/{id}/runs`；运行记录含画像快照、约束、规则、证据、配置内容与指纹、源代码指纹、模型及提示词版本。详见 [Stage 5 验收](STAGE5_VALIDATION.md) 和 [已知限制](LIMITATIONS.md)。

## 2026-11-06 启停恢复修复

停止脚本按本项目实际进程路径识别服务及其 Python/Node 子进程，不再依赖可能过期的 PID 记录。重复启动已就绪的服务会直接复用；只剩部分服务时先清理本项目残留进程再启动。不会按端口强制终止其他应用，保留数据库、会话和日志。
