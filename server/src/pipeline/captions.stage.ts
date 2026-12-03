import { promises as fs } from 'node:fs';
import type { CaptionOptions, Scene } from '../../../shared/types.js';
import type { Stage } from './context.js';
import { buildTimeline, type TimelineEntry } from './timeline.js';

export interface TimedWord {
  word: string;
  start: number;
  end: number;
}

/**
 * Spread a scene's words over its narration time, weighting each word by its
 * length (+ a little extra after punctuation, where the voice pauses).
 */
export function timeWords(narration: string, start: number, audioSec: number): TimedWord[] {
  const words = narration.split(/\s+/).filter(Boolean);
  const weights = words.map((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2 + (/[.,!?;:]$/.test(w) ? 3 : 0));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let t = start;
  return words.map((word, i) => {
    const dur = (weights[i]! / total) * audioSec;
    const tw = { word, start: t, end: t + dur };
    t += dur;
    return tw;
  });
}

/** Group words into on-screen chunks of up to `max` words, breaking after punctuation. */
export function chunkWords(words: TimedWord[], max = 3): TimedWord[][] {
  const chunks: TimedWord[][] = [];
  let cur: TimedWord[] = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= max || /[.,!?;:]$/.test(w.word)) {
      chunks.push(cur);
      cur = [];
    }
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

export function assTime(sec: number): string {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

/** Braces and backslashes are ASS override syntax: neutralise them in spoken text. */
const escapeAss = (t: string) => t.replace(/\\/g, '/').replace(/\{/g, '(').replace(/\}/g, ')');

/** "#RRGGBB" to ASS colour override "&HBBGGRR&". */
export function assColor(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return '&H00D7FF&';
  return `&H${m[3]}${m[2]}${m[1]}&`.toUpperCase();
}

const FONT_SIZE = { small: 80, medium: 100, large: 124 } as const;

/** ASS alignment (numpad layout) and vertical margin; "bottom" stays clear of the platforms' buttons and caption text. */
const PLACEMENT = { top: [8, 330], middle: [5, 0], bottom: [2, 560] } as const;

export function buildAss(scenes: Scene[], timeline: TimelineEntry[], opts: CaptionOptions): string {
  const [align, marginV] = PLACEMENT[opts.position];
  const highlight = assColor(opts.highlight);
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Arial Black,${FONT_SIZE[opts.size]},&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,-1,0,0,0,100,100,0,0,1,7,3,${align},90,90,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const lines: string[] = [];
  if (!opts.enabled) return [...header, ''].join('\n');
  scenes.forEach((scene, i) => {
    const tl = timeline[i]!;
    const words = timeWords(scene.narration, tl.start, tl.audioSec);
    for (const chunk of chunkWords(words, opts.wordsPerLine)) {
      const chunkEnd = chunk[chunk.length - 1]!.end;
      chunk.forEach((active, k) => {
        const text = chunk
          .map((w) => {
            const t = escapeAss(opts.uppercase ? w.word.toUpperCase() : w.word);
            return w === active ? `{\\c${highlight}}${t}{\\c&HFFFFFF&}` : t;
          })
          .join(' ');
        const end = k === chunk.length - 1 ? chunkEnd : chunk[k + 1]!.start;
        // pop-in on the first word of each chunk
        const fx = k === 0 ? '{\\fscx85\\fscy85\\t(0,90,\\fscx100\\fscy100)}' : '';
        lines.push(`Dialogue: 0,${assTime(active.start)},${assTime(end)},Default,,0,0,0,,${fx}${text}`);
      });
    }
  });
  return [...header, ...lines, ''].join('\n');
}

export const captionsStage: Stage = async (ctx) => {
  const script = ctx.reel.script;
  if (!script) throw new Error('No script yet.');
  const timeline = buildTimeline(script.scenes);
  const ass = buildAss(script.scenes, timeline, ctx.reel.options.captions);
  await fs.writeFile(ctx.paths.captions, ass, 'utf8');
};
