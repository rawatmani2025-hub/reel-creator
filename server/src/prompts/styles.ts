import type { Choice, ReelStyle } from '../../../shared/types.js';

export interface StylePreset {
  label: string;
  /** guidance appended to the LLM system prompt */
  tone: string;
  /** fallback gradient colours when no stock clip is used */
  gradient: [string, string];
}

export const STYLE_PRESETS: Record<ReelStyle, StylePreset> = {
  informative: {
    label: 'Informative / explainer',
    tone: 'Clear, factual and punchy. Open with a surprising fact or question. One idea per scene. End with a one-line takeaway.',
    gradient: ['0x0f172a', '0x1d4ed8'],
  },
  motivational: {
    label: 'Motivational',
    tone: 'Energetic and emotional, short powerful sentences, second person ("you"). Build up and end with a call to action.',
    gradient: ['0x1c0a00', '0xc2410c'],
  },
  story: {
    label: 'Storytelling',
    tone: 'Narrative with a hook, a tension point and a payoff. Vivid but simple language, past tense.',
    gradient: ['0x1e1b4b', '0x7c3aed'],
  },
  listicle: {
    label: 'Top-N list',
    tone: 'A numbered list ("Number 3: ..."). Hook scene first, then one item per scene, quick closing line.',
    gradient: ['0x052e16', '0x15803d'],
  },
};

export const styleChoices = (): Choice[] =>
  (Object.keys(STYLE_PRESETS) as ReelStyle[]).map((id) => ({ id, label: STYLE_PRESETS[id].label }));

/** About 2.5 spoken words per second, minus room for the small pauses between scenes. */
export function wordBudget(lengthSec: number): number {
  return Math.round(lengthSec * 2.4);
}

export function sceneCount(lengthSec: number): number {
  return Math.min(8, Math.max(3, Math.round(lengthSec / 7)));
}
