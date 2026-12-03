import { promises as fs } from 'node:fs';
import { Worker } from 'node:worker_threads';
import type { KokoroRequest, KokoroResponse } from './kokoro.worker.js';

export const KOKORO_VOICES: Record<string, string> = {
  af_heart: 'Heart (US female)',
  af_bella: 'Bella (US female)',
  af_nicole: 'Nicole (US female, soft)',
  af_sarah: 'Sarah (US female)',
  am_michael: 'Michael (US male)',
  am_fenrir: 'Fenrir (US male, deep)',
  am_puck: 'Puck (US male, upbeat)',
  bf_emma: 'Emma (UK female)',
  bm_george: 'George (UK male)',
  bm_fable: 'Fable (UK male)',
};

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (wav: ArrayBuffer) => void; reject: (e: Error) => void }>();

/** One long-lived worker holds the ~90 MB model (downloaded from Hugging Face on first use, then cached). */
function getWorker(): Worker {
  if (worker) return worker;
  // Under tsx the worker inherits its TypeScript loader through execArgv.
  const w = new Worker(new URL('./kokoro.worker.ts', import.meta.url));
  w.on('message', (msg: KokoroResponse) => {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (!pending.size) w.unref(); // idle: don't keep scripts (doctor/smoke) alive
    if ('error' in msg) p.reject(new Error(`Kokoro voice failed: ${msg.error}`));
    else p.resolve(msg.wav);
  });
  const fail = (err: Error) => {
    for (const p of pending.values()) p.reject(new Error(`Kokoro voice worker stopped: ${err.message}`));
    pending.clear();
    worker = null;
  };
  w.on('error', fail);
  w.on('exit', (code) => fail(new Error(`exit code ${code}`)));
  worker = w;
  return w;
}

export async function kokoroSynthesize(voice: string, text: string, outFile: string, speed = 1): Promise<void> {
  if (!(voice in KOKORO_VOICES)) throw new Error(`Unknown Kokoro voice: ${voice}`);
  const id = ++nextId;
  const wav = await new Promise<ArrayBuffer>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const w = getWorker();
    w.ref(); // busy: keep the process alive until the audio arrives
    // Kokoro's own pace is a touch slow for short-form video, hence the 1.05 base
    w.postMessage({ id, voice, text, speed: 1.05 * speed } satisfies KokoroRequest);
  });
  await fs.writeFile(outFile, Buffer.from(wav));
}
