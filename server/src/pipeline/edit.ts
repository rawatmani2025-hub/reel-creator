import {
  STAGES,
  STYLE_CAPTIONS,
  type CaptionOptions,
  type CreateOptions,
  type Reel,
  type ReelOptions,
  type ReelPatch,
  type Scene,
  type StageName,
} from '../../../shared/types.js';
import { keywords } from '../providers/llm/heuristic.js';

export const DEFAULT_MUSIC_VOLUME = 0.3;

/** Fill in everything the create page doesn't ask for (also upgrades reels saved by older versions). */
export function withDefaults(options: CreateOptions & Partial<ReelOptions>): ReelOptions {
  return {
    ...options,
    voiceSpeed: options.voiceSpeed ?? 1,
    musicVolume: options.musicVolume ?? DEFAULT_MUSIC_VOLUME,
    captions: { ...STYLE_CAPTIONS[options.style], ...options.captions },
  };
}

/** The earlier of two steps (undefined = nothing to redo). */
export function earliest(a: StageName | undefined, b: StageName | undefined): StageName | undefined {
  if (!a) return b;
  if (!b) return a;
  return STAGES.indexOf(a) <= STAGES.indexOf(b) ? a : b;
}

const searchWords = (narration: string) => keywords(narration, 2).join(' ') || 'abstract background';

/**
 * Apply an edit to a reel in place and record the earliest step it invalidates
 * in `reel.staleFrom`. Inputs must already be validated.
 */
export function applyPatch(reel: Reel, patch: ReelPatch): void {
  let stale: StageName | undefined;
  const s = reel.script;

  if (s) {
    if (patch.title !== undefined) s.title = patch.title;
    if (patch.description !== undefined) s.description = patch.description;
    if (patch.hashtags !== undefined) {
      s.hashtags = patch.hashtags.map((h) => h.replace(/^#+/, '').replace(/\s+/g, '')).filter(Boolean);
    }
  }

  if (s && patch.scenes) {
    const old = s.scenes;
    const used = new Set<number>();
    const next: Scene[] = patch.scenes.map((p, i) => {
      const narration = p.narration.trim();
      const visualQuery = p.visualQuery.trim() || searchWords(narration);
      const base = p.from !== undefined && !used.has(p.from) ? old[p.from] : undefined;
      if (base) used.add(p.from!);
      // the step order: new or moved scenes need audio and a visual, edits only their own part
      if (!base || p.from !== i) stale = earliest(stale, 'voice');
      if (!base || base.narration !== narration) stale = earliest(stale, 'voice');
      if (!base || base.visualQuery !== visualQuery) stale = earliest(stale, 'visuals');
      const scene: Scene = base ? { ...base, narration, visualQuery } : { narration, visualQuery };
      if (p.useBackground && scene.clip?.kind !== 'none') {
        scene.clip = { provider: 'generated', kind: 'none', query: visualQuery };
        stale = earliest(stale, 'render');
      }
      return scene;
    });
    if (next.length !== old.length) stale = earliest(stale, 'voice');
    s.scenes = next;
  }

  const o = patch.options;
  if (o) {
    const cur = reel.options;
    if (o.voice !== undefined && o.voice !== cur.voice) stale = earliest(stale, 'voice');
    if (o.voiceSpeed !== undefined && o.voiceSpeed !== cur.voiceSpeed) stale = earliest(stale, 'voice');
    if (o.style !== undefined && o.style !== cur.style) {
      stale = earliest(stale, 'captions');
      // a new style brings its own caption look unless captions are set in the same edit
      if (!o.captions) reel.options.captions = { ...STYLE_CAPTIONS[o.style] };
    }
    const capKeys = Object.keys(STYLE_CAPTIONS.informative) as (keyof CaptionOptions)[];
    if (o.captions && capKeys.some((k) => o.captions![k] !== cur.captions[k])) stale = earliest(stale, 'captions');
    if (o.music !== undefined && o.music !== cur.music) stale = earliest(stale, 'render');
    if (o.musicVolume !== undefined && o.musicVolume !== cur.musicVolume) stale = earliest(stale, 'render');
    const { captions, ...rest } = o;
    reel.options = { ...reel.options, ...rest, ...(captions ? { captions: { ...captions } } : {}) };
  }

  // kept even before the first render: a retry of a failed step then also starts early enough
  reel.staleFrom = earliest(reel.staleFrom, stale);
}
