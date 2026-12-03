/**
 * Runs Kokoro off the main thread: phonemizing and inference block for seconds,
 * which would otherwise freeze the API and the live progress stream.
 */
import { parentPort } from 'node:worker_threads';
import type { KokoroTTS } from 'kokoro-js';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export interface KokoroRequest {
  id: number;
  voice: string;
  text: string;
  speed: number;
}
export type KokoroResponse = { id: number; wav: ArrayBuffer } | { id: number; error: string };

let model: Promise<KokoroTTS> | null = null;
const load = () =>
  (model ??= import('kokoro-js').then(({ KokoroTTS }) => KokoroTTS.from_pretrained(MODEL_ID, { dtype: 'q8', device: 'cpu' })));

parentPort!.on('message', async ({ id, voice, text, speed }: KokoroRequest) => {
  try {
    const tts = await load();
    const audio = await tts.generate(text, { voice: voice as never, speed });
    const wav = audio.toWav();
    parentPort!.postMessage({ id, wav } satisfies KokoroResponse, [wav]);
  } catch (err) {
    model = null; // let the next request retry loading
    parentPort!.postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies KokoroResponse);
  }
});
