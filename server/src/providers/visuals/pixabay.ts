import { config } from '../../config.js';
import type { StockClip } from './types.js';

interface PixabayRendition {
  url: string;
  width: number;
  height: number;
  size: number;
}

interface PixabayHit {
  id: number;
  pageURL: string;
  duration: number;
  user: string;
  videos: Partial<Record<'large' | 'medium' | 'small' | 'tiny', PixabayRendition>>;
}

/** Rendition closest to 1920 on the long side, skipping tiny ones and empty entries. */
export function pickRendition(videos: PixabayHit['videos']): PixabayRendition | undefined {
  const all = Object.values(videos).filter((v): v is PixabayRendition => !!v?.url && v.width > 0 && v.height > 0);
  const score = (v: PixabayRendition) => {
    const long = Math.max(v.width, v.height);
    return (long < 1280 ? 3000 : 0) + Math.abs(long - 1920);
  };
  return all.sort((a, b) => score(a) - score(b))[0];
}

/**
 * Pixabay has no orientation filter, so portrait clips are preferred among
 * the results; landscape ones are center-cropped to 9:16 at render time.
 */
export async function pixabayFind(query: string, minSec: number, exclude: Set<number>): Promise<StockClip | null> {
  const url = new URL('https://pixabay.com/api/videos/');
  url.searchParams.set('key', config.pixabayKey);
  url.searchParams.set('q', query.slice(0, 100));
  url.searchParams.set('per_page', '30');
  url.searchParams.set('safesearch', 'true');
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (res.status === 400 && /key/i.test(await res.clone().text())) throw new Error('Pixabay rejected the API key (check PIXABAY_API_KEY).');
  if (res.status === 429) throw new Error('Pixabay rate limit reached; try again in a minute.');
  if (!res.ok) throw new Error(`Pixabay search failed: HTTP ${res.status}`);
  const data = (await res.json()) as { hits?: PixabayHit[] };

  const candidates = (data.hits ?? [])
    .filter((h) => !exclude.has(h.id))
    .map((h) => ({ h, file: pickRendition(h.videos) }))
    .filter((c): c is { h: PixabayHit; file: PixabayRendition } => !!c.file);
  const portrait = (c: (typeof candidates)[number]) => c.file.height > c.file.width;
  const longEnough = (c: (typeof candidates)[number]) => c.h.duration >= minSec;
  const best =
    candidates.find((c) => portrait(c) && longEnough(c)) ??
    candidates.find(longEnough) ??
    candidates.find(portrait) ??
    candidates[0];
  if (!best) return null;
  return {
    provider: 'pixabay',
    id: best.h.id,
    pageUrl: best.h.pageURL,
    author: best.h.user,
    downloadUrl: best.file.url,
    durationSec: best.h.duration,
  };
}
