# Git 基线与日常使用

## Demo 2.0 当前开发线（2026-11-16）

同一个仓库、同一个正式目录 `D:\Personalized Supplement`，不另建项目。用户已授权提交和推送，未授权合并 main 或线上部署。

| 保存点 | 引用 | 用途 |
|---|---|---|
| 1.0 原界面与标准问卷 | 已推送标签 `demo1-baseline-20261116` → `50322e2` | 固定基线，不移动标签 |
| 2.0 独立文字流程 | 已推送提交 `c2db921` | 保留 UI 整合前的完整可追溯实现 |
| 2.0 接回原 AI 界面 | `codex/demo2-text-intake` 后续独立提交 | 当前待用户验收版本 |

本轮读取远端时 main 为 `a1f8809`，本轮不更新该引用。后续讨论、修复和验收继续在 2.0 分支；验收完成后另行决定合并与部署。

另一台电脑已有此仓库时，先保证没有未保存的修改，再获取这一分支：

```powershell
git fetch origin --tags
git switch codex/demo2-text-intake
git pull --ff-only origin codex/demo2-text-intake
```

保留现有工作区并单独查看 1.0，可在目标目录不存在时使用：

```powershell
git worktree add --detach 'D:\Personalized Supplement Demo1' demo1-baseline-20261116
```

不要用强制推送或覆盖 main 来更新 Demo。Git 只备份代码、模拟配置、测试与文档；本地评估数据库和密钥不随 `git pull` 同步。演示数据需要单独备份，切换代码不等同于回退数据库。

## 历史阶段记录

当前分支 `codex/standard-questionnaire-report`，基于 `3bc3ec6`（Lemonbox 研究），未合并 main。标准问卷、统一报告和测试使用独立提交，见 [本轮说明](STANDARD_QUESTIONNAIRE_REPORT.md)。运行数据、研究截图、导出和密钥不提交。以下保留历史阶段记录，文中的「当前」指当时的阶段。

历史引导优先分支 `codex/guided-onboarding`，基于 `a6c77d3`；说明与验证见 [引导优先](GUIDED_ONBOARDING.md)。

上一轮增量分支为 `codex/advisor-chatbox`，基于 `advisor-conversation-20261103`。固定聊天输入框与低成本模型的改动独立提交，仍未合并 main；见 [本轮记录](ADVISOR_CHATBOX_AND_MODEL.md)。下面各分支与标签作为历史里程碑保留。

## Advisor 自由描述闭环（2026-11-03）

当前分支 `codex/advisor-conversation`，基于 `advisor-stage-a-20261103`，应用版本沿用 0.6.0。改造范围与测试见 [交付说明](ADVISOR_CONVERSATION.md)。使用独立提交和 `advisor-conversation-20261103` 里程碑，不合并 main；Stage A 和 M3 标签保留。数据库包含新增可选字段，回退旧代码时使用备份或独立库，不能把 Git 回退等同于数据回退。

## M3 验收版本（2026-10-30）

当前开发分支 `codex/m3-daily-plans`，应用版本 `0.6.0`，交付标签 `m3-demo-0.6.0`。基于 `foundation-m2-20261030` 增加模拟固定 SKU、允许数量、每日方案与导出；未合并 main。见 M3_VALIDATION.md。公司参考 PDF、运行数据库、导出和密钥不进入源码仓库。

## Foundation 验收版本（2026-10-30）

M1/M2 在 `codex/v1-foundation` 分支完成并推送，验收标签为 `foundation-m2-20261030`。`main` 和 `v0.5.1` 保持原演示基线，等待用户检查后再决定合并。当前代码与旧 V0 ZIP 已有数据基础差异；详见 [M2 验收记录](M2_VALIDATION.md)。真实商品、营养规则和问答顺序没有随数据库升级改变。

## 当前基线

- 本地目录：`D:\Personalized Supplement`。
- 私有仓库：<https://github.com/francischen0724/personalized-supplement>。
- 主分支：`main`；远程名称：`origin`。
- 首次源码提交：`173b451`，包含 99 个源码及文档文件。
- 演示版本标签：`v0.5.1`，包含上述应用代码以及版本管理文档更新。
- 原 `codex/v0-foundation` 本地分支保留在首次提交处，供追溯，不作为默认工作分支。

Git 作者姓名使用用户 GitHub 账号显示名，邮箱使用用户明确提供的邮箱，均只配置在本仓库。早期 Stage 5 与 0.5.1 发布 ZIP、逐文件哈希及 QA 报告仍留在本地；后续文档增加使 Git 树与早期 ZIP 不完全相同，不重写旧清单。

## 三个概念

- **提交（commit）**：一次有说明的代码或文档快照，可以查看两次提交之间的差异。
- **分支（branch）**：一条开发线。后续新功能可在新分支修改，检查后再合入 `main`。
- **标签（tag）**：固定指向某个版本。`v0.5.1` 用于找回当前演示基线，后续修改使用新标签，不移动已有标签。

私有 GitHub 仓库用于源码备份和协作，不是在线 Demo 地址。当前应用仍在本地运行；同事需要被邀请才能查看私有代码，查看演示则可通过会议共享屏幕。创建本仓库没有添加协作者或公开网站。

## 日常怎么使用

每次准备改动前，说明要做的功能，由开发者或 Codex 在新分支完成并检查。一个有意义的修改完成后提交，推送到对应远程分支；验收后再合入 `main`。无需为每次修改创建新仓库。

查看状态和版本：

```powershell
Set-Location 'D:\Personalized Supplement'
git status
git log --oneline --decorate -5
git show --stat v0.5.1
```

当本地 `main` 已有新提交，且已检查需要上传的内容，可推送：

```powershell
git push origin main
```

不要使用强制推送覆盖历史。若需要回到演示版，先保存未提交工作，再由开发者建立单独分支或工作目录查看标签；不直接删除现有修改。

## Git 保存什么

提交应用源码、测试、模拟配置、依赖锁文件、启动脚本和项目文档。`.env.example` 只包含空密钥和配置示例，可以提交。

不提交本地 `.env`、SQLite 数据库、`artifacts/` 内的原文/审计/日志/模型评估报告、依赖目录、构建产物和缓存。仓库的 `.gitignore` 已覆盖当前这些生成位置。后续新增资料仍需检查其内容和位置，不能仅因仓库私有就加入密钥或用户记录。

本次没有修改应用逻辑或调用真实模型。应用代码与已完成 157 项后端测试、20 项前端测试及完整离线交付检查的 0.5.1 快照一致；本次验证 Git 文件范围、提交、标签、远程私有属性及同步状态，不将其描述为重跑业务测试。

## 需要留意的交付边界

Git 中没有运行数据库和本地报告；如果要在另一台电脑继续同一测试会话，需另行设计并执行相应数据备份/恢复。只需要从头演示时，按 README 安装、构建和启动即可创建新的本地记录。
