# src/core

框架无关的公共基础层：HTTP 客户端与错误归一化（`http/`）、环境变量校验（`config/`）、语言与基础文案（`i18n/`）、主题与设计 Token（`theme/`）、遥测接口（`telemetry/`）及通用工具（`utils/`）。

`auth/` 为模板保留的基础接口（当前仅由 `services/http.ts` 与 `services/storage.ts` 复用内存存储工厂与 `KeyValueStorage` 类型；本项目钱包身份采用币安 Agentic Wallet 扫码 / `baw` CLI，不走 JWT 登录鉴权）。

本目录归本项目所有，可直接修改。业务代码通过 `@/core/...` 引入，例如 `import { AppApiError } from '@/core/http/apiError'`。
