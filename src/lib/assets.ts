/** Question images still live on the old website's server. */
export function assetUrl(path: string | null | undefined): string | null {
  const p = String(path ?? '').trim();
  if (!p) return null;
  if (/^https?:\/\//i.test(p) || p.startsWith('data:')) return p;
  const base = (process.env.LEGACY_SITE_URL || '').replace(/\/$/, '');
  return base ? `${base}/${p.replace(/^\//, '')}` : `/${p.replace(/^\//, '')}`;
}
