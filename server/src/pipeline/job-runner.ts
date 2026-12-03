import { STAGES, type StageName } from '../../../shared/types.js';
import { reelRepo } from '../storage/reel-repo.js';
import { reelPaths } from '../storage/paths.js';
import type { Stage, StageContext } from './context.js';
import { earliest } from './edit.js';
import { scriptStage } from './script.stage.js';
import { voiceStage } from './voice.stage.js';
import { visualsStage } from './visuals.stage.js';
import { captionsStage } from './captions.stage.js';
import { renderStage } from './render.stage.js';

const STAGE_FNS: Record<StageName, Stage> = {
  script: scriptStage,
  voice: voiceStage,
  visuals: visualsStage,
  captions: captionsStage,
  render: renderStage,
};

export interface Job {
  reelId: string;
  from: StageName;
  /** redo `from` even where nothing changed (new script, new clips, re-record) */
  force?: boolean;
  sceneIndex?: number;
}

/** One render at a time: video encoding and the local models already use the whole CPU. */
let queue: Promise<void> = Promise.resolve();
const pending = new Set<string>();

export const isBusy = (reelId: string) => pending.has(reelId);

/**
 * Queue a job. It starts at `from` or at the earliest edited step, whichever
 * comes first, so the video always reflects every saved edit.
 */
export async function enqueue(job: Job): Promise<void> {
  if (pending.has(job.reelId)) throw new Error('This reel is already being generated.');
  pending.add(job.reelId);
  const reel = reelRepo.get(job.reelId);
  const start = earliest(job.from, reel?.staleFrom) ?? job.from;
  await reelRepo.update(job.reelId, (r) => {
    r.status = 'queued';
    delete r.error;
    delete r.staleFrom;
    r.warnings = [];
    STAGES.slice(STAGES.indexOf(start)).forEach((s) => (r.stages[s] = { status: 'pending' }));
  });
  queue = queue.then(() => runJob(job, start)).finally(() => pending.delete(job.reelId));
}

async function runJob(job: Job, start: StageName): Promise<void> {
  const reel = reelRepo.get(job.reelId);
  if (!reel) return; // deleted while queued
  const id = reel.id;
  let current: StageName = start;
  try {
    await reelRepo.update(id, (r) => (r.status = 'running'));
    for (const stage of STAGES.slice(STAGES.indexOf(start))) {
      current = stage;
      const live = reelRepo.get(id);
      if (!live) return;
      await reelRepo.setStage(id, stage, 'running');
      const ctx: StageContext = {
        reel: live,
        paths: reelPaths(id),
        sceneIndex: job.sceneIndex,
        forced: !!job.force && stage === job.from,
        warn: (m) => {
          if (!live.warnings.includes(m)) live.warnings.push(m);
        },
        save: async () => void (await reelRepo.update(id, () => {})),
        progress: async (m) => void (await reelRepo.setStage(id, stage, 'running', m)),
      };
      await STAGE_FNS[stage](ctx);
      await reelRepo.setStage(id, stage, 'done');
    }
    await reelRepo.update(id, (r) => (r.status = 'ready'));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[reel ${id}] ${current} failed:`, message);
    if (!reelRepo.get(id)) return;
    await reelRepo.setStage(id, current, 'failed', message);
    await reelRepo.update(id, (r) => {
      r.status = 'failed';
      r.error = message;
    });
  }
}

/** After a restart nothing is running: mark interrupted reels as failed so they can be regenerated. */
export async function recoverInterrupted(): Promise<void> {
  for (const reel of reelRepo.list()) {
    if (reel.status !== 'queued' && reel.status !== 'running') continue;
    await reelRepo.update(reel.id, (r) => {
      r.status = 'failed';
      r.error = 'The server stopped during generation. Click Regenerate to try again.';
      for (const s of STAGES) if (r.stages[s].status === 'running') r.stages[s] = { status: 'failed', message: r.error };
    });
  }
}
