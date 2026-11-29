export function chainFromId(value?: string | null): 'bsc' | 'solana' | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'bsc' || normalized === 'bnb' || normalized === '56') return 'bsc';
  if (
    normalized === 'solana' ||
    normalized === 'sol' ||
    normalized === 'ct_501' ||
    normalized === '501'
  ) {
    return 'solana';
  }
  return null;
}
