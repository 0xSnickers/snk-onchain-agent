import { Linking, Platform, Share } from 'react-native';

export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}

export async function readClipboardText(): Promise<string | null> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      return await navigator.clipboard.readText();
    }
    return null;
  } catch {
    return null;
  }
}

export async function shareText(title: string, text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, text });
        return true;
      }
      return await copyText(text);
    }
    await Share.share({ title, message: text });
    return true;
  } catch {
    return false;
  }
}

export function exportCsvOnWeb(filename: string, csvContent: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof Blob === 'undefined') {
    return false;
  }
  try {
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function openExternalUrl(url: string): Promise<boolean> {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

export function explorerTxUrl(chainId: string, txHash: string): string {
  const normalized = chainId.toLowerCase();
  if (normalized.includes('sol')) {
    return `https://solscan.io/tx/${encodeURIComponent(txHash)}`;
  }
  return `https://bscscan.com/tx/${encodeURIComponent(txHash)}`;
}
