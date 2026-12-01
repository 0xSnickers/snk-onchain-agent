import { createMemoryTokenStore } from '@/core/auth/tokenStore';
import { createHttpClient } from '@/core/http/createHttpClient';
import { env } from '@/config/env';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { telemetry } from './telemetry';

/** accessToken 只保存在内存中；refreshToken 由 features/auth 存入安全存储。 */
export const tokenStore = createMemoryTokenStore();

/** 应用默认 HTTP 超时（30s），避免链上 / CLI 冷路径读取在 10s 被提前中止。 */
export const DEFAULT_HTTP_TIMEOUT_MS = 30_000;

/** 钱包工作台相关读接口（status / holdings / identity / activity / runs / config）超时（45s）。 */
export const WALLET_READ_TIMEOUT_MS = 45_000;

/**
 * 应用唯一的 HTTP 客户端。业务接口统一写在 `src/features/<模块>/api/*Api.ts`：
 *
 *   export const getUsers = (params: PageParams) => http.get<PageResult<User>>('/users', { params });
 *
 * - 自动解包 `{ code, message, data }`，业务码非 0/200 时抛出 AppApiError。
 * - 401 时自动刷新 Token 并重试一次（刷新逻辑由 features/auth 注册）。
 */
export const http = createHttpClient({
  baseURL: env.apiBaseUrl,
  timeout: DEFAULT_HTTP_TIMEOUT_MS,
  withCredentials: false,
  getAccessToken: tokenStore.get,
  getLocale: () => usePreferencesStore.getState().locale,
});

http.setErrorReporter((error, context) => {
  telemetry.captureError(error, {
    source: `api_${context.source}`,
    code: error.code,
    status: error.status,
    url: context.url,
    method: context.method,
  });
});
