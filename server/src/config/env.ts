import "dotenv/config";
export function readEnv() {
  const port = Number(process.env.PORT || 9010);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Invalid PORT");
  const bind = process.env.APP_BIND || "127.0.0.1";
  if (!["127.0.0.1", "0.0.0.0"].includes(bind))
    throw new Error("Invalid APP_BIND: use 127.0.0.1 or 0.0.0.0");
  const publicOrigin = process.env.APP_PUBLIC_ORIGIN || null;
  if (publicOrigin) {
    try {
      const url = new URL(publicOrigin);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username || url.password || url.origin !== publicOrigin
      ) throw new Error();
    } catch {
      throw new Error("Invalid APP_PUBLIC_ORIGIN: use an HTTP(S) origin without a path");
    }
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl?.startsWith("postgresql://"))
    throw new Error("DATABASE_URL must be a PostgreSQL URL");
  const xUserId = process.env.X_USER_ID || "";
  if (xUserId && !/^\d+$/.test(xUserId))
    throw new Error("X_USER_ID must be numeric");
  return {
    port,
    bind,
    publicOrigin,
    databaseUrl,
    xToken: process.env.X_BEARER_TOKEN || "",
    xUserId,
  };
}
export const env = readEnv();
