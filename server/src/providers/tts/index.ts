import type { Choice } from '../../../../shared/types.js';
import { KOKORO_VOICES, kokoroSynthesize } from './kokoro.js';
import { sapiSynthesize } from './sapi.js';

export const DEFAULT_VOICE = 'kokoro:af_heart';

export function voiceChoices(): Choice[] {
  const voices = Object.entries(KOKORO_VOICES).map(([id, label]) => ({ id: `kokoro:${id}`, label }));
  if (process.platform === 'win32') voices.push({ id: 'sapi:default', label: 'Windows system voice (fallback)' });
  return voices;
}

export function isKnownVoice(id: string): boolean {
  return voiceChoices().some((v) => v.id === id);
}

/** Speak `text` into a WAV file using the voice id ("kokoro:<name>" or "sapi:default"); speed 1 = normal. */
export async function synthesize(voiceId: string, text: string, outFile: string, speed = 1): Promise<void> {
  const [engine, name] = voiceId.split(':');
  if (engine === 'kokoro' && name) return kokoroSynthesize(name, text, outFile, speed);
  if (engine === 'sapi') return sapiSynthesize(text, outFile, speed);
  throw new Error(`Unknown voice: ${voiceId}`);
}
