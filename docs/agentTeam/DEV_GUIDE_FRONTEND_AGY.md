# 前端开发规范（agy）

## 简介

- 适用对象：所有做前端的执行者。默认是本机 Antigravity `agy`；agy 额度不足由 Grok 代班时，Grok 同样完整遵守本规范，并受 [`TEAM_WORKFLOW.md` 第 7 节](./TEAM_WORKFLOW.md#7-额度不足代班机制)的范围限额约束
- 生效日期：2026-11-29（Asia/Shanghai）
- 上位文档：`AGENTS.md`、[`TEAM_WORKFLOW.md`](./TEAM_WORKFLOW.md)、`docs/API_CONTRACT.md`；移动端另须遵守 `mobile/AGENTS.md`
- 后端对应规范：[`DEV_GUIDE_BACKEND_CODEX.md`](./DEV_GUIDE_BACKEND_CODEX.md)

---

## 一、开工、职责与结构

## 1. 开工前

1. 通读 Grok 派发的 brief 全文（`docs/briefs/YYYY-MM-DD/<slug>-frontend.md`），再读 brief 中列出的相关文档。没有 brief 不开工。
2. 记录起点：`git rev-parse --short HEAD` 与 `git status --porcelain` 摘要，写入 `<slug>-frontend-progress.md`。
3. 核对 brief 的「允许修改范围」。范围外的改动一律不做，发现确有必要时写进 notes 交 Grok 决定。
4. 依赖后端新字段时，先确认 Codex 已在 `packages/contracts` 与 `docs/API_CONTRACT.md` 落地；未落地则停在接线前，不自行发明字段。

## 2. 职责边界

| 可以改 | 不可以改 |
|---|---|
| `web/src/**`、`mobile/src/**`、前端测试、i18n 语言包、前端样式 / 主题 | `server/**`、`server/prisma/**`、迁移 |
| 本切片 dated 目录下的 notes / progress / report | `packages/contracts/**`（只读消费，需改时提给 Grok → Codex） |
| `logs/` 下的检查日志与脱敏截图 | `.env`、`.env.example`、`docs/review/**`、`mobile/android`、`mobile/ios` |

## 3. Web（`web/`）结构与写法

技术栈：React 19 · Vite · TypeScript · React Router · TanStack Query · Axios · i18next · Zustand · shadcn/ui。

```text
web/src/
  pages/               只做组合：拼装布局与 feature 组件，不写业务逻辑、不直接请求
  components/feature/  业务组件
  components/ui/       shadcn 基础组件（不放业务）
  components/layout/   布局
  services/api/        唯一 HTTP 出口：httpClient.ts + <domain>Api.ts
  hooks/               Query keys 与数据 hooks
  i18n/                中英文语言包
```

- **请求**：只能经 `services/api/httpClient`；禁止在组件里 `fetch` 或直接 `import axios`。新接口写在对应 `<domain>Api.ts`，返回类型来自 `packages/contracts`。
- **服务端数据**：一律用 TanStack Query；Query key 集中在 `hooks/`，**必须包含当前钱包 scope**，切换钱包后旧缓存不得串用。
- **客户端状态**：跨页面用 Zustand；不得把服务端数据复制进 Zustand 当事实源。
- **文案**：所有用户可见文案进语言包，中英同步新增；插值用参数，不拼接字符串。
- **样式**：使用主题变量 / design token，不硬编码颜色。

## 4. Mobile（`mobile/`）结构与写法

技术栈：Expo SDK 58 · React Native · Expo Router · TanStack Query · Zustand · Axios · i18next · Jest + RNTL。详细规则以 `mobile/AGENTS.md` 为准，要点：

- 页面放 `src/app/`（文件路由），非页面代码不得放进去。
- 接口只经 `@/services/http`，接口函数写在 `src/features/<模块>/api/*Api.ts`；禁止 `fetch` / `import axios`。
- 颜色只用 `useAppTheme().colors`，尺寸用 `spacing` / `radius` / `fontSize`。
- 依赖用 `npx expo install` 安装；涉及 Expo API 先查对应 SDK 主版本文档，不凭记忆写。
- 不手动创建或修改 `android/`、`ios/`。

## 二、数据语义、质量与检查

## 5. 数据与展示语义（硬性）

1. **失败要显式**：加载失败显示错误态 + 可重试，不显示空列表或 `0` 冒充“没有数据”。
2. **缺失 ≠ 零**：报价 / 余额缺失显示“未知 / —”，不得写成 `$0` 或 `'0'`，更不得因此误报余额不足。
3. **陈旧数据要标注**：后端返回 `stale` / `refreshError` 时显示陈旧提示与采样时间，不当作实时数据。
4. **不伪造数据**：不用示例 / mock 数据冒充实时资产、行情、KOL、推文；mock 只允许出现在测试与隔离夹具中。
5. **身份唯一来源**：当前钱包身份只读 `GET /wallet/status`；409 `WALLET_NOT_CONNECTED` 显示未连接态，不回退到账本或本地缓存。
6. **来源分开**：原生链上历史与“本项目操作”日志分来源展示；不猜测 Mint 类型。
7. **执行类交互**：确认口令必须与后端约定的精确字符串一致（如 `确认兑换 {amount} {payAsset}`，不 trim）；提交成功只表示“已提交”，不得展示为“已成交”；`UNKNOWN` 状态不提供自动重试按钮。
8. **不改已定产品语义**：brief 未授权时，不新增“预演 / 一键下单”等入口，不放开已被后端固定拒绝的通道。

## 6. 代码质量

- 新业务代码单文件 ≤ 300 行；超出时拆组件 / hook，而不是压缩代码。
- 组件按“容器（数据）/ 展示（纯渲染）”拆分，展示组件不直接调接口。
- 不留 `console.log`、注释掉的代码、未使用的导出。
- 日志与截图中不出现钱包地址原文、配对码、token、RPC URL。

## 7. 测试与检查

每个切片交付前必须实际跑过，并把输出摘要写进 report：

```bash
# web
npm --prefix web run lint
npm --prefix web run typecheck
npm --prefix web test
npm --prefix web run build

# mobile（涉及时）
npm --prefix mobile run lint
npm --prefix mobile run typecheck
npm --prefix mobile test -- --watchAll=false
```

- 新增行为必须有测试：至少覆盖成功态、失败态、空态 / 缺失态；涉及钱包切换的要覆盖缓存分区。
- 测试使用隔离夹具，不打真实外部服务、不发主网交易。
- 无法运行的命令写明原因；不得把“没跑”写成“通过”。根目录 `npm run check` 依赖后端时，不单方面承诺全绿。
- 视觉切片在本机预览补脱敏截图到 `logs/`，report 引用路径。

## 三、交付、review 与禁止事项

## 8. 交付物

写在 `docs/briefs/YYYY-MM-DD/`：

| 文件 | 内容 |
|---|---|
| `<slug>-frontend-notes.md` | 改动文件清单、实现要点、取舍、对后端的依赖与疑问 |
| `<slug>-frontend-progress.md` | 时间线（Asia/Shanghai，精确到分钟） |
| `<slug>-frontend-report.md` | 第一节「已读规范：本文件 + brief 路径」；然后逐条对照验收标准自检、检查命令结果、截图路径、遗留项 |

代班交付额外要求：report 头部标注 `执行方：Grok（代班，替 agy）`，列出改动文件数 / 行数是否在限额内，并在 [`fallback-log.md`](./fallback-log.md) 登记。

```mermaid
sequenceDiagram
    participant Exec as 前端执行者
    participant Grok as Grok
    participant Review as 三方 review

    Exec->>Exec: 读岗位规范与 brief
    Exec->>Exec: 实现范围内改动
    Exec->>Exec: 岗位 check
    Exec->>Grok: 写 notes / progress / report
    Exec->>Review: 参加三方 review
    opt 额度恢复后
        Exec->>Exec: 按登记表补审代班清单
    end
```

## 8.1 接手代班代码（agy 额度恢复后）

1. 第一项任务是按 `fallback-log.md` 补审所有「待补审」的前端代班切片，写 `docs/briefs/YYYY-MM-DD/fallback-audit-agy.md`。
2. 重点看：是否符合本规范第 3–6 节、组件拆分与命名是否与既有代码一致、测试是否真的覆盖失败态和缺失态。
3. 发现的问题按 P0/P1/P2 分级，由 agy 修复；补审完成后更新登记表，相关代码自此归 agy 维护。

## 9. 参与三方 review

- **审后端（Codex 产出）时**，写 `<slug>-review-agy.md`，重点看：
  - 字段语义是否前端可用、是否与 `docs/API_CONTRACT.md` 一致；
  - 错误码 / 状态是否可区分（未连接、陈旧、外部失败、本地失败）；
  - 缺失值是否用 `null` 表达而非 `0` / 空字符串；
  - 是否有前端无法处理的破坏性变更。
- 审查默认只读，不改产品代码；每条发现写级别（P0/P1/P2）、文件与行号、依据、建议修法。
- **被审时**，在自己的 report 末尾逐条回复“接受 / 不接受 + 理由”，接受的修复按 Grok 的修复 brief 执行。

## 10. 禁止事项

- 不 commit / push；不改 `.env`；不回滚与本切片无关的未提交改动；不创建 worktree（brief 要求除外）。
- 不打开 `AGENT_EXECUTION_ENABLED`，不发起真实交易，不运行 `server/scripts/market-live-swap-execution.mjs`。
- 不重启健康运行的本机服务；不删除钱包会话或追踪钱包记录。
- 不把本机 health 200 当作验收或部署证据；不自行宣布验收。

## 总结

前端执行者开工前必须读完岗位规范与 brief，只改允许范围内的 `web/` / `mobile/` 代码，不改后端、契约与 `.env`。失败与缺失必须显式展示，不伪造数据。交付前真实跑过岗位检查并写 report，参加三方 review；不自行宣布验收，不 commit / push，不打开执行开关。agy 额度恢复后，第一项任务是按登记表补审代班清单。
