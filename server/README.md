# snk-onchain-server

NestJS 11 + Prisma 6 + PostgreSQL 16 后端服务，为唯一前端 `mobile/` 提供 API 与链上数据桥接。

## 启动与路径边界

- 从仓库根目录运行 `npm run setup` 完成 `server/` 与 `mobile/` 依赖安装、环境样例初始化、本地 PostgreSQL 启动与迁移；`npm run dev` 同时启动后端 API 与 mobile H5；独立启动后端可执行 `cd server && npm run dev`。
- 本机默认监听 `127.0.0.1:9010`，全局路由前缀 `api/v1`（健康检查 `http://127.0.0.1:9010/api/v1/health`）。
- 预发环境通过反向代理以 `/snk-onchain-agent/api/v1/` 提供服务（配合 `APP_BIND` 与 `APP_PUBLIC_ORIGIN`）；未来生产主机尚未指定。钱包凭证只留 CLI，不把钱包桥接直接暴露到公网。

## 模块与全局策略

- `src/modules/wallet`：`baw` CLI 命令白名单桥接、扫码登录与当前钱包原生持仓查询。
- `src/modules/market`：GMGN / DEX Screener 行情、K 线、Agent 发射盘、Chainlink 公开官方原生币单价（`GET /market/native-prices`，无需钱包）、只读报价与受控兑换边界（`AGENT_EXECUTION_ENABLED` 默认关闭，兑换确认后固定返回 409 `EXECUTION_DISABLED`）。
- `src/modules/watch`：地址追踪、链上活动流与多钱包共振雷达。
- `src/modules/kol`：共享观察名单同步与日报存储。
- `src/modules/wallet-activity`、`agent-runs`、`mint-monitor`、`sniper`、`delegation`、`research`、`execution`：按 `walletScope` 分区的交易/运行日志、Mint 监控、狙击手看板、多钱包委托与投研。
- `src/common/setup-app.ts`：全局管道、统一响应 envelope、异常处理与 Host/Origin 访问限制。

接口契约与配置说明见仓库根目录 [docs/API_CONTRACT.md](../docs/API_CONTRACT.md)、[README.md](../README.md) 与 `server/.env.example`。单元测试默认以内存替代 Prisma 与外部 provider；根目录 `npm run smoke` 使用真实数据库。
