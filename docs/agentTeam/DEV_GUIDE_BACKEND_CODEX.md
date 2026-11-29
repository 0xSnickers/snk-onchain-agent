# 后端开发规范（Codex）

## 简介

- 适用对象：所有做后端的执行者。默认是本机 Codex CLI；Codex 额度不足由 Grok 代班时，Grok 同样完整遵守本规范，并受 [`TEAM_WORKFLOW.md` 第 7 节](./TEAM_WORKFLOW.md#7-额度不足代班机制)的范围限额约束（代班不改 schema / 迁移 / contracts）
- 生效日期：2026-11-29（Asia/Shanghai）
- 上位文档：`AGENTS.md`、[`TEAM_WORKFLOW.md`](./TEAM_WORKFLOW.md)、`docs/API_CONTRACT.md`、`docs/IMPLEMENTATION_PLAN.md`；钱包 / Mint 相关另以 `docs/MINT_MONITOR_AGENT.md`、`docs/MULTI_WALLET_DETECTION_EXECUTION.md`、`docs/EXECUTOR_RUNBOOK.md` 为准
- 前端对应规范：[`DEV_GUIDE_FRONTEND_AGY.md`](./DEV_GUIDE_FRONTEND_AGY.md)

---

## 一、开工、职责与分层契约

## 1. 开工前

1. 通读 Grok 派发的 brief 全文（`docs/briefs/YYYY-MM-DD/<slug>-backend.md`）与其列出的文档。没有 brief 不开工。
2. 记录起点：`git rev-parse --short HEAD` 与 `git status --porcelain` 摘要，写入 `<slug>-backend-progress.md`。
3. 核对“允许修改范围”。范围外的改动不做，确有必要写进 notes 交 Grok 决定。
4. 在既有模块上扩展，不推倒重来；不回滚与本切片无关的未提交改动。

## 2. 职责边界

| 可以改 | 不可以改 |
|---|---|
| `server/src/**`、`server/test/**`、`server/prisma/**`（含新迁移） | `web/**`、`mobile/**` |
| `packages/contracts/**`（唯一维护方） | `.env`、`.env.example`（brief 明确授权除外） |
| `scripts/**`、`docs/API_CONTRACT.md`、必要时 `README.md` | `docs/review/**`、已发布的迁移文件 |
| 本切片 dated 目录下的 notes / progress / report | `server/src/modules/watch/**` 等 brief 标注的并行区域 |

## 3. 分层与模块

技术栈：NestJS 11 · Prisma 6 · PostgreSQL 16 · Jest。

```text
server/src/
  main.ts / app.module.ts
  common/            全局行为：setup-app.ts（唯一的全局注册点）、http.ts（Envelope / Errors / AppError）
  config/            环境读取与开关
  modules/<domain>/
    <domain>.controller.ts   路由 + DTO 校验，不写业务
    <domain>.dto.ts          class-validator DTO，是运行时校验来源
    <domain>.service.ts      业务编排
    <domain>.repository.ts   Prisma 访问
    <name>.provider.ts       外部数据源 / CLI 适配
    <domain>.module.ts
```

- 调用方向固定：controller / DTO → service → repository / provider；禁止 controller 直连 Prisma 或外部 HTTP。
- 全局拦截器、过滤器、管道、CORS / Host 校验只在 `common/setup-app.ts` 注册。
- 业务按模块拆分；新增领域建新模块，不往既有大 service 里堆。
- 新业务代码单文件 ≤ 300 行；超出时拆 provider / calc / repository。

## 4. 接口与契约

1. **响应 envelope**：成功统一 `{ code: 0, message: "OK", data }`；错误用 `AppError(code, message, status)`，`code` 为稳定的大写字符串（如 `WALLET_NOT_CONNECTED`、`EXECUTION_DISABLED`）。
2. **改接口四件套同步**：DTO → `packages/contracts` 类型 → `docs/API_CONTRACT.md` → 测试。缺一项不算完成。
3. **契约先行**：前端依赖的新字段先在 contracts 与文档定好名称、类型、可空性、语义，再实现；在 notes 中写明给 agy 的接线说明。
4. **缺失用 `null`**：未知 / 获取失败的值返回 `null` 并给出原因字段，不返回 `0`、`'0'` 或空字符串冒充。
5. **陈旧数据**：last-good 缓存返回时带 `stale` / `refreshError` / 最长陈旧期限；不改写原采样时间。
6. **破坏性变更**：删除字段、改语义、改错误码必须在 brief 中有授权，并在 report 中显式列出。
7. **文档必须与实现一致**：不在 API_CONTRACT / README 中承诺代码里不存在的拒绝路径或能力。

## 5. 数据库

- schema 变更只能通过 `npx prisma migrate dev --name <描述>` 生成新迁移，迁移可在空库上复现；不得编辑已存在的迁移。
- 交易、运行、日志等按钱包 scope 分区存储与查询；去重键（如 `txHash`）要有唯一约束。
- 历史表不随意删除；需要下线的能力先卸路由、保留数据。
- 测试 / smoke 使用独立数据库或隔离夹具，不污染本机真实数据。

## 二、安全、数据源与测试

## 6. 钱包、执行与安全（硬性）

1. **身份唯一来源**：`GET /wallet/status`；未连接时 identity / holdings 返回 409 `WALLET_NOT_CONNECTED`、`data: null`，不借账本回退。
2. **CLI 白名单**：钱包 CLI（`baw`）只能通过白名单命令与参数构造调用，不拼接字符串、不执行任意 shell；凭证只留在 CLI，不读取、不落库。
3. **不记录原始 CLI 输出**；日志中脱敏钱包地址、token、配对码、RPC URL。
4. **执行默认关闭**：不打开 `AGENT_EXECUTION_ENABLED`；即使开关被误开，发布面也不得获得真实成交通道（brief 另行授权除外）。
5. **确认语义**：确认口令精确匹配（如 `确认兑换 {amount} {payAsset}`，不 trim）；广播前原子消费确认；提交 ≠ 成功；超时 / 中断的 `UNKNOWN` 不自动重放。
6. **本机边界**：服务只监听 loopback，保留 Host / Origin 检查；不把钱包桥接暴露公网。
7. **真实写脚本**：`server/scripts/market-live-swap-execution.mjs` 等真实写操作不接入任何默认检查，未经单独授权不得运行。

## 7. 外部数据源

- 每个供应商一个 provider，带超时、缓存、合并请求和限流冷却。
- 外部失败返回可区分的错误（外部服务失败 vs 本地失败），不以空数组掩盖。
- 不用示例数据冒充实时行情、资产、KOL 或推文；没有来源配置时明确失败。
- 先打通一个供应商的完整纵向流程并有测试，再扩展更多供应商。

## 8. 测试与检查

交付前必须实际跑过，并把结果摘要写进 report：

```bash
npm --prefix server run typecheck
npm --prefix server run lint
npm --prefix server test          # 完整跑一次，不只跑单文件
npm --prefix server run build
npm run smoke                     # 涉及运行时 / 数据库行为时，服务启动后执行
```

- 新增或改动的行为必须有测试：成功路径、错误码、缺失 / 陈旧路径、钱包 scope 隔离；安全相关（确认原子性、UNKNOWN 不重放、执行通道拒绝）必须有断言。
- 用进程内 mock 模拟开关误开等场景，不在本机真实打开开关。
- 测试中的外部服务全部用夹具，不打真实网络、不发主网交易。
- 无法运行的命令写明原因；不得把“没跑”写成“通过”。

## 三、交付、review 与禁止事项

## 9. 交付物

写在 `docs/briefs/YYYY-MM-DD/`：

| 文件 | 内容 |
|---|---|
| `<slug>-backend-notes.md` | 改动文件清单、接口 / 契约变更、迁移说明、给 agy 的接线说明 |
| `<slug>-backend-progress.md` | 时间线（Asia/Shanghai，精确到分钟） |
| `<slug>-backend-report.md` | 第一节「已读规范：本文件 + brief 路径」；然后逐条对照验收标准自检、检查命令结果、遗留项与风险 |

代班交付额外要求：report 头部标注 `执行方：Grok（代班，替 Codex）`，列出改动文件数 / 行数是否在限额内，并在 [`fallback-log.md`](./fallback-log.md) 登记。Codex 额度恢复后，第一项任务是补审后端代班切片，写 `fallback-audit-codex.md`。

```mermaid
sequenceDiagram
    participant Exec as 后端执行者
    participant Grok as Grok
    participant Review as 三方 review

    Exec->>Exec: 读岗位规范与 brief
    Exec->>Exec: 实现范围内改动（契约先行）
    Exec->>Exec: 岗位 check
    Exec->>Grok: 写 notes / progress / report
    Exec->>Review: 参加三方 review
    opt 额度恢复后
        Exec->>Exec: 补审后端代班切片
    end
```

## 10. 参与三方 review

- **审前端（agy 产出）时**，写 `<slug>-review-codex.md`，重点看：
  - 是否只经 `httpClient` / `@/services/http` 调用，类型是否来自 contracts；
  - 是否正确处理各错误码、`null`、`stale`，有无把缺失写成 `0`；
  - Query key 是否按钱包 scope 分区；
  - 执行类交互是否与后端确认语义一致，有无把“已提交”展示成“已成交”。
- 审查默认只读，不改产品代码；每条发现写级别（P0/P1/P2）、文件与行号、依据、建议修法。
- **被审时**，在自己的 report 末尾逐条回复“接受 / 不接受 + 理由”，接受的修复按 Grok 的修复 brief 执行。

### 10.1 主审 Grok 代班的前端代码（加严）

agy 不在时，Codex 是前端代班切片的主审，结论直接决定能否进入验收。除上面四项外，额外核对：

- 改动是否在代班限额内（≤ 10 文件、≤ 400 行净增改，不新建模块、不加依赖、不改配置）；
- 是否符合 [`DEV_GUIDE_FRONTEND_AGY.md`](./DEV_GUIDE_FRONTEND_AGY.md) 第 3–7 节：页面只组合、请求只经 httpClient、文案进语言包、单文件 ≤ 300 行；
- 是否有与既有代码重复的组件 / hook（代班者不熟悉现有代码，易重复造轮子）；
- 新增行为是否有测试，测试是否真的断言失败态与缺失态，而不是只测渲染成功。

前端专长判断（交互、视觉还原）不确定时，标「待 agy 补审」，不要放行为通过。

```mermaid
sequenceDiagram
    participant Brief as review brief
    participant Codex as Codex

    Brief->>Codex: 只读审阅代班前端
    Codex->>Codex: 对照规范写 review-codex
    Note over Codex: 不改产品代码
    Codex-->>Brief: 主审结论（不确定项标待 agy 补审）
```

## 11. 禁止事项

- 不 commit / push；不改 `.env`；不创建 worktree（brief 要求除外）；不使用 Cursor cloud agent。
- 不重启健康运行的本机服务；不删除钱包会话（如 `delegation/sessions` 中的执行端记录）或追踪钱包。
- 不放宽身份契约、不恢复账本身份回退、不改确认口令格式。
- 不把本机 health 200 当作验收或部署证据；不自行宣布验收。

## 总结

后端执行者开工前必须读完岗位规范与 brief，只改允许范围内的 `server/`、`prisma/`、`packages/contracts` 与 API 文档，不改前端与 `.env`。改接口须四件套同步，缺失用 `null`，执行默认关闭。交付前真实跑过检查并写 report；审查默认只读，不改产品代码。不自行宣布验收，不 commit / push。Codex 额度恢复后，第一项任务是补审后端代班切片。
