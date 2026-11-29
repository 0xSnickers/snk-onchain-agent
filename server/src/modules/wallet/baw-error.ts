import { AppError } from "../../common/http";

// Preserve provider facts, removing credential values and URLs even inside messages.
export function walletMessage(value: unknown) {
  return (typeof value === "string" ? value : "Wallet command failed")
    .replace(/(?:https?|wss?):\/\/[^\s"'<>]+/gi, "[REDACTED_URL]")
    .replace(/(?:Bearer\s+)[\w.-]+/gi, "Bearer [REDACTED]")
    .replace(
      /((?:session[\w-]*|[\w-]*token|client[_-]?id|api[_-]?key|secret|password|cookie|authorization|private[_-]?key|mnemonic|seed)\s*["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/gi,
      "$1[REDACTED]",
    )
    .replace(
      /((?:mnemonic|seed(?:\s+phrase)?)\s*[:=]\s*)[^;\n]+/gi,
      "$1[REDACTED]",
    )
    .replace(
      /((?:session[\w-]*|[\w-]*token|client[_-]?id|api[_-]?key|secret|password|cookie|authorization|private[_-]?key|mnemonic|seed)\s*["']?\s*[:=]\s*)["']?[^\s,;"'}]+["']?/gi,
      "$1[REDACTED]",
    )
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, "[REDACTED]")
    .replace(/\b(?:0x)?[a-f0-9]{64}\b/gi, "[REDACTED]")
    .slice(0, 1000);
}
export function walletError(error: unknown) {
  return {
    code: error instanceof AppError ? error.code : "WALLET_UNAVAILABLE",
    message:
      error instanceof AppError
        ? walletMessage(error.message)
        : "Wallet operation failed",
  };
}
