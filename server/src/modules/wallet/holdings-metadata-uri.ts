import { AppError } from "../../common/http";
import { imageUrl } from "../../common/image-url";
import { NetworkService } from "../../common/network.service";
import { unavailable } from "./holdings-metadata-rpc";

// Brief-approved Protocol Labs public HTTPS gateways only. No third-party gateway fallback.
// https://docs.ipfs.tech/concepts/public-utilities/
export const IPFS_GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://dweb.link/ipfs/",
] as const;
const MAX_METADATA = 256 * 1024;

export function publicMetadataImage(value: unknown): string | null {
  const url = imageUrl(ipfsUrl(value) ?? value);
  if (!url) return null;
  const host = new URL(url).hostname.replace(/\.$/, "");
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : url;
}

export function ipfsUrl(value: unknown, gateway = 0): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  const match = /^(?:ipfs:\/\/(?:ipfs\/)?|\/ipfs\/)([^/?#]+)(.*)$/i.exec(value);
  if (!match) return null;
  // Only bare, alphanumeric CIDs. Do not interpret authority, credentials or traversal.
  if (!/^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})$/.test(match[1]))
    return null;
  const path = match[2];
  if (
    path.includes("\\") ||
    /%(?:2f|5c)/i.test(path) ||
    path.split(/[/?#]/).some((part) => {
      try {
        return [".", ".."].includes(decodeURIComponent(part));
      } catch {
        return true;
      }
    })
  )
    return null;
  return imageUrl(IPFS_GATEWAYS[gateway] + match[1] + path);
}

export async function metadataImage(
  network: NetworkService,
  uri: string,
  signal: AbortSignal,
): Promise<{ imageUrl: string | null; dataSvg: boolean }> {
  let metadata: unknown;
  if (/^data:application\/json(?:;|,)/i.test(uri)) {
    if (uri.length > MAX_METADATA * 2)
      throw unavailable("HOLDINGS_METADATA_TOO_LARGE");
    const comma = uri.indexOf(",");
    try {
      const header = uri.slice(0, comma);
      const content = /;base64$/i.test(header)
        ? Buffer.from(uri.slice(comma + 1), "base64").toString("utf8")
        : decodeURIComponent(uri.slice(comma + 1));
      if (Buffer.byteLength(content) > MAX_METADATA) throw new Error("size");
      metadata = JSON.parse(content);
    } catch {
      throw unavailable("HOLDINGS_METADATA_INVALID_JSON");
    }
  } else {
    const ipfs = ipfsUrl(uri);
    const url = ipfs ?? publicMetadataImage(uri);
    if (!url) return { imageUrl: null, dataSvg: false };
    try {
      metadata = await network.json<unknown>(
        url,
        undefined,
        {},
        AbortSignal.any([signal, AbortSignal.timeout(2500)]),
      );
    } catch (error) {
      // Retry only explicit HTTP 429/5xx, never timeouts, 4xx or malformed JSON.
      if (
        !ipfs ||
        !(error instanceof AppError) ||
        !/^Upstream HTTP (?:429|5\d\d)(?:;|$)/.test(error.message)
      )
        throw error;
      metadata = await network.json<unknown>(
        ipfsUrl(uri, 1)!,
        undefined,
        {},
        AbortSignal.any([signal, AbortSignal.timeout(2500)]),
      );
    }
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    throw unavailable("HOLDINGS_METADATA_INVALID_JSON");
  const body = metadata as Record<string, unknown>;
  const values = [body.image, body.imageUrl, body.image_url];
  return {
    imageUrl: values.map(publicMetadataImage).find(Boolean) ?? null,
    dataSvg: values.some(
      (value) =>
        typeof value === "string" && /^data:image\/svg\+xml[;,]/i.test(value),
    ),
  };
}
