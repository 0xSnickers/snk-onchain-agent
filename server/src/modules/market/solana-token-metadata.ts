import { createHash } from "node:crypto";
import { decodeBase58, encodeBase58 } from "./token-address";

// Official program / Borsh layout / PDA seeds:
// https://github.com/metaplex-foundation/mpl-token-metadata/blob/main/programs/token-metadata/program/src/state/metadata.rs
export const METADATA_PROGRAM = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
const P = (1n << 255n) - 19n;
const mod = (n: bigint) => ((n % P) + P) % P;
function pow(n: bigint, e: bigint) {
  let r = 1n;
  for (; e; e >>= 1n, n = mod(n * n)) if (e & 1n) r = mod(r * n);
  return r;
}
function onCurve(bytes: Buffer) {
  const yBytes = Buffer.from(bytes);
  yBytes[31] &= 127;
  const y = BigInt("0x" + yBytes.reverse().toString("hex"));
  if (y >= P) return false;
  const d = mod(-121665n * pow(121666n, P - 2n));
  const x2 = mod((y * y - 1n) * pow(mod(d * y * y + 1n), P - 2n));
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n;
}
export function metadataAddress(mint: string) {
  const program = decodeBase58(METADATA_PROGRAM);
  for (let bump = 255; bump >= 0; bump--) {
    const hash = createHash("sha256")
      .update(
        Buffer.concat([
          Buffer.from("metadata"),
          program,
          decodeBase58(mint),
          Buffer.from([bump]),
          program,
          Buffer.from("ProgramDerivedAddress"),
        ]),
      )
      .digest();
    if (!onCurve(hash)) return encodeBase58(hash);
  }
  throw new Error("Metadata PDA unavailable");
}
export function readMetadata(data: unknown, mint: string) {
  if (
    !Array.isArray(data) ||
    data[1] !== "base64" ||
    typeof data[0] !== "string" ||
    data[0].length > 4096
  )
    return null;
  const bytes = Buffer.from(data[0], "base64");
  if (
    bytes.length < 73 ||
    bytes[0] !== 4 ||
    !bytes.subarray(33, 65).equals(decodeBase58(mint))
  )
    return null;
  let offset = 65;
  const read = (max: number) => {
    if (offset + 4 > bytes.length) throw new Error("short metadata");
    const size = bytes.readUInt32LE(offset);
    offset += 4;
    if (size > max || offset + size > bytes.length)
      throw new Error("invalid metadata");
    const text = bytes
      .subarray(offset, offset + size)
      .toString("utf8")
      .replace(/\0+$/, "")
      .trim();
    offset += size;
    return text &&
      ![...text].some(
        (c) =>
          c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || c === "\ufffd",
      )
      ? text
      : null;
  };
  try {
    return { name: read(32), symbol: read(10) };
  } catch {
    return null;
  }
}
