import { z } from 'zod';
import { config } from '../../config.js';
import { scriptSchema, type GeneratedScript } from './script-schema.js';

const jsonSchema = z.toJSONSchema(scriptSchema);

export interface OllamaStatus {
  running: boolean;
  modelPulled: boolean;
}

export async function ollamaStatus(): Promise<OllamaStatus> {
  try {
    const res = await fetch(`${config.ollamaHost}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return { running: false, modelPulled: false };
    const data = (await res.json()) as { models?: { name: string }[] };
    const wanted = config.ollamaModel.includes(':') ? config.ollamaModel : `${config.ollamaModel}:latest`;
    return { running: true, modelPulled: !!data.models?.some((m) => m.name === wanted) };
  } catch {
    return { running: false, modelPulled: false };
  }
}

/** Ask the local model for a script; output is constrained to the JSON schema. */
export async function ollamaScript(system: string, user: string): Promise<GeneratedScript> {
  const res = await fetch(`${config.ollamaHost}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(5 * 60_000),
    body: JSON.stringify({
      model: config.ollamaModel,
      stream: false,
      format: jsonSchema,
      options: { temperature: 0.8 },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Ollama error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { message?: { content?: string } };
  const content = data.message?.content ?? '';
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('The model did not return valid JSON.');
  }
  return scriptSchema.parse(parsed);
}
