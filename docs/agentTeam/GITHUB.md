# GitHub 与版本管理规范

## 简介

- 适用仓库：`0xSnickers/snk-onchain-agent`
- 远程：`https://github.com/0xSnickers/snk-onchain-agent.git`
- 生效日期：2026-11-29（Asia/Shanghai）
- 本文是 git / GitHub / 环境管理的操作层。三方交叉审核、验收、红线、代班机制以 [`TEAM_WORKFLOW.md`](./TEAM_WORKFLOW.md) 为准，不在此重复展开。前端检查与职责见 [`DEV_GUIDE_FRONTEND_AGY.md`](./DEV_GUIDE_FRONTEND_AGY.md)，后端见 [`DEV_GUIDE_BACKEND_CODEX.md`](./DEV_GUIDE_BACKEND_CODEX.md)。
- 与 `TEAM_WORKFLOW` 红线冲突时，以红线为准。拿不准时停下来问用户，不要自行发明仓库里尚不存在的流程。

---

## 一、仓库与提交

## 1. 目的与适用范围

约束开发团队（Grok、agy、Codex，以及任何代班执行者）在本仓库中的：

- 代码提交与推送
- 产品审核与 GitHub Review
- 分支、标签与版本控制
- 本地 / 将来 CI 的环境与密钥管理

适用于对 Git 工作区、远程仓库、Pull Request、标签、忽略规则和环境文件的一切操作。不替代产品 brief、不替代三方审核，也不授予发布权。

---

## 2. 仓库、默认分支、远程

### 2.1 当前事实

以下是撰写时仓库里看得到的事实，**不是**已经在跑的发布流程。未在仓库中出现的能力，不得写成「已经启用」。

- 默认分支是 `main`；`origin/HEAD` 指向 `origin/main`。
- 长期分支约定为 `main`（已发布）、`test`（待发布验证）、`dev`（开发集成），一律小写，与现有 `main` 一致。截至 2026-11-29（Asia/Shanghai）远程起初只有 `main`，以及历史上留下的短生命周期 `cursor/*` 分支；`dev` 与 `test` 从当时的 `main` 创建后，即按本文管理。不得把尚未创建的分支写成「已经在用」。
- 历史上有过经 Pull Request 合入 `main` 的提交（提交说明中带 `#1` 至 `#4`）。本仓库**没有**在跑的完整 GitFlow，也**没有**已配置的 GitHub environments。
- 截至 2026-11-29（Asia/Shanghai）：工作区已有尚未跟踪的 `.github/workflows/ci.yml` 与 `cd.yml`（见 [`DEPLOY.md`](./DEPLOY.md)），但尚未提交入库。仓库里仍没有 GitHub environments、CODEOWNERS 或分支保护配置文件。Git 标签为空。分支保护与「CI 必过才能合并」须用户另行授权后再启用。
- `mobile/` 与 `docs/agentTeam/` 在 `main` 上当前未被 Git 跟踪。二者若首次纳入版本库，必须是有意为之，并写进当次提交的授权范围。
- 本机存在 `server/.env`、`mobile/.env`，只用于开发机，**永远不得提交**。

### 2.2 约定

- 远程只使用上述 `origin`。不添加、不推送到未经用户确认的其他远程。
- 长期分支只有 `main`、`test`、`dev` 三条。功能开发不在这三条上直接堆提交，也不把脏工作区整包推上去。
- `main` 只接受经 `test` 验证、且用户授权的已验收范围。`test` 只接受从 `dev` 晋升、且用户授权的范围。`dev` 只接受从功能短分支经 Pull Request 合入的授权范围。
- 不把「本地分支与远程一致」或「工作区很脏」当成可以整包提交或直推长期分支的理由。

---

## 3. 什么可以提交、什么绝对不能提交

### 3.1 可以提交

仅限用户当次明确授权、且已按 `TEAM_WORKFLOW` 完成应有审核 / 验收（或用户书面豁免）的范围，例如：

- 该范围内的产品代码、测试、契约与文档
- 与该范围配套的 `.gitignore`、`.env.example`（仅键名与安全占位，无真实密钥）
- 该范围需要的 Prisma 新迁移（不得改写已发布的迁移文件）

一次提交只包含上述范围，不夹带无关改动。

### 3.2 绝对不能提交

- `.env`、`.env.*`（`.env.example` 除外）、密钥、token、私钥、会话文件
- 钱包数据、账本、holder 快照、`data/` 下本地登记与 outbox（以 `.gitignore` 为准）
- `logs/`、原始 CLI 输出、含敏感信息的截图或报告附件
- 代理地址、RPC URL、配对码、钱包地址等原文；不得写进提交内容、提交说明、PR 描述或 CI 日志
- `node_modules/`、`dist/`、`.expo/`、构建产物、`*.tsbuildinfo`，以及许可受限、仅限本机同步的 TradingView 资源
- 未验收、未纳入当次授权范围的改动。典型排除项：未验收的 KOL / 社交移除（项目复盘中的 **H-3**）、以及其他尚未纳入本轮发布面的能力。不得借一次发布把它们夹带走。
- 把 `AGENT_EXECUTION_ENABLED` 或其他执行 / 广播开关写成开启状态（示例文件必须保持默认关闭）
- 用 `git add -f` 强行加入已被忽略的敏感文件

`.env.example` 可以提交键名和空值 / 占位说明，**不得**填入真实密钥、真实 RPC、真实账号或本机代理。

---

## 4. 提交权

- **Grok、Codex、agy 都不得在用户单独确认前 `commit` 或 `push`。** 创建远程分支、打开 Pull Request、打标签、发布同样需要用户确认。验收不等于发布批准（见 `TEAM_WORKFLOW` 第 2.4、第 5、第 6.8 条）。
- 用户确认必须落到当次范围：要提交哪些路径、是否允许 push、是否开 PR、是否打标签。只说「继续」或「已验收」不等于授权提交。
- 一次提交只包含已验收且用户授权的范围；按路径精确暂存，先 `git status` / `git diff` 核对，再提交。
- **不要把无关脏工作区整包提交。** 工作区常有并行切片、未验收增量和本地文件；未点名的改动一律留在工作区。
- `mobile/` 目前未被跟踪。第一次 `git add mobile/` 必须出现在用户授权范围里，并确认不会带上 `mobile/.env`、`.expo/` 或忽略规则已排除的文件。`docs/agentTeam/` 同理。
- 未经用户确认，不改正历史（rebase / amend 已推送提交、force-push）、不删除远程分支上的他人提交、不改 `origin/main`、`origin/test` 或 `origin/dev` 的历史，也不直推这三条长期分支。

### 4.1 提交说明

提交说明采用 Conventional Commits，格式为 `type(scope): 摘要`。不要再用无类型的一句话标题（例如 `Add mobile workbench...`）。

- **type**（必填，小写）：`feat` 新能力，`fix` 修复，`docs` 文档，以及按需使用的 `refactor`、`test`、`chore`、`style`、`perf`。
- **scope**（必填）：标明改动区域的短名，小写，例如 `web`、`mobile`、`server`、`contracts`、`docs`、`agentTeam`。也可更具体，如 `app`、`package`。
- **摘要**：冒号后空一格，用一句说清做了什么；中英文均可；不用句号结尾；不写密钥、地址、RPC、配对码等敏感原文。
- 需要补充原因或影响范围时，空一行再写正文；与本次范围无关的说明不要写进提交说明或 PR 描述。

示例：

```text
feat(mobile): add H5 workbench on port 8081
fix(app): remove default global settings assignment on error handling
feat(package): 更新构建脚本以支持不同环境的API基础URL配置
docs(agentTeam): document main/test/dev branch policy
```

---

## 二、分支、版本与审核闸门

## 5. 分支与版本控制

长期分支固定为 `main` / `test` / `dev`。功能开发从干净的 `dev` 拉短分支，经 Pull Request 合入 `dev`；再按用户授权，从 `dev` 晋升到 `test`，从 `test` 晋升到 `main`。这不是完整 GitFlow，也不把尚未存在的 CI、环境或分支保护写成已经在跑。

```mermaid
sequenceDiagram
    participant User as 用户
    participant Dev as 执行者
    participant Feat as 功能短分支
    participant DevBr as dev
    participant Test as test
    participant Main as main

    User->>Dev: 确认本次提交范围
    Dev->>Feat: 从干净 dev 拉 feature 或 fix 短分支
    Dev->>Feat: 只提交授权文件并做岗位检查
    Dev->>DevBr: 开 Pull Request 合入 dev
    Note over DevBr: 三方产品审核须已完成
    User->>DevBr: 批准合入 dev
    User->>Test: 授权后再从 dev 晋升到 test
    User->>Main: 授权后再从 test 晋升到 main
```

- **长期分支**（一律小写）：
  - `main`：已发布版本，默认分支。只接受从 `test` 晋升的、用户授权范围。
  - `test`：待发布验证。只接受从 `dev` 晋升的、用户授权范围。
  - `dev`：开发集成。只接受功能短分支经 Pull Request 合入的授权范围。
- **日常开发**从最新的 `dev` 拉短分支，不在本地 `main` / `test` / `dev` 上直接堆功能提交。本地未授权改动可以继续留在工作区；需要隔离且用户未授权推送时，短分支只留本机，不自动推送。
- **向 GitHub 提交**必须经用户确认。从干净的 `dev` 拉出短生命周期分支，只提交授权范围内的文件，再以 Pull Request 合入 `dev`。不要把巨大脏树直接推到 `main`、`test` 或 `dev`。
- **功能短分支命名**：新能力用 `feature/<slug>`（例如 `feature/login`），修复用 `fix/<slug>`，slug 用小写短横线；纯文档、脚本、杂项也归入 `fix/<slug>`。从干净的 `dev` 拉出，合入后按 §5.1 清理。不要使用 `feat/`、`docs/`、`chore/`、`slice/` 或历史 `cursor/` 作为新的命名习惯。
- **晋升**：`dev` → `test`、`test` → `main` 必须经用户单独确认，走 Pull Request，不直推、不跳过 `test` 直接进 `main`（用户书面要求除外）。一次晋升只包含已授权范围，不夹带其他提交。
- 若用户明确授权「只在本地 commit、不 push」，则停在本地，不创建远程分支或 PR。
- **标签 / 版本号**：当前没有发布标签，也没有在跑的版本发布流程。需要打标签时，须用户指定版本号，在已合入 `main` 的发布提交上打 annotated tag（建议 `v主版本.次版本.补丁`），再按用户授权决定是否推送标签。代理人不得自行编号或自动打标签，也不得在 `dev` 或 `test` 上打发布标签。
- 以后若增加分支保护、必要审查人数或 CI 必过，须用户授权后再启用；启用前把规则补进本文「当前事实」，不得先假定它们已经存在。

### 5.1 合并后清理（分支与 worktree）

2026-12-05 复盘：PR #5–#9 合入 `dev` 后，远程短分支、本地分支和 `../snk-onchain-agent-wt-*` worktree 全部残留，原因是开分支的执行者在开完 PR 后就结束了任务，而合并发生在之后，清理步骤没有归属人。以下规则补上这一环。

- **归属**：谁创建短分支 / worktree，谁负责清理；执行者在 report 里写明分支名与 worktree 路径。PR 合并后，下一次进入仓库的执行者（或 PM）在开始新切片前先跑一遍预览，发现残留即按本节处理。
- **GitHub 设置**（需仓库管理员，用户操作）：Settings → General → Pull Requests 勾选 **Automatically delete head branches**，让远程短分支在合并时自动删除。是否已开启以用户确认为准，未确认前不得写成「已启用」。
- **清理工具**：`npm run git:prune`（即 `bash scripts/prune-merged.sh`）。
  - 默认只预览；`-- --apply` 删除已合入 `origin/dev` 的本地短分支及其 worktree；`-- --apply --remote` 同时删除远程短分支（不可撤销，须用户确认）。
  - 「已合并」= 祖先关系，或与基线合并后内容不变（覆盖 squash / rebase merge）。
  - 永不处理 `main` / `test` / `dev` / 当前分支；worktree 有任何未提交或未跟踪文件时跳过，不使用 `--force`；刚创建、尚无提交的分支跳过。
- **worktree 约定**：路径统一为 `../snk-onchain-agent-wt-<slug>`，只为隔离并行切片而建（brief 要求时）。切片产生的 `docs/briefs/` 与 `logs/` 在删除 worktree 前先拷回主工作区（`logs/` 已被忽略，不入库）。
- **本地长期分支**：清理时顺带 `git fetch origin dev:dev test:test main:main` 快进同步，不在其上堆提交。

---

## 6. 审核与 GitHub Review

两道闸门互补，不能互相替代。

### 6.1 产品审核（合并前必须完成）

团队三方交叉审核（Codex / agy / 干净 Grok 会话，流程见 `TEAM_WORKFLOW` 第 4、第 7 节）是合并前的**产品审核**。它检查产品语义、契约、红线、验收标准和代班限额。

- **不能用 GitHub Review 替代三方审核。**
- 任何人不审自己写的代码；Grok 不验收自己代班的代码。
- 代班前端的最终验收仍归用户。没有用户验收，不得以「PR 已有评论」或「检查全绿」为由合并。

### 6.2 GitHub PR Review（发布闸门的补充）

在用户授权开 PR 之后，GitHub Review 检查的是发布完整性，至少包括：

- 提交范围是否与授权清单一致，有无夹带脏树、H-3 或其他未纳入本轮发布的改动
- 有无敏感文件（`.env`、密钥、日志、钱包数据、地址 / RPC / 配对码原文）
- 以后若有 CI：必过检查是否真实通过，失败日志是否脱敏

批准与合并：

- 合入 `dev`、`test`、`main` 的批准权归用户，或用户书面指定的审查人。功能 PR 默认目标为 `dev`；合入 `test` 与 `main` 属于晋升，须另一次授权。
- Grok / Codex / agy 不得在 GitHub 上批准自己写出或代班写出的 PR，也不得自行点击合并。
- 审查意见与结论仍须回写到对应 dated 目录；GitHub 评论不能代替 `review-summary` / `pm-report`。

---

## 三、环境、检查与升级

## 7. 环境管理

### 7.1 本地环境

- 本地 `.env` 只存在于开发机。入库只提交 `server/.env.example`、`mobile/.env.example`（以及日后经授权新增的 example）。
- 示例文件只放键名与无害默认值；真实密钥、token、RPC、代理、配对码不得写入 example，也不得从本机 `.env` 复制进仓库。
- `AGENT_EXECUTION_ENABLED` 默认保持关闭。打开实盘或运行 `server/scripts/market-live-swap-execution.mjs`，必须用户单独授权；不得把开启状态提交进仓库，不得把该授权写进默认检查。
- 本机服务端口：后端 API `127.0.0.1:9010`，Expo / 移动 H5 `127.0.0.1:8081`。改后端端口必须同步移动端 `EXPO_PUBLIC_API_BASE_URL`，且只改本地配置，不把本机私有值提交上去。
- PostgreSQL 由根目录 `docker-compose.yml` 提供本机 loopback 开发库（当前映射 `127.0.0.1:55432`，数据在 Docker volume 中）。compose 里的本地开发口令只用于这台开发机的 loopback 容器，远程部署或 CI 必须使用独立凭证，不得沿用、不得改成真实生产口令后再提交。
- 不把钱包桥接暴露公网；不在文档或日志中打印 `.env` 值。

### 7.2 CI（工作区清单）

工作区已有尚未跟踪的 `.github/workflows/ci.yml` 与 `cd.yml`，以及 `deploy/` 清单；详情与当前范围见 [`DEPLOY.md`](./DEPLOY.md)。这些文件尚未提交，也不等于已经在远程仓库启用。一旦启用，必须同时遵守：

- CI 不得使用生产 / 主网密钥，不得读取开发机 `.env`。
- CI 中 `AGENT_EXECUTION_ENABLED` 保持关闭；不得在 CI 里运行 `server/scripts/market-live-swap-execution.mjs` 或任何真实写链脚本。
- 失败日志同样要脱敏：无 `.env` 值、无钱包地址原文、无配对码、无 RPC / 代理 URL。
- 密钥只放在 GitHub Secrets 或同等受控位置，不入库。

---

## 8. 提交前检查

在用户授权的提交或 PR 之前，对应岗位必须**真实跑过**检查，并把命令与结果写进该切片 report；不得把「没跑」写成「通过」。

- 后端：`npm --prefix server run typecheck`、`lint`、完整 `test`、`build`；涉及运行时 / 数据库行为时，在服务启动后跑 `npm run smoke`。
- 前端（`mobile/`）：`npm --prefix mobile run lint`、`typecheck`、`test -- --watchAll=false`，以及该端规范要求的构建检查（或 `npm --prefix mobile run check`）。
- 范围同时覆盖多端时，跑根目录 `npm run check`，以当时仓库里的 `scripts/check-all.sh` 为准。根目录检查若因范围外原因失败，须写明，不得隐瞒，也不得为「全绿」去改范围外代码。
- **不要把预览或 health 的 HTTP 200 当成检查通过**，更不能当成验收或已部署的证据。

---

## 9. 冲突与升级

- 与 `TEAM_WORKFLOW` 红线冲突时，以红线为准：不打开实盘执行开关、不提交密钥与敏感原文、未经用户确认不 commit / push / 发布。
- 与两端开发规范冲突时，检查命令与岗位职责以岗位规范为准；提交与环境操作以本文为准。
- 以下情况必须停下来问用户，不得自行推进：授权范围含糊；脏树中无法判断哪些文件属于本次发布；首次纳入 `mobile/` 或 `docs/agentTeam/`；计划直推 `main` / `test` / `dev`、force-push、改历史；计划跳过 `test` 晋升到 `main`；计划新增 CI / 分支保护 / CODEOWNERS；发现疑似敏感文件已被跟踪。
- 时间一律使用 Asia/Shanghai。

## 总结

本文是 git / GitHub / 环境管理的操作层，不替代三方产品审核，也不授予发布权。代理人不得在用户单独确认前 commit 或 push；「继续」或「已验收」都不等于授权提交。长期分支为 `main` / `test` / `dev`；功能短分支从 `dev` 拉出并 PR 合入 `dev`，再按用户授权经 `test` 晋升到 `main`。提交说明采用 `type(scope): 摘要`。不把脏树直推这三条长期分支；合入它们的批准权归用户。本地 `.env` 永远不入库，执行开关默认关闭。远程测试（预生产）与未来生产、以及 CI/CD 清单见 `DEPLOY.md`（`.github/workflows/ci.yml` / `cd.yml` 与 `deploy/`）。与 `TEAM_WORKFLOW` 红线冲突时，以红线为准。
