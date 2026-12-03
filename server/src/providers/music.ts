import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Choice } from '../../../shared/types.js';
import { config } from '../config.js';

const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg']);

/** Music tracks are whatever audio files you drop into server/assets/music. */
export async function musicChoices(): Promise<Choice[]> {
  await fs.mkdir(config.musicDir, { recursive: true });
  const files = await fs.readdir(config.musicDir);
  return files
    .filter((f) => AUDIO_EXT.has(path.extname(f).toLowerCase()))
    .sort()
    .map((f) => ({ id: f, label: path.parse(f).name.replace(/[-_]+/g, ' ') }));
}

/** Absolute path of a music track, or null if it isn't one of the listed files. */
export async function musicPath(id: string | null): Promise<string | null> {
  if (!id) return null;
  const known = await musicChoices();
  return known.some((c) => c.id === id) ? path.join(config.musicDir, id) : null;
}
