import { z } from 'zod';

/** What every script provider must return. */
export const scriptSchema = z.object({
  title: z.string().min(3).max(100),
  description: z.string().max(2000),
  hashtags: z.array(z.string()).max(15),
  scenes: z
    .array(
      z.object({
        narration: z.string().min(2).max(400),
        visualQuery: z.string().min(2).max(80),
      }),
    )
    .min(1)
    .max(12),
});

export type GeneratedScript = z.infer<typeof scriptSchema>;

/** Tidy LLM output: strip "#" from tags, collapse whitespace, trim the title. */
export function normalizeScript(s: GeneratedScript): GeneratedScript {
  const clean = (t: string) => t.replace(/\s+/g, ' ').trim();
  return {
    title: clean(s.title).replace(/^["']|["']$/g, '').slice(0, 100),
    description: s.description.trim(),
    hashtags: [...new Set(s.hashtags.map((h) => h.replace(/^#+/, '').replace(/\s+/g, '').toLowerCase()).filter(Boolean))].slice(0, 10),
    scenes: s.scenes
      .map((sc) => ({ narration: clean(sc.narration), visualQuery: clean(sc.visualQuery) }))
      .filter((sc) => sc.narration.length > 0),
  };
}

export const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
