import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { ClipSource, Scene } from '../../../shared/types.js';
import { excludeKey, visualSources } from '../providers/visuals/index.js';
import type { Stage, StageContext } from './context.js';
import { SCENE_GAP_SEC } from './timeline.js';

const fileMissing = (ctx: StageContext, clip: ClipSource) => !!clip.file && !existsSync(ctx.paths.abs(clip.file));

/**
 * A scene keeps its visual unless the user asked for a new one or changed the
 * search terms. Uploaded clips stay until replaced on purpose.
 */
export function needsNewClip(ctx: StageContext, scene: Scene, i: number): boolean {
  if (ctx.forced && (ctx.sceneIndex === undefined || ctx.sceneIndex === i)) return true;
  const clip = scene.clip;
  if (!clip) return true;
  if (clip.provider === 'upload') return fileMissing(ctx, clip);
  return clip.query !== scene.visualQuery || fileMissing(ctx, clip);
}

/** Delete files in clips/ that no scene points to any more. */
export async function removeUnusedClips(ctx: StageContext): Promise<void> {
  const used = new Set((ctx.reel.script?.scenes ?? []).flatMap((s) => (s.clip?.file ? [path.basename(s.clip.file)] : [])));
  for (const f of await fs.readdir(ctx.paths.clipsDir).catch(() => [] as string[])) {
    if (!used.has(f)) await fs.rm(path.join(ctx.paths.clipsDir, f), { force: true });
  }
}

export const visualsStage: Stage = async (ctx) => {
  const script = ctx.reel.script;
  if (!script) throw new Error('No script yet.');
  await fs.mkdir(ctx.paths.clipsDir, { recursive: true });
  const sources = await visualSources();
  const down = new Set<string>();

  for (const [i, scene] of script.scenes.entries()) {
    if (!needsNewClip(ctx, scene, i)) continue;
    await ctx.progress(`Finding visuals ${i + 1}/${script.scenes.length}: "${scene.visualQuery}"`);
    // never repeat a visual within the reel, and never pick the one being replaced
    const exclude = new Set(script.scenes.flatMap((s) => (s.clip?.id ? [excludeKey(s.clip.provider, s.clip.id)] : [])));
    // unique name per fetch so the browser never shows a cached older file
    const base = `scene-${i}-${Date.now().toString(36)}`;
    let clip: ClipSource = { provider: 'generated', kind: 'none', query: scene.visualQuery };

    for (const source of sources) {
      if (down.has(source.name)) continue;
      try {
        const found = await source.fetch({
          query: scene.visualQuery,
          minSec: (scene.audioSec ?? 5) + SCENE_GAP_SEC,
          exclude,
          outBase: path.join(ctx.paths.clipsDir, base),
        });
        if (!found) continue;
        clip = {
          provider: found.provider,
          kind: found.kind,
          file: `clips/${base}.${found.ext}`,
          query: scene.visualQuery,
          id: found.id,
          pageUrl: found.pageUrl,
          author: found.author,
          attribution: found.attribution,
        };
        break;
      } catch (err) {
        down.add(source.name);
        ctx.warn(`${source.name} unavailable (${err instanceof Error ? err.message : err}); tried the next source.`);
      }
    }
    if (clip.kind === 'none') ctx.warn(`No visual found for "${scene.visualQuery}" (scene ${i + 1}): used an animated background. Try other search words or upload a clip.`);
    scene.clip = clip;
    await ctx.save();
  }
  await removeUnusedClips(ctx);
};
