import type { ReelInput, ReelOptions } from '../../../shared/types.js';
import { config } from '../config.js';
import { STYLE_PRESETS, sceneCount, wordBudget } from '../prompts/styles.js';
import { heuristicScript } from '../providers/llm/heuristic.js';
import { ollamaScript, ollamaStatus } from '../providers/llm/ollama.js';
import { normalizeScript, wordCount, type GeneratedScript } from '../providers/llm/script-schema.js';
import type { Stage } from './context.js';

/**
 * Prompts for the local model. In "script" mode pass the user's text already
 * split into `scenes`: the model only adds search words and post text.
 */
export function buildPrompts(
  input: ReelInput,
  options: Pick<ReelOptions, 'style' | 'lengthSec'>,
  scenes: string[] = [],
): { system: string; user: string } {
  const preset = STYLE_PRESETS[options.style];
  const words = wordBudget(options.lengthSec);
  const count = sceneCount(options.lengthSec);
  const system = [
    'You write voiceover scripts for vertical short-form videos (YouTube Shorts / Instagram Reels).',
    `Style: ${preset.label}. ${preset.tone}`,
    `The whole narration must be about ${words} words (it is read aloud in ~${options.lengthSec} seconds). Never exceed ${Math.round(words * 1.15)} words.`,
    `Split it into ${count} scenes (allowed: ${Math.max(1, count - 1)}-${count + 1}). The first scene is a strong hook.`,
    `Each scene's narration is 1-3 full sentences of about ${Math.round(words / count)} words. One-line scenes make the video too short.`,
    'For each scene give "visualQuery": 2-4 plain English words to search stock video footage that matches the scene (concrete, filmable things like "city night traffic" or "woman running beach"; no names, text or abstract ideas).',
    'Also give a catchy "title" (max 70 characters), a 1-2 sentence "description" for the post, and 3-6 relevant "hashtags" without the # sign.',
    'Narration is spoken text only: no emojis, no stage directions, no hashtags, no scene labels.',
    'Respond with JSON only.',
  ].join('\n');

  const user =
    input.mode === 'topic'
      ? `Write the script about this topic:\n${input.text}`
      : input.mode === 'prompt'
        ? `Follow these instructions to write the script:\n${input.text}`
        : [
            `My script is finished and already split into ${scenes.length} scenes. Return exactly ${scenes.length} scenes in the same order.`,
            'Copy each narration word-for-word; do not rewrite, shorten or add anything. Only add visualQuery, title, description and hashtags.',
            '',
            ...scenes.map((sc, i) => `Scene ${i + 1}: ${sc}`),
          ].join('\n');
  return { system, user };
}

/**
 * The user's own words always win in "script" mode: small models rewrite them
 * even when told not to. Take only search words (when the scenes line up) and
 * the post text from the model.
 */
export function mergeUserScript(own: GeneratedScript, model: GeneratedScript): GeneratedScript {
  const aligned = model.scenes.length === own.scenes.length;
  return {
    title: model.title || own.title,
    description: model.description || own.description,
    hashtags: model.hashtags.length ? model.hashtags : own.hashtags,
    scenes: own.scenes.map((sc, i) => ({
      narration: sc.narration,
      visualQuery: (aligned && model.scenes[i]?.visualQuery) || sc.visualQuery,
    })),
  };
}

function narrationWords(script: GeneratedScript): number {
  return wordCount(script.scenes.map((s) => s.narration).join(' '));
}

export const scriptStage: Stage = async (ctx) => {
  const { input, options } = ctx.reel;
  const status = await ollamaStatus();
  let script: GeneratedScript;

  const sceneTarget = Math.max(3, Math.round(options.lengthSec / 7));

  if (status.running && status.modelPulled && input.mode === 'script') {
    await ctx.progress('Splitting your script and choosing footage with the local AI model…');
    const own = heuristicScript(input.text, sceneTarget);
    const { system, user } = buildPrompts(input, options, own.scenes.map((s) => s.narration));
    script = mergeUserScript(own, normalizeScript(await ollamaScript(system, user)));
  } else if (status.running && status.modelPulled) {
    await ctx.progress('Writing script with the local AI model…');
    const { system, user } = buildPrompts(input, options);
    script = normalizeScript(await ollamaScript(system, user));
    const budget = wordBudget(options.lengthSec);
    const words = narrationWords(script);
    // Small local models often miss the length: one corrective retry, keep whichever lands closer.
    if (words > budget * 1.3 || words < budget * 0.7) {
      const tooLong = words > budget;
      await ctx.progress(`Script came out too ${tooLong ? 'long' : 'short'}, asking for another…`);
      const hint = tooLong
        ? `Your previous attempt had ${words} words. Stay under ${budget} words.`
        : `Your previous attempt had only ${words} words, far too short. Write about ${budget} words in total: make every scene's narration longer, around ${Math.round(budget / script.scenes.length)} words each.`;
      const retry = normalizeScript(await ollamaScript(system, `${user}\n\n${hint}`));
      if (Math.abs(narrationWords(retry) - budget) < Math.abs(words - budget)) script = retry;
    }
  } else if (input.mode === 'script') {
    await ctx.progress('Splitting your script into scenes (Ollama not available)…');
    script = heuristicScript(input.text, sceneTarget);
  } else {
    throw new Error(
      status.running
        ? `The Ollama model "${config.ollamaModel}" is not downloaded yet. Run: ollama pull ${config.ollamaModel}`
        : 'Topic and prompt mode need Ollama running (https://ollama.com). Or switch to "My script" mode.',
    );
  }

  ctx.reel.script = { ...script, scenes: script.scenes.map((s) => ({ ...s })) };
  await ctx.save();
};
