import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { config } from '../../config.js';
import { footageFiles, libraryFetch } from './library.js';
import { openverseFetch } from './openverse.js';
import { pexelsFind } from './pexels.js';
import { pixabayFind } from './pixabay.js';
import type { FetchedVisual, StockClip, StockProviderName, VisualRequest, VisualSource } from './types.js';

export type { FetchedVisual, VisualRequest, VisualSource } from './types.js';
export { excludeKey } from './types.js';

/** Pexels/Pixabay video, only if you have a key (both currently refuse new keys). */
export function stockProvider(): StockProviderName | null {
  if (config.pexelsKey) return 'pexels';
  if (config.pixabayKey) return 'pixabay';
  return null;
}

/** What fills a scene when your footage folder has no match. */
export function autoSourceLabel(): string {
  const stock = stockProvider();
  return stock === 'pexels' ? 'Pexels video' : stock === 'pixabay' ? 'Pixabay video' : 'Openverse images';
}

async function downloadClip(clip: StockClip, outFile: string): Promise<void> {
  const res = await fetch(clip.downloadUrl, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok || !res.body) throw new Error(`Clip download failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(outFile));
}

function stockSource(provider: StockProviderName): VisualSource {
  const find = provider === 'pexels' ? pexelsFind : pixabayFind;
  return {
    name: provider === 'pexels' ? 'Pexels' : 'Pixabay',
    async fetch(req: VisualRequest): Promise<FetchedVisual | null> {
      const used = new Set([...req.exclude].filter((k) => k.startsWith(`${provider}:`)).map((k) => Number(k.split(':')[1])));
      const clip = await find(req.query, req.minSec, used);
      if (!clip) return null;
      await downloadClip(clip, `${req.outBase}.mp4`);
      return { provider, kind: 'video', ext: 'mp4', id: String(clip.id), pageUrl: clip.pageUrl, author: clip.author };
    },
  };
}

/** Tried in order for each scene: your footage, stock video (if keyed), Openverse images. */
export async function visualSources(): Promise<VisualSource[]> {
  const sources: VisualSource[] = [];
  if ((await footageFiles()).length) sources.push({ name: 'Footage folder', fetch: libraryFetch });
  const stock = stockProvider();
  if (stock) sources.push(stockSource(stock));
  sources.push({ name: 'Openverse', fetch: openverseFetch });
  return sources;
}
