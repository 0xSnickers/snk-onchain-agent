/**
 * 链上金额、价格、百分比与合约地址显示工具（保持源十进制字符串精度，避免浮点舍入误差）。
 */
function parseParts(value: string | number | null | undefined) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text || text.length > 1024) return null;
  const match = text
    .replace(/^([+-]?)\./, '$10.')
    .match(/^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match) return null;
  const exponent = Number(match[4] ?? 0);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 1000) return null;
  const body = (match[2] ?? '') + (match[3] ?? '');
  const point = (match[2] ?? '').length + exponent;
  const whole = (point <= 0 ? '0' : body.slice(0, point).padEnd(point, '0')).replace(
    /^0+(?=\d)/,
    '',
  );
  const fraction = point < 0 ? '0'.repeat(-point) + body : body.slice(point);
  return { sign: match[1] === '-' ? '-' : '', whole: whole || '0', fraction };
}

function roundParts(whole: string, fraction: string, places: number) {
  const head = fraction.padEnd(places + 1, '0');
  let scaled = BigInt((whole || '0') + head.slice(0, places));
  if (Number(head[places] ?? '0') >= 5) scaled += 1n;
  const text = scaled.toString().padStart(places + 1, '0');
  const integer = (places === 0 ? text : text.slice(0, -places)).replace(/^0+(?=\d)/, '') || '0';
  const frac = places === 0 ? '' : text.slice(-places);
  return { integer, fraction: frac, zero: scaled === 0n };
}

function groupDigits(integer: string) {
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function adaptivePlaces(whole: string, fraction: string) {
  const magnitude = whole.replace(/^0+/, '');
  if (magnitude.length >= 4) return 2;
  if (magnitude.length >= 1) return 4;
  const lead = /^0*/.exec(fraction)?.[0].length ?? 0;
  const significant = fraction.slice(lead).replace(/0+$/, '');
  if (!significant) return 0;
  if (lead < 6) return Math.min(6, lead + significant.length);
  return Math.min(lead + 4, 18);
}

export function decimal6(value: string | number | null | undefined): string {
  const parts = parseParts(value);
  if (!parts) return '—';
  const rounded = roundParts(parts.whole, parts.fraction, 6);
  const sign = parts.sign === '-' && !rounded.zero ? '-' : '';
  return `${sign}${groupDigits(rounded.integer)}.${rounded.fraction}`;
}

export function adaptiveDecimal(value: string | number | null | undefined): string {
  const parts = parseParts(value);
  if (!parts) return '—';
  const rounded = roundParts(
    parts.whole,
    parts.fraction,
    adaptivePlaces(parts.whole, parts.fraction),
  );
  const fraction = rounded.fraction.replace(/0+$/, '');
  const sign = parts.sign === '-' && !rounded.zero ? '-' : '';
  return `${sign}${groupDigits(rounded.integer)}${fraction ? `.${fraction}` : ''}`;
}

export function usd(value: string | number | null | undefined): string {
  const formatted = decimal6(value);
  if (formatted === '—') return formatted;
  return formatted.startsWith('-') ? `-$${formatted.slice(1)}` : `$${formatted}`;
}

export function tokenUsd(value: string | number | null | undefined): string {
  const formatted = adaptiveDecimal(value);
  if (formatted === '—') return formatted;
  return formatted.startsWith('-') ? `-$${formatted.slice(1)}` : `$${formatted}`;
}

/**
 * 格式化链上原生币官方单价：复用 tokenUsd，空值、非有限数或 <= 0 一律返回「—」，绝不显示为 $0。
 */
export function officialPriceUsd(value: string | number | null | undefined): string {
  if (value == null) return '—';
  const text = String(value).trim();
  if (!text) return '—';
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || numeric <= 0) return '—';
  const formatted = tokenUsd(text);
  return formatted === '$0' ? '—' : formatted;
}

export function compactUsd(value: number | string | null | undefined): string {
  if (value == null) return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return tokenUsd(value);
}

export function tokenPercent(value: number | null | undefined, signed = true): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${signed && value > 0 ? '+' : ''}${adaptiveDecimal(value)}%`;
}

export function shortAddress(address: string | null | undefined): string {
  if (!address) return '—';
  const clean = address.trim();
  return clean.length <= 12 ? clean : `${clean.slice(0, 6)}...${clean.slice(-4)}`;
}

const unsafeMarkup = /<|>|onerror|javascript:|import\s*\(/i;

export function safeTokenLabel(value: string | null | undefined, fallback = 'TOKEN'): string {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 48 || unsafeMarkup.test(text)) return fallback;
  return text;
}

export function formatRelativeTime(iso: string | null | undefined, unknownLabel = '—'): string {
  if (!iso) return unknownLabel;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return unknownLabel;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h`;
  return iso.slice(0, 10);
}
