import { promises as fs } from 'node:fs';
import type { FetchedVisual, VisualRequest } from './types.js';
import { excludeKey } from './types.js';

/**
 * Openverse (api.openverse.org): openly licensed images, no API key needed.
 * Only licenses that allow commercial use AND modification (we crop and animate):
 * CC0, Public Domain Mark, CC BY, CC BY-SA. BY/BY-SA need the credit line we store.
 */
const API = 'https://api.openverse.org/v1/images/';
const LICENSES = 'cc0,pdm,by,by-sa';
const USER_AGENT = 'ReelCreator/0.1 (local video tool)';
const MAX_BYTES = 25 * 1024 * 1024;
const IMAGE_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export interface OpenverseImage {
  id: string;
  title?: string | null;
  url: string;
  foreign_landing_url?: string | null;
  creator?: string | null;
  license: string;
  attribution?: string | null;
  width?: number | null;
  height?: number | null;
}

async function search(query: string, tallOnly: boolean): Promise<OpenverseImage[]> {
  const url = new URL(API);
  url.searchParams.set('q', query.slice(0, 200));
  url.searchParams.set('license', LICENSES);
  url.searchParams.set('page_size', '20');
  url.searchParams.set('mature', 'false');
  if (tallOnly) url.searchParams.set('aspect_ratio', 'tall');
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 429) throw new Error('Openverse rate limit reached; wait a few minutes and try again.');
  if (!res.ok) throw new Error(`Openverse search failed: HTTP ${res.status}`);
  return ((await res.json()) as { results?: OpenverseImage[] }).results ?? [];
}

/** Portrait first, then the tallest (fewest pixels to upscale to 1920). */
export function rankImages(images: OpenverseImage[], exclude: Set<string>): OpenverseImage[] {
  const score = (i: OpenverseImage) => {
    const w = i.width ?? 0;
    const h = i.height ?? 0;
    if (!w || !h) return 5000;
    return (h >= w ? 0 : 2000) + Math.max(0, 1920 - h);
  };
  const seen = new Set<string>();
  return images
    .filter((i) => i.url && !exclude.has(excludeKey('openverse', i.id)) && !seen.has(i.id) && seen.add(i.id))
    .sort((a, b) => score(a) - score(b));
}

async function download(img: OpenverseImage, outBase: string): Promise<string> {
  const res = await fetch(img.url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  const ext = IMAGE_EXT[type];
  if (!ext) throw new Error(`unsupported type ${type || 'unknown'}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('image too large');
  if (buf.length < 5_000) throw new Error('image too small');
  await fs.writeFile(`${outBase}.${ext}`, buf);
  return ext;
}

export async function openverseFetch(req: VisualRequest): Promise<FetchedVisual | null> {
  let images = rankImages(await search(req.query, true), req.exclude);
  if (images.length < 3) images = rankImages([...images, ...(await search(req.query, false))], req.exclude);
  // image hosts (Flickr, museums…) sometimes refuse a download: try the next few
  for (const img of images.slice(0, 4)) {
    try {
      const ext = await download(img, req.outBase);
      return {
        provider: 'openverse',
        kind: 'image',
        ext,
        id: img.id,
        pageUrl: img.foreign_landing_url ?? undefined,
        author: img.creator ?? undefined,
        attribution: img.license === 'cc0' || img.license === 'pdm' ? undefined : (img.attribution ?? undefined),
      };
    } catch {
      /* try the next image */
    }
  }
  return null;
}
