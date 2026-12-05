/// <reference types="vite/client" />

export function assetUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const clean = relPath.replace(/^\/+/, '');
  return `${base.endsWith('/') ? base : `${base}/`}${clean}`;
}
