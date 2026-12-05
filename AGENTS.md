# SNK Onchain Agent

先读 `README.md`、`docs/API_CONTRACT.md` 和 `docs/IMPLEMENTATION_PLAN.md`。参考架构来源：用户指定的 `admin-system-template`（分层与接口契约）。当前唯一前端是 `mobile/`（Expo SDK 58 / React Native / Expo Router 移动端 H5）。

- `server/`：NestJS 11 + Prisma 6 + PostgreSQL 16，controller/DTO → service → repository/provider，业务分模块；全局行为与访问来源策略在 `src/common/setup-app.ts`。
- `mobile/`：唯一前端（Expo SDK 58 / React Native / Expo Router）。页面放 `src/app/` 仅作组合，业务放 `src/features/`，API 只能使用唯一 HTTP client（`@/services/http`）；服务端数据用 TanStack Query，文案走 i18n。本机开发为 Expo H5（`http://127.0.0.1:8081`，API `http://127.0.0.1:9010/api/v1`）；预发公开路径前缀为 `/snk-onchain-agent/`、API 为 `/snk-onchain-agent/api/v1/`（未来生产主机尚未指定）。
- `packages/contracts/` 是前后端共享的领域响应类型；改接口同步类型、契约和测试。
- 身份来自币安 Agentic Wallet 扫码 / `baw` CLI（不是演示 JWT 账号），当前为单用户应用；禁止把钱包桥接直接暴露公网（预发经路径前缀反代，不等于公开 CLI / 钱包桥接）。钱包凭证只留 CLI；只允许命令白名单，不执行任意 shell，不记录原始 CLI 输出。
- 不提交 `.env`、钱包数据、密钥、日志或依赖。不用示例数据冒充实时资产、行情、KOL 或推文。
- 新业务代码保持单文件 <=300 行；先写可验证的完整纵向流程，再扩展采集供应商。
- 分支推进为 `dev` → `test` → `main`；官方 CD 仅在推送 `test` 时自动部署预发，`main` 自动部署未打开。
- 检查：`npm run check`；启动后 `npm run smoke`。外部服务失败与本地失败分别记录，不以空数据掩盖错误。
- 分支：短分支只用 `feature/` 或 `fix/` 前缀，从 `dev` 拉出；谁建分支/worktree 谁清理，PR 合并后跑 `npm run git:prune` 预览并清理（规则见 `docs/agentTeam/GITHUB.md` §5.1）。
- 项目 CI/CD、分支晋升、开发协作与核心运行时时序图见 `docs/FLOWS.md`。

## 钱包日志与 Mint

- 交易与运行按当前钱包 scope 分区，前端缓存同样分区；区分原生历史和本项目日志，不猜测 Mint 类型。
- 广播前原子消费确认；提交不等于成功；超时/中断的 `UNKNOWN` 结果不自动重放。
- 详见 `docs/MINT_MONITOR_AGENT.md`。执行/广播默认关闭（`AGENT_EXECUTION_ENABLED=false`，市场兑换确认后固定返回 409 `EXECUTION_DISABLED`），开发测试使用隔离夹具，不为验收发送主网交易。
- 多钱包检测/执行边界见 `docs/MULTI_WALLET_DETECTION_EXECUTION.md`（本机检测，Grok Bot 多会话执行并回写账本）。
