import { existsSync, promises as fs } from 'node:fs';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { SPEED_RANGE, STAGES, type Reel } from '../../../shared/types.js';
import { applyPatch, withDefaults } from '../pipeline/edit.js';
import { enqueue, isBusy } from '../pipeline/job-runner.js';
import { probe } from '../providers/ffmpeg.js';
import { ollamaStatus } from '../providers/llm/ollama.js';
import { musicChoices } from '../providers/music.js';
import { DEFAULT_VOICE, isKnownVoice } from '../providers/tts/index.js';
import { isValidId, reelPaths } from '../storage/paths.js';
import { reelRepo } from '../storage/reel-repo.js';

export const reelsRouter = Router();

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const styleSchema = z.enum(['informative', 'motivational', 'story', 'listicle']);
const lengthSchema = z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]);

const createSchema = z.object({
  input: z.object({
    mode: z.enum(['topic', 'script', 'prompt']),
    text: z.string().trim().min(3, 'Please enter a bit more text.').max(5000),
  }),
  options: z.object({
    style: styleSchema,
    lengthSec: lengthSchema,
    voice: z.string().default(DEFAULT_VOICE),
    music: z.string().nullable().default(null),
  }),
});

const patchSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(2200).optional(),
  hashtags: z.array(z.string().trim().max(60)).max(30).optional(),
  scenes: z
    .array(
      z.object({
        narration: z.string().trim().min(1, 'A scene needs some narration.').max(400),
        visualQuery: z.string().trim().max(80),
        from: z.number().int().min(0).optional(),
        useBackground: z.boolean().optional(),
      }),
    )
    .min(1, 'Keep at least one scene.')
    .max(12, 'At most 12 scenes.')
    .optional(),
  options: z
    .object({
      style: styleSchema.optional(),
      lengthSec: lengthSchema.optional(),
      voice: z.string().optional(),
      voiceSpeed: z.number().min(SPEED_RANGE.min).max(SPEED_RANGE.max).optional(),
      music: z.string().nullable().optional(),
      musicVolume: z.number().min(0).max(1).optional(),
      captions: z
        .object({
          enabled: z.boolean(),
          position: z.enum(['top', 'middle', 'bottom']),
          size: z.enum(['small', 'medium', 'large']),
          uppercase: z.boolean(),
          highlight: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #FFD700.'),
          wordsPerLine: z.number().int().min(1).max(5),
        })
        .optional(),
    })
    .optional(),
});

const regenerateSchema = z.object({
  stage: z.enum(STAGES),
  force: z.boolean().optional(),
  sceneIndex: z.number().int().min(0).optional(),
});

async function assertKnownMusic(music: string | null | undefined) {
  if (music && !(await musicChoices()).some((m) => m.id === music)) throw new HttpError(400, `Unknown music track: ${music}`);
}

/** Wrap async handlers so thrown errors reach the error middleware. */
const handle =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

function loadReel(req: Request): Reel {
  const id = String(req.params['id']);
  const reel = isValidId(id) ? reelRepo.get(id) : undefined;
  if (!reel) throw new HttpError(404, 'Reel not found.');
  return reel;
}

function assertIdle(reel: Reel) {
  if (isBusy(reel.id)) throw new HttpError(409, 'This reel is still being generated.');
}

reelsRouter.get('/', (_req, res) => {
  res.json(reelRepo.list());
});

reelsRouter.post(
  '/',
  handle(async (req, res) => {
    const body = createSchema.parse(req.body);
    if (!isKnownVoice(body.options.voice)) throw new HttpError(400, `Unknown voice: ${body.options.voice}`);
    await assertKnownMusic(body.options.music);
    if (body.input.mode !== 'script') {
      const llm = await ollamaStatus();
      if (!llm.running || !llm.modelPulled) {
        throw new HttpError(400, 'Topic and prompt mode need the local AI model (Ollama). Use "My script" mode, or set up Ollama first.');
      }
    }
    const reel = await reelRepo.create(body.input, withDefaults(body.options));
    await enqueue({ reelId: reel.id, from: 'script' });
    res.status(201).json(reelRepo.get(reel.id));
  }),
);

reelsRouter.get('/:id', (req, res) => {
  res.json(loadReel(req));
});

reelsRouter.patch(
  '/:id',
  handle(async (req, res) => {
    const reel = loadReel(req);
    assertIdle(reel);
    const patch = patchSchema.parse(req.body);
    const editsScript =
      patch.title !== undefined || patch.description !== undefined || patch.hashtags !== undefined || !!patch.scenes;
    if (editsScript && !reel.script) throw new HttpError(409, 'There is no script to edit yet.');
    const sceneCount = reel.script?.scenes.length ?? 0;
    if (patch.scenes?.some((s) => s.from !== undefined && s.from >= sceneCount)) throw new HttpError(400, 'No such scene.');
    if (patch.options?.voice !== undefined && !isKnownVoice(patch.options.voice)) {
      throw new HttpError(400, `Unknown voice: ${patch.options.voice}`);
    }
    await assertKnownMusic(patch.options?.music);
    res.json(await reelRepo.update(reel.id, (r) => applyPatch(r, patch)));
  }),
);

reelsRouter.post(
  '/:id/regenerate',
  handle(async (req, res) => {
    const reel = loadReel(req);
    assertIdle(reel);
    const body = regenerateSchema.parse(req.body);
    if (body.stage !== 'script' && !reel.script) throw new HttpError(409, 'Generate a script first.');
    if (body.sceneIndex !== undefined && body.sceneIndex >= (reel.script?.scenes.length ?? 0)) {
      throw new HttpError(400, 'No such scene.');
    }
    await enqueue({ reelId: reel.id, from: body.stage, force: body.force, sceneIndex: body.sceneIndex });
    res.json(reelRepo.get(reel.id));
  }),
);

/** Accepted upload types: what the browser sends as Content-Type. */
const UPLOAD_TYPES: Record<string, { ext: string; kind: 'video' | 'image' }> = {
  'video/mp4': { ext: 'mp4', kind: 'video' },
  'video/quicktime': { ext: 'mov', kind: 'video' },
  'video/webm': { ext: 'webm', kind: 'video' },
  'video/x-matroska': { ext: 'mkv', kind: 'video' },
  'image/jpeg': { ext: 'jpg', kind: 'image' },
  'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' },
};

/** Replace one scene's visual with your own video or image (raw file body), then re-render. */
reelsRouter.post(
  '/:id/scenes/:index/upload',
  express.raw({ type: () => true, limit: '300mb' }),
  handle(async (req, res) => {
    const reel = loadReel(req);
    assertIdle(reel);
    const index = Number(req.params['index']);
    const scene = reel.script?.scenes[index];
    if (!Number.isInteger(index) || !scene) throw new HttpError(404, 'No such scene.');
    if (!reel.stages.voice || reel.stages.voice.status !== 'done') throw new HttpError(409, 'Wait until the voiceover is recorded.');
    const type = UPLOAD_TYPES[String(req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase()];
    if (!type) throw new HttpError(415, 'Upload an MP4, MOV, WebM or MKV video, or a JPG, PNG or WebP image.');
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'The file is empty.');

    const paths = reelPaths(reel.id);
    const rel = `clips/scene-${index}-upload-${Date.now().toString(36)}.${type.ext}`;
    await fs.mkdir(paths.clipsDir, { recursive: true });
    await fs.writeFile(paths.abs(rel), body);
    const info = await probe(paths.abs(rel)).catch(() => null);
    if (!info || !info.width || !info.height) {
      await fs.rm(paths.abs(rel), { force: true });
      throw new HttpError(400, 'That file could not be read as a video or image.');
    }

    const old = scene.clip?.file;
    await reelRepo.update(reel.id, (r) => {
      r.script!.scenes[index]!.clip = { provider: 'upload', kind: type.kind, file: rel, query: scene.visualQuery, id: rel };
    });
    if (old && old !== rel) await fs.rm(paths.abs(old), { force: true });
    await enqueue({ reelId: reel.id, from: 'render' });
    res.json(reelRepo.get(reel.id));
  }),
);

reelsRouter.delete(
  '/:id',
  handle(async (req, res) => {
    const reel = loadReel(req);
    assertIdle(reel);
    await reelRepo.delete(reel.id);
    res.status(204).end();
  }),
);

reelsRouter.get('/:id/download', (req, res) => {
  const reel = loadReel(req);
  const file = reelPaths(reel.id).final;
  if (!existsSync(file)) throw new HttpError(404, 'The video has not been rendered yet.');
  const name = (reel.script?.title ?? 'reel').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'reel';
  res.download(file, `${name}.mp4`);
});

/** Server-Sent Events: sends the reel now and after every change. */
reelsRouter.get('/:id/events', (req, res) => {
  const reel = loadReel(req);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const send = (r: Reel) => res.write(`data: ${JSON.stringify(r)}\n\n`);
  send(reel);
  const onChange = (e: { id: string; reel?: Reel; deleted?: boolean }) => {
    if (e.id !== reel.id) return;
    if (e.deleted) res.write('event: deleted\ndata: {}\n\n');
    else if (e.reel) send(e.reel);
  };
  reelRepo.on('change', onChange);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    reelRepo.off('change', onChange);
  });
});

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
  } else if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
  } else {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
  }
}
