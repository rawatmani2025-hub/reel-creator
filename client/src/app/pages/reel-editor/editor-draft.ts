import type { Reel, ReelOptions, ReelPatch } from '../../../../../shared/types';

/** One scene as edited in the browser. */
export interface SceneDraft {
  /** stable id for @for tracking; survives reordering */
  readonly key: string;
  readonly narration: string;
  readonly visualQuery: string;
  /** index of the saved scene this one continues (undefined = new scene) */
  readonly from?: number;
  readonly useBackground?: boolean;
}

/** Everything the editor tabs can change, saved in one PATCH. */
export interface EditorDraft {
  readonly title: string;
  readonly description: string;
  /** as typed: "#one #two" */
  readonly hashtags: string;
  readonly scenes: readonly SceneDraft[];
  readonly options: ReelOptions;
}

let newSceneCounter = 0;

export function newSceneDraft(): SceneDraft {
  return { key: `new-${++newSceneCounter}`, narration: '', visualQuery: '' };
}

export function draftFromReel(reel: Reel): EditorDraft {
  const s = reel.script;
  return {
    title: s?.title ?? '',
    description: s?.description ?? '',
    hashtags: (s?.hashtags ?? []).map((h) => `#${h}`).join(' '),
    scenes: (s?.scenes ?? []).map((sc, i) => ({
      key: `saved-${i}`,
      narration: sc.narration,
      visualQuery: sc.visualQuery,
      from: i,
    })),
    options: { ...reel.options, captions: { ...reel.options.captions } },
  };
}

export function parseHashtags(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((h) => h.replace(/^#+/, ''))
    .filter(Boolean);
}

export function patchFromDraft(d: EditorDraft, hasScript: boolean): ReelPatch {
  const patch: ReelPatch = { options: d.options };
  if (!hasScript) return patch;
  return {
    ...patch,
    title: d.title.trim(),
    description: d.description,
    hashtags: parseHashtags(d.hashtags),
    scenes: d.scenes.map((s) => ({
      narration: s.narration.trim(),
      visualQuery: s.visualQuery.trim(),
      ...(s.from !== undefined ? { from: s.from } : {}),
      ...(s.useBackground ? { useBackground: true } : {}),
    })),
  };
}

/** The parts of a draft that end up in the video (not title, caption or the target length). */
function videoParts(d: EditorDraft): string {
  const { lengthSec: _ignored, ...options } = d.options;
  const scenes = d.scenes.map((s) => [s.narration.trim(), s.visualQuery.trim(), s.from, !!s.useBackground]);
  return JSON.stringify([scenes, options]);
}

export function sameDraft(a: EditorDraft, b: EditorDraft): boolean {
  return JSON.stringify(patchFromDraft(a, true)) === JSON.stringify(patchFromDraft(b, true));
}

export function changesVideo(a: EditorDraft, b: EditorDraft): boolean {
  return videoParts(a) !== videoParts(b);
}

/** Rough spoken length: about 2.5 words per second at normal speed. */
export function estimateSeconds(text: string, speed: number): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return words / (2.5 * speed);
}
