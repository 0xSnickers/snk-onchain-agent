# snk-onchain-mobile

基于 `0xSnickers/snk-fullstack-template` 的 `react-native-template`（Expo SDK 58 + React Native 0.88 + `react-native-web`）构建的 **Cybernetic Web3 AI Vault** 移动端 H5 工作台，还原 Stitch 新版设计稿并直连本机 `server`（`http://127.0.0.1:9010/api/v1`）。

## 启动与构建

```bash
cd mobile
npm install
EXPO_NO_DOTENV=1 npm run web         # 启动移动端 H5 页面 (默认 http://127.0.0.1:8081)
EXPO_NO_DOTENV=1 npm run build:web   # 导出静态 H5 站点至 mobile/dist/
EXPO_NO_DOTENV=1 npm run check       # lint + typecheck + jest + build:web
```

## 页面与 Stitch 设计稿映射

| 路由 | 对应设计稿 | 对接真实接口与安全边界 |
| --- | --- | --- |
| `/` (`钱包`) | `binance_agentic_1` | `/wallet/holdings`、`/agent/config`、`/delegation/sessions`、`/wallet/activity`、`/agent/runs`；`LEDGER_MISSING` 明确提示，不虚构余额 |
| `/market` (`链上`) | `agent_wallet_manager_meme` + `agent_wallet_manager_2` | `/market/tokens` (GMGN 1h)、`/market/pairs` (DEX 24h)、`/market/agent-launches`、`/sniper/board`；底部弹出快速购买预演抽屉（严格校验付费确认口令） |
| `/activity` (`记录`) | `binance_agentic_2` | `/wallet/activity`、`/agent/runs`、`/agent/scan`；按 `walletScope` 分区缓存，支持真实记录 CSV 导出与区块浏览器核验 |
| `/settings` (`设置`) | `agent_wallet_manager_1` 风控台 | `/sniper/controls` 同步保存/一键撤防 + `/agent/config` 边界状态 + 语言/主题/外观持久化 |
| `/radar` (`链上`子页) | `agent_wallet_manager_1` 执行台 | `/delegation/sessions` 动态执行端矩阵（暂停/恢复/设默认）、`/sniper/board`、`/delegation/outbox`；底部高亮父 tab `链上` 并展示页内子页上下文 |
| `/send` | `binance_agentic_3` | 读取真实持仓资产、地址校验、Gas/滑点预设，遵循 `WALLET_DELEGATED` 不在本机广播私钥交易 |
| `/receive` | `binance_agentic_4` | 仅展示已核实账本/执行端地址与动态收款码，绝不展示示例收款地址 |
| `/connect` | `binance_app` | `/wallet/status`、`/wallet/signin`（验证 `WALLET_DELEGATED` 门禁）与已登记 Grok Bot 执行端列表 |

## 设计还原与只读边界

- Web 使用 Expo Router `static` 输出；`+html.tsx` 渲染 SDK 58 的 `headNodes/bodyNodes`，确保 RN 样式及交互脚本进入产物。所有字体、图标随 `public/fonts` 本地提供，许可证在同目录。
- 唯一 API 地址固定校验为 `http://127.0.0.1:9010/api/v1`。静态预览也须绑定本机 `8081`，与后端允许的 Origin 一致；不要公开部署钱包工作台。
- 持仓接口只支持默认账本。选择其他执行端后若 scope 不匹配，显示 `HOLDINGS_SCOPE_UNAVAILABLE`，不会借用默认钱包的余额。
- 收款码本地编码真实核实地址；指定金额仅作为分享文字备注。委托模式的连接页展示锁定状态，不生成伪登录码。
- 购买/发送目前只复制经校验的委托意图，不表示已入队或成功交易。无报价、缺账本及外部来源失败保持明确状态。
- 还原与验证记录见 `../docs/briefs/2026-11-26/mobile-stitch-fidelity-report.md`。
