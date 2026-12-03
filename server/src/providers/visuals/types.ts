import type { ClipProvider } from '../../../../shared/types.js';

export type StockProviderName = 'pexels' | 'pixabay';

/** A stock video found by search (Pexels / Pixabay), before download. */
export interface StockClip {
  provider: StockProviderName;
  id: number;
  pageUrl: string;
  author: string;
  downloadUrl: string;
  durationSec: number;
}

export interface VisualRequest {
  query: string;
  /** scene length: videos at least this long are preferred */
  minSec: number;
  /** "provider:id" keys already used in this reel (or being replaced) */
  exclude: Set<string>;
  /** absolute path without extension; the source appends its own */
  outBase: string;
}

/** A visual that has been found and saved to `outBase + '.' + ext`. */
export interface FetchedVisual {
  provider: Exclude<ClipProvider, 'upload' | 'generated'>;
  kind: 'video' | 'image';
  ext: string;
  id: string;
  pageUrl?: string;
  author?: string;
  attribution?: string;
}

export interface VisualSource {
  name: string;
  fetch(req: VisualRequest): Promise<FetchedVisual | null>;
}

export const excludeKey = (provider: string, id: string | number) => `${provider}:${id}`;
