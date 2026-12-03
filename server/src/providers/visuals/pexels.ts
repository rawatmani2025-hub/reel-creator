import { config } from '../../config.js';
import type { StockClip } from './types.js';

interface PexelsFile {
  id: number;
  quality: string | null;
  file_type: string;
  width: number;
  height: number;
  link: string;
}

interface PexelsVideo {
  id: number;
  url: string;
  duration: number;
  user: { name: string };
  video_files: PexelsFile[];
}

/** Best mp4 rendition for a 1080x1920 frame: portrait, height near 1920, not huge. */
export function pickFile(files: PexelsFile[]): PexelsFile | undefined {
  const mp4 = files.filter((f) => f.file_type === 'video/mp4' && f.width && f.height);
  const score = (f: PexelsFile) => {
    const portrait = f.height > f.width ? 0 : 5000;
    const h = Math.max(f.height, f.width);
    const tooSmall = h < 1280 ? 3000 : 0;
    return portrait + tooSmall + Math.abs(h - 1920);
  };
  return mp4.sort((a, b) => score(a) - score(b))[0];
}

/**
 * Search portrait clips for a scene. Prefers clips at least `minSec` long and
 * skips ids in `exclude` (used for "new clip" and to avoid repeats in a reel).
 */
export async function pexelsFind(query: string, minSec: number, exclude: Set<number>): Promise<StockClip | null> {
  const url = new URL('https://api.pexels.com/videos/search');
  url.searchParams.set('query', query);
  url.searchParams.set('orientation', 'portrait');
  url.searchParams.set('per_page', '20');
  const res = await fetch(url, { headers: { Authorization: config.pexelsKey }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 401 || res.status === 403) throw new Error('Pexels rejected the API key (check PEXELS_API_KEY).');
  if (!res.ok) throw new Error(`Pexels search failed: HTTP ${res.status}`);
  const data = (await res.json()) as { videos?: PexelsVideo[] };
  const candidates = (data.videos ?? [])
    .filter((v) => !exclude.has(v.id))
    .map((v) => ({ v, file: pickFile(v.video_files) }))
    .filter((c): c is { v: PexelsVideo; file: PexelsFile } => !!c.file);
  // long-enough clips first, keep Pexels' relevance order otherwise
  const best = candidates.find((c) => c.v.duration >= minSec) ?? candidates[0];
  if (!best) return null;
  return {
    provider: 'pexels',
    id: best.v.id,
    pageUrl: best.v.url,
    author: best.v.user.name,
    downloadUrl: best.file.link,
    durationSec: best.v.duration,
  };
}

