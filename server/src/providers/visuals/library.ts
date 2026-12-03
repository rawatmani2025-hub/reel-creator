import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from '../../config.js';
import type { FetchedVisual, VisualRequest } from './types.js';
import { excludeKey } from './types.js';

/**
 * Your own footage: files in server/assets/footage, matched to scenes by the
 * words in their file names (e.g. "city-night-traffic.mp4" matches "night city").
 */
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);
export const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const IGNORE = new Set(['the', 'and', 'with', 'for', 'from', 'stock', 'video', 'footage', 'pexels', 'pixabay', 'mixkit', 'coverr', 'free', 'hd', '4k', 'uhd']);

/** lowercase words of 3+ letters, crude singular ("waves" -> "wave") */
export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]{3,}/g) ?? [])
    .filter((w) => !IGNORE.has(w))
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

export async function footageFiles(): Promise<string[]> {
  await fs.mkdir(config.footageDir, { recursive: true });
  return (await fs.readdir(config.footageDir))
    .filter((f) => {
      const ext = path.extname(f).toLowerCase();
      return VIDEO_EXT.has(ext) || IMAGE_EXT.has(ext);
    })
    .sort();
}

/** Best-matching file name, or null if no file shares a word with the query. Videos win ties. */
export function matchFootage(query: string, files: string[], exclude: Set<string>): string | null {
  const want = new Set(tokens(query));
  let best: { file: string; score: number } | null = null;
  for (const file of files) {
    if (exclude.has(excludeKey('library', file))) continue;
    const have = new Set(tokens(path.parse(file).name));
    let score = 0;
    for (const w of want) if (have.has(w)) score += 10;
    if (!score) continue;
    if (VIDEO_EXT.has(path.extname(file).toLowerCase())) score += 1;
    if (!best || score > best.score) best = { file, score };
  }
  return best?.file ?? null;
}

export async function libraryFetch(req: VisualRequest): Promise<FetchedVisual | null> {
  const file = matchFootage(req.query, await footageFiles(), req.exclude);
  if (!file) return null;
  const extWithDot = path.extname(file).toLowerCase();
  const ext = extWithDot.slice(1);
  await fs.copyFile(path.join(config.footageDir, file), `${req.outBase}.${ext}`);
  return { provider: 'library', kind: VIDEO_EXT.has(extWithDot) ? 'video' : 'image', ext, id: file };
}
