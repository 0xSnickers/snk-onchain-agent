# AGENTS.md

开始修改前先阅读本文件，再阅读仓库根目录 `AGENTS.md`、`docs/API_CONTRACT.md`、`docs/agentTeam/DEV_GUIDE_FRONTEND_AGY.md` 与 `mobile/README.md`。需要参考前端目录约定与测试思路时可查阅本目录下的 `mobile/docs/CONVENTIONS.md` 与 `mobile/docs/TESTING.md`（其中跨模板通用说明以本文件与 `mobile/package.json` 为准，本项目测试框架为 Jest + RNTL）。

## 项目上下文

`mobile/` 是本仓库唯一前端：Expo SDK 58 + React Native 0.88 + TypeScript。Expo Router · TanStack Query · Zustand · Axios · i18next · expo-secure-store · Jest + RNTL 14。

- 本机开发为 Expo H5（`http://127.0.0.1:8081`，API `http://127.0.0.1:9010/api/v1`）；预发公开路径前缀为 `/snk-onchain-agent/`（API `/snk-onchain-agent/api/v1/`），未来生产主机尚未指定。
- **Expo 每个 SDK 版本都有破坏性变更**。涉及 Expo / RN API 时，先确认 `mobile/package.json` 中 `expo` 的主版本，再查对应版本文档：`https://docs.expo.dev/versions/v<主版本>.0.0/`，不要凭记忆写 API。

## 必须遵守

- **依赖**：使用 `npx expo install <包名>` 安装，保证与 SDK 兼容；修改后运行 `npm run doctor`。
- **路由**：页面放 `src/app/`（Expo Router 文件路由），页面仅负责组合布局与功能视图，业务代码放在 `src/features/`；非页面代码不要放进 `src/app/`。导航用 `expo-router` 的 `Link` / `router`。
- **接口**：只能通过 `@/services/http` 调用，接口函数写在 `src/features/<模块>/api/*Api.ts`。禁止 `fetch`、禁止 `import axios`。API 基址由 `@/config/env`（`EXPO_PUBLIC_API_BASE_URL`）提供，静态资源路径通过 `@/config/publicPath` 拼接以兼容路径前缀。
- **身份与安全边界**：当前钱包身份唯一来源是 `GET /wallet/status`（币安 Agentic Wallet 扫码 / `baw` CLI），不使用演示 JWT 登录或本地账号；未连接或返回 409 `WALLET_NOT_CONNECTED` 时必须展示未连接态，不得回退到账本或本地缓存。钱包凭证只留 CLI，不把钱包地址原文、配对码、密钥或 RPC URL 写入日志与截图；`secureStorage`（`@/services/storage`）仅用于语言、主题、当前网络等客户端偏好持久化。
- **数据与执行语义**：失败显式展示并提供重试；缺失报价 / 余额显示未知或 `—`，不得写成 `0`；后端返回 `stale` / `refreshError` 时必须标注陈旧提示。执行默认关闭（`AGENT_EXECUTION_ENABLED=false`，市场兑换确认口令须逐字匹配，提交后后端固定返回 409 `EXECUTION_DISABLED`）。
- **状态**：接口数据用 TanStack Query，涉及钱包数据必须按 `walletScope` 分区缓存；跨页面客户端状态用 Zustand；页面 / 模块内共享用 Context。
- **样式**：颜色只用 `useAppTheme().colors`；不要硬编码颜色和魔法数字，尺寸参考 `spacing` / `radius` / `fontSize`。
- **原生配置**：不要手动创建或修改 `android/`、`ios/`（Continuous Native Generation），原生行为通过 `app.json`、`app.config.js` 和 config plugin 配置。
- **文案**：用户可见文案进入 `src/i18n/` 语言包，插值用 `{name}`。
- **`src/core`**：归本项目所有，可按需直接修改。

## 修改后检查

```bash
npm run check   # lint + typecheck + test + build:web
```

无法运行某个命令时，在回复中说明原因。

## 回复要求

- 修改了哪些文件；新增或更新了哪些测试。
- 运行了哪些检查以及结果。
- 风险或未完成项（尤其是 Android / iOS / Web 的平台差异）。
