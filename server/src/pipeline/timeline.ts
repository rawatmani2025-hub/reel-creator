import type { Scene } from '../../../shared/types.js';

/** Silence after each scene's narration, so sentences don't run into each other. */
export const SCENE_GAP_SEC = 0.25;

export interface TimelineEntry {
  start: number;
  /** full scene length on screen (narration + gap) */
  duration: number;
  audioSec: number;
}

export function buildTimeline(scenes: Scene[]): TimelineEntry[] {
  let t = 0;
  return scenes.map((s, i) => {
    if (s.audioSec === undefined) throw new Error(`Scene ${i + 1} has no voiceover yet.`);
    const entry = { start: t, duration: s.audioSec + SCENE_GAP_SEC, audioSec: s.audioSec };
    t += entry.duration;
    return entry;
  });
}

export const totalDuration = (tl: TimelineEntry[]) => tl.reduce((sum, e) => sum + e.duration, 0);
