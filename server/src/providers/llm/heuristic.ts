import type { GeneratedScript } from './script-schema.js';

/**
 * No-LLM fallback for "script" mode: splits the user's own text into scenes
 * and derives stock-footage search terms from keywords. Lets the pipeline run
 * before Ollama is installed.
 */

const STOPWORDS = new Set(
  `a an the and or but if then so of to in on at by for with from up down out over under about into than too very
  is are was were be been being am do does did have has had i you he she it we they me him her us them my your his
  its our their this that these those what which who whom whose when where why how all any both each few more most
  other some such no nor not only own same can will just should now also get got make made let lets like really
  one two three thing things way ever never always every here there yes because while just even still
  follow subscribe comment share save instead rest part lot lots much many something everything anything
  people someone really actually today`.split(/\s+/),
);

export function keywords(text: string, max = 3): string[] {
  const counts = new Map<string, number>();
  for (const raw of text.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? []) {
    const w = raw.replace(/'s$/, '');
    if (STOPWORDS.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1 + w.length / 20);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w);
}

export function splitSentences(text: string): string[] {
  return (text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*["')\]]*/g) ?? [])
    .map((s) => s.trim())
    .filter((s) => /[a-z0-9]/i.test(s));
}

/** Group sentences into scenes of roughly `targetWords` words. */
export function groupIntoScenes(sentences: string[], targetWords: number): string[] {
  const scenes: string[] = [];
  let current: string[] = [];
  let words = 0;
  for (const s of sentences) {
    const n = s.split(' ').length;
    if (current.length && words + n > targetWords * 1.3) {
      scenes.push(current.join(' '));
      current = [];
      words = 0;
    }
    current.push(s);
    words += n;
  }
  if (current.length) scenes.push(current.join(' '));
  return scenes;
}

export function heuristicScript(text: string, sceneTarget: number): GeneratedScript {
  const sentences = splitSentences(text);
  if (!sentences.length) throw new Error('The script is empty.');
  const totalWords = sentences.join(' ').split(' ').length;
  const scenes = groupIntoScenes(sentences, Math.max(8, Math.ceil(totalWords / sceneTarget)));
  const topWords = keywords(text, 6);
  const first = sentences[0]!;
  return {
    title: first.length > 70 ? `${first.slice(0, 67).trim()}...` : first,
    description: sentences.slice(0, 2).join(' '),
    hashtags: [...topWords.slice(0, 4), 'shorts'],
    scenes: scenes.map((narration) => ({
      narration,
      visualQuery: (keywords(narration, 2).join(' ') || topWords.slice(0, 2).join(' ') || 'abstract background'),
    })),
  };
}
