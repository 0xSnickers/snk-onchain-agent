import { AppError } from "../../common/http";
import { object } from "../../common/safe-data";
import type { Login } from "../../../../packages/contracts/src/wallet";

export function loginProjection(
  value: unknown,
): Login & { qrCodeId: string; expireAt: string } {
  const d = object(value);
  let url: URL;
  try {
    url = new URL(String(d.urlForWeb));
  } catch {
    throw new AppError(
      "INVALID_LOGIN_URL",
      "Wallet returned an invalid login URL",
    );
  }
  const official =
    (url.hostname === "web3.binance.com" &&
      url.pathname === "/en/agent-login") ||
    (url.hostname === "app.binance.com" &&
      /^\/uni-qr\/[a-zA-Z0-9_-]{1,160}$/.test(url.pathname));
  if (
    url.protocol !== "https:" ||
    !official ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    [...url.searchParams.keys()].some((k) =>
      /session|token|client|secret|key/i.test(k),
    )
  )
    throw new AppError(
      "INVALID_LOGIN_URL",
      "Wallet returned an unexpected login URL",
    );
  const expires = Number(d.expireAt);
  if (
    typeof d.qrCodeId !== "string" ||
    !/^[a-zA-Z0-9_.-]{1,160}$/.test(d.qrCodeId) ||
    typeof d.pairingCode !== "string" ||
    !/^[a-zA-Z0-9]{4,12}$/.test(d.pairingCode) ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now() ||
    expires > Date.now() + 310000
  )
    throw new AppError(
      "INVALID_PAIRING",
      "Wallet returned invalid or expired pairing fields",
      502,
    );
  return {
    urlForWeb: d.urlForWeb as string,
    qrCodeId: d.qrCodeId,
    pairingCode: d.pairingCode,
    expireAt: String(expires),
    state: "WAITING",
  };
}
