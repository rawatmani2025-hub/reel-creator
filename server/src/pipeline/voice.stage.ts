import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { probeDuration } from '../providers/ffmpeg.js';
import { synthesize } from '../providers/tts/index.js';
import type { Stage } from './context.js';
import { SCENE_GAP_SEC } from './timeline.js';

/** What a scene's audio depends on: same key = the recording can be reused. */
export const audioKey = (voice: string, speed: number, narration: string) => `${voice}|${speed}|${narration}`;

/** Audio is named by its key, so it follows its scene when scenes are reordered. */
export const audioFileFor = (key: string) => `audio/${createHash('sha1').update(key).digest('hex').slice(0, 12)}.wav`;

export const voiceStage: Stage = async (ctx) => {
  const script = ctx.reel.script;
  if (!script) throw new Error('No script yet.');
  const { voice, voiceSpeed } = ctx.reel.options;

  for (const [i, scene] of script.scenes.entries()) {
    const key = audioKey(voice, voiceSpeed, scene.narration);
    const rel = audioFileFor(key);
    const forced = ctx.forced && (ctx.sceneIndex === undefined || ctx.sceneIndex === i);
    if (!forced && scene.audioKey === key && scene.audioFile === rel && scene.audioSec !== undefined && existsSync(ctx.paths.abs(rel))) {
      continue; // unchanged
    }
    await ctx.progress(`Recording voiceover ${i + 1}/${script.scenes.length}…`);
    // re-ensure per scene: synthesis takes seconds and a temp-folder cleaner may remove the empty dir meanwhile
    await fs.mkdir(ctx.paths.audioDir, { recursive: true });
    await synthesize(voice, scene.narration, ctx.paths.abs(rel), voiceSpeed);
    scene.audioSec = await probeDuration(ctx.paths.abs(rel));
    scene.audioKey = key;
    scene.audioFile = rel;
    await ctx.save();
  }

  // drop recordings no scene uses any more
  const used = new Set(script.scenes.flatMap((s) => (s.audioFile ? [path.basename(s.audioFile)] : [])));
  for (const f of await fs.readdir(ctx.paths.audioDir).catch(() => [] as string[])) {
    if (!used.has(f)) await fs.rm(path.join(ctx.paths.audioDir, f), { force: true });
  }

  const total = script.scenes.reduce((s, sc) => s + (sc.audioSec ?? 0) + SCENE_GAP_SEC, 0);
  if (total > config.maxVideoSec) {
    ctx.warn(`Narration is ${total.toFixed(1)} s, so the video will be cut at ${config.maxVideoSec} s. Shorten the script or speed up the voice.`);
  }
};
