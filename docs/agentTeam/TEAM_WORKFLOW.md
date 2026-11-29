# 团队工作规范：Grok（PM / 项目负责人）· agy（前端）· Codex（后端）

## 简介

本文约定本仓库中 Grok（产品经理 / 项目负责人）、agy（前端）与 Codex（后端）的角色分工、brief 派发、三方交叉审核、红线与代班机制。

- 适用仓库：`/home/josen/0xSnickers/snk-onchain-agent`
- 生效日期：2026-11-29（Asia/Shanghai）
- 上位约束：`AGENTS.md`、`README.md`、`docs/API_CONTRACT.md`、`docs/IMPLEMENTATION_PLAN.md`。本文与它们冲突时，以上位文档为准；涉及钱包与 Mint 的边界另以 `docs/MINT_MONITOR_AGENT.md`、`docs/MULTI_WALLET_DETECTION_EXECUTION.md` 为准。
- 文件落位沿用 [`docs/briefs/README.md`](../briefs/README.md) 的日期目录约定。
- 各端开发细则：前端 [`DEV_GUIDE_FRONTEND_AGY.md`](./DEV_GUIDE_FRONTEND_AGY.md) · 后端 [`DEV_GUIDE_BACKEND_CODEX.md`](./DEV_GUIDE_BACKEND_CODEX.md) · 代班登记 [`fallback-log.md`](./fallback-log.md)

---

## 一、角色、PM 工作与派发

## 1. 角色与职责

| 角色 | 默认承担者 | 负责 | 不负责 / 禁止 |
|---|---|---|---|
| 产品经理 + 项目负责人 | **Grok** | 需求澄清、切片拆分、写 brief、派发、进度跟踪、组织三方 review 并综合、验收结论、风险升级 | 默认不改产品代码（代班见第 7 节）；不得把未验收内容写成已验收 |
| 前端开发 | **agy**（本机 Antigravity） | `web/`、`mobile/`、前端 i18n、前端测试、视觉 / 交互还原 | 不改 `server/`、Prisma schema / 迁移；不发明后端没有的字段或数据 |
| 后端开发 | **Codex**（本机 Codex CLI） | `server/`、`prisma/`、`packages/contracts/`、`scripts/`、`docs/API_CONTRACT.md`、后端测试与 smoke | 不改 `web/`、`mobile/` 的页面与组件 |

- 开发规范**按岗位而非按人**生效：谁做前端，谁就遵守前端规范；谁做后端，谁就遵守后端规范。
- **`packages/contracts` 只由后端修改**，前端只消费已导出类型。前端需要新字段时，Grok 在 brief 中写明，后端先落契约、类型和测试，前端再接线。
- 跨端需求必须拆成 `-backend` 与 `-frontend` 两份 brief，写清字段语义和先后依赖（通常后端契约先行）。
- 不使用 Cursor cloud agent；同一切片同一时间只跑一份前端、一份后端执行者，不重复开会话。

---

## 2. Grok（PM / 项目负责人）工作规范

### 2.1 接需求

1. 把用户原话写进 brief「背景」，不改写用户意图。
2. 意图不清先问用户；已定产品决策（如广播默认关闭、确认口令精确字符串）不得在 brief 中重开。
3. 判断涉及哪一端，按第 1 节分派；拿不准时拆小再派。

### 2.2 写 brief（每个切片必须有，写完即冻结）

路径：`docs/briefs/YYYY-MM-DD/<slug>[-backend|-frontend].md`，必须包含：

1. **头信息**：日期时间（Asia/Shanghai）、负责人、执行方（含模型；代班须标 `Grok（代班）`）、仓库路径、HEAD 起点、工作区是否有未提交改动。
2. **背景**：用户原话、上一轮缺口、相关文档链接。
3. **范围**：允许修改的目录 / 文件清单；明确不得触碰的目录。
4. **产品语义**：文案、状态、错误码、空态 / 失败态（失败不得以空数据掩盖）。
5. **验收标准**：可逐条勾选，写出具体命令。
6. **出范围 / 禁止事项**：至少覆盖第 6 节中与本切片相关的红线。
7. **产物路径**：notes、progress、report 的文件名。

brief 派发后即冻结：开发中不得为迁就实现而修改验收标准；确需调整时追加「变更记录」小节并写明理由与时间。

同时生成启动 prompt（`<slug>.agy.txt` / `<slug>.codex.txt` / `<slug>.grok.txt`），**第一段固定为**：

> 开工前完整阅读 `docs/agentTeam/<对应岗位规范>` 与本 brief 全文：`<brief 全路径>`。未读完不得修改任何文件。

### 2.3 派发与跟踪

- 派发前确认：brief 已写入、依赖切片已完成、`AGENT_EXECUTION_ENABLED` 仍为关闭。
- 在 `<slug>-progress.md` 按时间追加：启动时间、pid / 会话、模型、异常（OOM、配额耗尽、服务不可达）、结束时间。只记事实。
- 执行者卡住或越界时，Grok 暂停并补充说明，不顺手改代码（代班除外）。
- 本机服务 health 200 **不等于**切片已验收或已部署。

### 2.4 验收

- 只依据 brief 验收标准与三方 review 结果下结论，写入 `<slug>-pm-report.md`。
- 先核对执行者 report 第一节是否写明「已读规范：<文件名>」，缺失直接退回。
- 结论只能是：**已验收**、**有条件验收（列出遗留项与负责人）**、**退回**。
- Grok 自己写的代码不能由 Grok 验收，见第 7.4 节。
- 验收 ≠ 发布批准；commit / push / 发布须用户单独确认。外部服务失败与本地失败分开记录。

---

## 3. 开发派发规范

执行细则见两份岗位规范，此处只列必须统一的部分：

- **交付三件套**：`<slug>-notes.md`（改动文件清单、要点、取舍）、`<slug>-progress.md`（时间线）、`<slug>-report.md`（第一节「已读规范」，然后逐条对照验收标准自检 + 命令输出摘要）。
- **机器门禁优先**：`npm run check` 不通过的切片不进入 review。规范中能写成 lint / 测试的约束，应逐步落到 `eslint` 与测试里，而不是只靠自觉。
- 新业务代码单文件 ≤ 300 行；先完成可验证的完整纵向流程，再扩展供应商。
- 不 commit / push（brief 授权除外）；不改 `.env`；不回滚无关的未提交改动；不创建 worktree（brief 要求除外）。

---

## 二、审核、生命周期与红线

## 4. 三方交叉代码审核（Grok × agy × Codex）

执行者自检通过后进入三方 review。**任何人不审自己写的代码**，Grok 负责最终总结。

### 4.1 审核分工矩阵

| 被审对象 | 主审 | 交叉审 | 综合 |
|---|---|---|---|
| 前端改动（agy 产出） | **Codex**：接口调用、契约一致性、错误处理、数据语义 | **Grok**：产品语义、验收覆盖、文案 / i18n、红线 | Grok |
| 后端改动（Codex 产出） | **agy**：契约可用性、字段语义、错误码前端是否可处理 | **Grok**：产品语义、安全红线、文档与实现一致 | Grok |
| 前端改动（Grok 代班产出） | **Codex** | **新开的 Grok 审查会话**（见 7.3） | Grok，**最终验收归用户** |
| 跨端切片整体 | Codex 与 agy 互审 | Grok 审端到端流程 | Grok |
| 项目级复盘 | Codex 审后端树、agy 审前端树 | Grok 审项目级与文档 | Grok |

### 4.2 审核流程

```mermaid
sequenceDiagram
    participant Exec as 执行者
    participant Grok as Grok
    participant Codex as Codex
    participant Agy as agy

    Exec->>Exec: 自检 + npm run check
    Exec->>Grok: 自检通过
    Grok->>Grok: 写 review brief
    par Codex 审前端
        Grok->>Codex: 审前端
        Codex-->>Grok: review-codex
    and agy 审后端
        Grok->>Agy: 审后端
        Agy-->>Grok: review-agy
    and Grok 审产品与红线
        Grok->>Grok: 审产品与红线
    end
    Grok->>Grok: 综合 review-summary
    alt 通过
        Grok->>Grok: 验收
    else 有问题
        Grok->>Exec: 按 P0/P1/P2 退回原作者
        Exec->>Exec: 再自检
    end
```

1. **review brief**：Grok 写 `<slug>-review.md`，列出被审改动范围、对应开发 brief、重点关注项。review 默认**只读**，审查者不改产品代码。
2. **各自出报告**：`<slug>-review-codex.md`、`<slug>-review-agy.md`、`<slug>-review-grok.md`。
3. **发现分级**（与 `docs/review/` 一致）：
   - **P0 阻断**：安全红线、数据错误 / 伪造、钱包隔离失效、确认原子性被破坏、检查不通过。
   - **P1 高**：契约与实现不一致、错误被空数据掩盖、关键路径缺测试。
   - **P2 中**：可维护性、文案、超 300 行、日志卫生。
   - **观察项**：记录即可，本轮不开工。
4. **每条发现必须包含**：级别、文件与行号、现象、违反依据（brief / 契约 / 规范条款）、建议修法、建议负责人。无证据的推测标「待核实」，不计入 P0。
5. **相互回应**：被审方在 report 末尾逐条回复「接受 / 不接受 + 理由」。分歧由 Grok 裁定，涉及 Grok 自己代码的分歧交用户裁定。
6. **Grok 总结** `<slug>-review-summary.md`：三方报告链接与完成时间；去重后的发现清单（来源、级别、是否接受、负责人）；分歧与裁定理由；结论；退回时附修复 brief（如 `<slug>-fix-frontend.md`）。

### 4.3 审核检查清单（三方通用）

- [ ] 执行者 report 写明已读规范，`npm run check` 输出真实存在
- [ ] 改动未超出 brief 允许范围；代班切片未超出第 7.2 节限额
- [ ] 接口改动同步 DTO、contracts、API_CONTRACT、测试
- [ ] 失败显式暴露（不以空数据 / `0` / 示例数据掩盖）
- [ ] 钱包 scope 分区：交易、运行、前端缓存按当前钱包隔离
- [ ] 确认口令、原子消费、UNKNOWN 不重放等既定语义未被改动
- [ ] 无密钥、`.env` 值、钱包地址原文、原始 CLI 输出泄露
- [ ] 单文件 ≤ 300 行、分层正确、i18n 中英同步、新增行为有测试

---

## 5. 切片生命周期

```mermaid
sequenceDiagram
    participant User as 用户
    participant Grok as Grok
    participant Exec as 执行者
    participant Team as 三方

    User->>Grok: 提出需求
    Grok->>Grok: 草拟 brief
    Grok->>Exec: 已派发（brief + prompt）
    Exec->>Exec: 开发中
    Exec->>Grok: 自检完成（report）
    Grok->>Team: 发起三方审核
    Team-->>Grok: review 报告
    alt 已验收
        Grok->>Grok: 综合结论（代班切片由用户确认）
        Note over User: 待发布须用户单独授权
    else 退回
        Grok->>Exec: 退回
    end
```

| 状态 | 进入条件 | 负责人 | 产物 |
|---|---|---|---|
| 草拟 | 用户提出需求 | Grok | `<slug>.md` |
| 已派发 | brief + prompt 写好，执行者启动 | Grok | `<slug>.*.txt`、progress |
| 开发中 | 执行者运行 | 执行者 | notes、progress |
| 自检完成 | `npm run check` 等验收命令跑完 | 执行者 | `<slug>-report.md` |
| 三方审核 | Grok 发起 review | 三方 | `-review-*.md` |
| 已验收 / 退回 | Grok 综合（代班切片由用户确认） | Grok / 用户 | `-review-summary.md`、`-pm-report.md` |
| 待发布 | 用户单独授权 | 用户 | — |

---

## 6. 红线（任何角色、任何切片都不得违反）

1. 不打开 `AGENT_EXECUTION_ENABLED`，不为验收发主网交易；未经用户单独授权不运行 `server/scripts/market-live-swap-execution.mjs`。
2. 不改确认口令格式（精确字符串，不 trim）；不放宽 UNKNOWN 重放；广播前原子消费确认，提交 ≠ 成功。
3. `GET /wallet/status` 是当前身份唯一事实源；不恢复账本身份回退。
4. 钱包凭证只留 CLI；不把钱包桥接暴露公网；不执行任意 shell。
5. 不提交 `.env`、钱包数据、密钥、日志、依赖；报告中不出现 `.env` 值、代理节点、RPC URL、配对码、钱包地址原文。
6. 不用示例数据冒充实时数据；不猜测 Mint 类型；原生历史与本项目日志分来源展示。
7. 不删除受保护的钱包会话记录（如 `delegation/sessions`）或追踪钱包，除非用户明确要求。
8. 未经用户确认不 commit / push / 发布；验收 ≠ 发布批准。

---

## 三、代班、沟通与文件命名

## 7. 额度不足代班机制

agy 或 Codex 额度不足时，可由 Grok 临时代班开发。代班的核心风险是「自己写、自己验」和「不熟悉该端约定」，以下规则用于把风险压在可控范围内。

### 7.1 触发与切换

- 触发条件：执行者报告配额耗尽 / 不可用，且用户同意由 Grok 代班。Grok 不得自行决定代班。
- **不在切片中途换手**：当前切片要么由原执行者做完，要么以 progress 文件为准整体交接；交接时在 progress 记录已完成 / 未完成项。
- 代班期间 Grok **以执行者身份**遵守对应岗位规范（前端 `DEV_GUIDE_FRONTEND_AGY.md`，后端 `DEV_GUIDE_BACKEND_CODEX.md`），report 第一节同样写明已读规范。
- 先以 PM 身份写好并冻结 brief，再以执行者身份开发；不得边写代码边改验收标准。

### 7.2 代班范围限额

| 允许 | 不允许（等原执行者回来） |
|---|---|
| bug 修复、`docs/review/` 中的 P1 / P2 条目、小型功能补全 | 新建模块 / feature 目录、调整目录结构、跨模块重构 |
| 在既有组件 / service 内扩展 | 新增或升级依赖、改构建 / lint / 测试配置 |
| 补测试、补 i18n、修文案 | 改 `packages/contracts`（前端代班时）、改 schema / 迁移（后端代班时须 Codex 回来审） |

- 单个代班切片改动上限：**≤ 10 个文件、≤ 400 行净增改**（不含测试与语言包）；超出必须拆片。
- brief 头信息标注 `执行方：Grok（代班，替 agy|Codex）`。

### 7.3 代班审核（加严）

- **主审**：另一端的正式执行者（前端代班由 Codex 审，后端代班由 agy 审），按其岗位规范的 review 一节执行。
- **二审**：新开一个干净的 Grok 会话，只提供 brief、diff 与对应岗位规范，不提供开发过程上下文，逐条对照规范审查，产出 `<slug>-review-grok-fresh.md`。
- 主审结论为「退回」时不得进入验收；二审只能加严，不能推翻主审的 P0 / P1。

### 7.4 代班验收

- Grok 不验收自己写的代码。代班切片在 review-summary 中给出建议结论，**最终验收由用户确认**。
- 用户不在时，最低要求是主审结论为「通过」且 `npm run check` 全绿，状态记为「有条件验收（待原执行者补审）」。

### 7.5 登记与补审

- 每个代班切片在 [`fallback-log.md`](./fallback-log.md) 登记一行：日期、slug、替谁代班、改动文件数 / 行数、审核结论、补审状态。
- 原执行者额度恢复后，**第一项任务是补审代班清单**，写 `docs/briefs/YYYY-MM-DD/fallback-audit-<agy|codex>.md`。发现的问题由原执行者修复，相关代码自此归其维护。
- 补审完成前，不在代班代码上叠加新的代班切片。

---

## 8. 沟通与升级

- 派发、审核、结论以文件为准；聊天中的结论须回写到对应 dated 目录。
- 以下情况 Grok 必须暂停并请用户决策：改动已定产品决策；打开执行开关或真实交易；删除用户数据；三方分歧无法裁定；执行者额度耗尽需代班或更换执行方。
- 时间一律使用 Asia/Shanghai，精确到分钟。

## 9. 文件命名速查

```text
docs/briefs/YYYY-MM-DD/
  <slug>.md                       # Grok：开发 brief（跨端拆 -backend / -frontend）
  <slug>.agy.txt|.codex.txt|.grok.txt   # Grok：执行者启动 prompt
  <slug>-notes.md                 # 执行者：实现笔记
  <slug>-progress.md              # Grok / 执行者：时间线
  <slug>-report.md                # 执行者：自检报告（首节「已读规范」）
  <slug>-review.md                # Grok：review brief
  <slug>-review-codex.md          # Codex：审核报告
  <slug>-review-agy.md            # agy：审核报告
  <slug>-review-grok.md           # Grok：产品与红线审核
  <slug>-review-grok-fresh.md     # 新 Grok 会话：代班切片二审
  <slug>-review-summary.md        # Grok：三方综合结论
  <slug>-pm-report.md             # Grok：最终验收（代班切片由用户确认）
  fallback-audit-<agy|codex>.md   # 原执行者：代班补审
docs/agentTeam/fallback-log.md    # 代班登记表
```

## 总结

本文约束的是角色分工、brief 派发、三方交叉审核与代班，而不是发布权。开发规范按岗位而非按人生效；任何人不审自己写的代码，Grok 不验收自己代班的代码。红线对任何角色、任何切片都有效：不打开执行开关、不提交密钥与敏感原文、未经用户确认不 commit / push / 发布，验收不等于发布批准。额度不足时代班须用户同意，并遵守范围限额与加严审核；原执行者额度恢复后，第一项任务是补审代班清单。
