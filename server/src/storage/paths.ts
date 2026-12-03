import path from 'node:path';
import { config } from '../config.js';

const ID_RE = /^[a-z0-9-]{6,64}$/;

export function isValidId(id: string): boolean {
  return ID_RE.test(id);
}

export const reelsDir = () => path.join(config.dataDir, 'reels');

/** Absolute folder of one reel. Throws on ids that could escape the data folder. */
export function reelDir(id: string): string {
  if (!isValidId(id)) throw new Error(`Invalid reel id: ${id}`);
  return path.join(reelsDir(), id);
}

export const reelPaths = (id: string) => {
  const dir = reelDir(id);
  return {
    dir,
    json: path.join(dir, 'reel.json'),
    audioDir: path.join(dir, 'audio'),
    clipsDir: path.join(dir, 'clips'),
    workDir: path.join(dir, 'work'),
    /** absolute path of a file stored relative to the reel folder (e.g. a ClipSource.file) */
    abs: (rel: string) => path.join(dir, rel),
    captions: path.join(dir, 'captions.ass'),
    final: path.join(dir, 'final.mp4'),
    thumb: path.join(dir, 'thumb.jpg'),
  };
};
