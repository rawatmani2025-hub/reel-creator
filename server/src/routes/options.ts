import { Router } from 'express';
import type { OptionsResponse } from '../../../shared/types.js';
import { config } from '../config.js';
import { styleChoices } from '../prompts/styles.js';
import { musicChoices } from '../providers/music.js';
import { ollamaStatus } from '../providers/llm/ollama.js';
import { voiceChoices } from '../providers/tts/index.js';
import { autoSourceLabel } from '../providers/visuals/index.js';
import { footageFiles } from '../providers/visuals/library.js';

export const optionsRouter = Router();

optionsRouter.get('/', async (_req, res) => {
  const llm = await ollamaStatus();
  const body: OptionsResponse = {
    styles: styleChoices(),
    lengths: [15, 30, 45, 60],
    voices: voiceChoices(),
    music: await musicChoices(),
    capabilities: {
      llm: llm.running && llm.modelPulled,
      llmModel: config.ollamaModel,
      stock: autoSourceLabel(),
      footageCount: (await footageFiles()).length,
    },
  };
  res.json(body);
});
