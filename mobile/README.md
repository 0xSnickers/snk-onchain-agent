# snk-onchain-mobile

`snk-onchain-agent` 的唯一前端，基于 Expo SDK 58 + React Native 0.88 + Expo Router + `react-native-web` 构建的移动端 H5 工作台。本机开发默认连接 `http://127.0.0.1:9010/api/v1`；预发环境通过公开路径前缀 `/snk-onchain-agent/` 与同源 API `/snk-onchain-agent/api/v1/` 提供服务（未来生产主机尚未指定）。

## 启动与构建

在仓库根目录可直接运行 `npm run setup` 后 `npm run dev` 同时启动后端 API 与本机 H5（或单独运行 `npm run mobile:web` / `npm run mobile:build`）；也可在 `mobile/` 目录单独执行：

```bash
cd mobile
npm install
npm run web         # 启动本机移动端 H5 (默认 http://127.0.0.1:8081)
npm run build:web   # 导出静态 H5 站点至 mobile/dist/
npm run check       # lint + typecheck + jest + build:web
```

环境与路径前缀配置见 `mobile/.env.example`：

- 本机开发：默认 `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:9010/api/v1`，不要设置 `EXPO_BASE_URL` 与 `EXPO_PUBLIC_BASE_URL`。
- 预发构建：使用 `EXPO_BASE_URL=/snk-onchain-agent`、`EXPO_PUBLIC_BASE_URL=/snk-onchain-agent` 与同源 `EXPO_PUBLIC_API_BASE_URL=/snk-onchain-agent/api/v1`，不要将 `127.0.0.1` 写入预发构建产物。

## 页面与路由

| 路由 | 导航归属 | 对接接口与核心能力 |
| --- | --- | --- |
| `/` | `钱包` tab | `/wallet/status`（当前身份唯一来源）、`/wallet/holdings`（当前已连接钱包原生 BNB / SOL）、`/market/native-prices`（公开官方 BNB/SOL 单价，未连接时供首页价格条使用，空值或失败显示 `—`）、`/agent/config`、`/wallet/activity`、`/agent/runs`；未连接时引导扫码，持仓支持 `stale` / `refreshError` 标注 |
| `/market` | `链上` tab | `/market/tokens`（GMGN 1h 热门）、`/market/pairs`（DEX Screener 搜索）、`/market/agent-launches`（Agent 专属发射盘）、`/sniper/board`（狙击手看板）；底部中央「兑换」入口打开快速兑换抽屉（只读报价 + 精确口令校验，确认后后端固定返回 409 `EXECUTION_DISABLED`） |
| `/token/[chain]/[address]` | `链上` 子页 | 代币详情、TradingView K 线图表（`@snk-tradingview-lib/*`）与追踪钱包持仓 / 买卖标记 |
| `/watch` | `链上` 子页 | `/watch/wallets`、`/watch/activity` 地址追踪管理与实时交易流订阅 |
| `/activity` | `记录` tab | `/wallet/activity`、`/agent/runs`、`/agent/scan`；按 `walletScope` 分区缓存，原生历史与「本项目操作」分来源展示 |
| `/radar` | `雷达` tab | `/watch/radar` 多钱包共振雷达信号与实时推送流 |
| `/settings` | 重定向至 `/radar` | 风控配置、语言、主题与外观通过全局 `SettingsGuardSheet` 抽屉调整 |
| `/send` | `钱包` 子页 | 读取当前已连接钱包持仓、地址校验与 Gas / 滑点预设，仅复制经校验的转账意图，不在本机广播交易 |
| `/receive` | `钱包` 子页 | 仅展示当前已连接钱包的真实核实地址与本地收款码，绝不展示示例收款地址 |
| `/connect` | `钱包` 子页 | `/wallet/status`、`/wallet/signin`、`/wallet/signout` 币安 Agentic Wallet 扫码授权与连接状态管理 |

## 静态导出与安全边界

- Web 使用 Expo Router `static` 输出；`+html.tsx` 渲染 SDK 58 的 `headNodes/bodyNodes`，并通过 `publicAssetPath` 拼接 `public/fonts` 与 TradingView 静态资源路径（兼容根路径与 `/snk-onchain-agent` 前缀）。
- 访问与部署边界：本机开发使用 loopback（前端 `http://127.0.0.1:8081`，API `http://127.0.0.1:9010/api/v1`）；预发环境按已授权的路径前缀 `/snk-onchain-agent/`（UI）与 `/snk-onchain-agent/api/v1/`（API）经反向代理提供服务；未来生产主机尚未指定。钱包凭证只留 CLI，不把钱包桥接直接暴露到公网；预发 H5 走路径前缀不等于把 CLI 或钱包桥接公开到互联网。
- 身份唯一来源为 `GET /wallet/status`；未连接或返回 409 `WALLET_NOT_CONNECTED` 时必须展示未连接态，不得回退到账本或本地缓存。
- 缺失报价 / 余额展示为未知或 `—`，不得用 `0` 冒充；外部来源失败与本地失败显式展示并提供重试。
- 执行默认关闭（`AGENT_EXECUTION_ENABLED` 保持 `false`）：市场兑换确认口令须逐字匹配，提交后后端固定返回 409 `EXECUTION_DISABLED`；发送页仅复制经校验的转账意图，不代表已广播或已成交。
