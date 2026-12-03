import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_DIR = path.resolve(here, '..');
export const ROOT_DIR = path.resolve(SERVER_DIR, '..');

dotenv.config({ path: path.join(SERVER_DIR, '.env'), quiet: true });

export const config = {
  port: Number(process.env.PORT ?? 3000),
  dataDir: path.resolve(process.env.DATA_DIR ?? path.join(ROOT_DIR, 'data')),
  musicDir: path.join(SERVER_DIR, 'assets', 'music'),
  footageDir: path.join(SERVER_DIR, 'assets', 'footage'),
  pexelsKey: process.env.PEXELS_API_KEY?.trim() ?? '',
  pixabayKey: process.env.PIXABAY_API_KEY?.trim() ?? '',
  ollamaHost: (process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434').replace(/\/$/, ''),
  ollamaModel: process.env.OLLAMA_MODEL ?? 'qwen2.5:3b',
  /** hard cap so the output always qualifies as a Short / Reel */
  maxVideoSec: 59.5,
};
