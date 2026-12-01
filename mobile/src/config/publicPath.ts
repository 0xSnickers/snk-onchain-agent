/** Public-path prefix for files under mobile/public. No trailing slash. */
export function publicBasePath(): string {
  const raw = process.env.EXPO_PUBLIC_BASE_URL ?? '';
  return raw.replace(/\/+$/, '');
}

/** Prefix an absolute public asset path (e.g. /fonts/fonts.css) for deploy baseUrl. */
export function publicAssetPath(absoluteFromRoot: string): string {
  const suffix = absoluteFromRoot.startsWith('/') ? absoluteFromRoot : `/${absoluteFromRoot}`;
  return `${publicBasePath()}${suffix}`;
}
