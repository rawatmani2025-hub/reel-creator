import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import crypto from 'node:crypto';
import type { Reel, ReelInput, ReelOptions, StageName } from '../../../shared/types.js';
import { STAGES } from '../../../shared/types.js';
import { reelPaths, reelsDir, isValidId } from './paths.js';
import { withDefaults } from '../pipeline/edit.js';

/** Bring reels saved by older versions up to the current shape. */
function upgrade(reel: Reel & { stale?: boolean }): Reel {
  reel.options = withDefaults(reel.options);
  if (reel.stale) reel.staleFrom ??= 'voice';
  delete reel.stale;
  return reel;
}

/**
 * Reels live in data/reels/<id>/reel.json. All reels are cached in memory
 * (single local user, so the count stays small) and written atomically.
 * Every save emits `change` so SSE subscribers see live progress.
 */
class ReelRepo extends EventEmitter {
  private cache = new Map<string, Reel>();
  private loaded = false;

  async load(): Promise<void> {
    if (this.loaded) return;
    await fs.mkdir(reelsDir(), { recursive: true });
    for (const id of await fs.readdir(reelsDir())) {
      if (!isValidId(id)) continue;
      try {
        const reel = upgrade(JSON.parse(await fs.readFile(reelPaths(id).json, 'utf8')) as Reel);
        this.cache.set(id, reel);
      } catch {
        /* folder without a readable reel.json: ignore */
      }
    }
    this.loaded = true;
  }

  list(): Reel[] {
    return [...this.cache.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string): Reel | undefined {
    return this.cache.get(id);
  }

  async create(input: ReelInput, options: ReelOptions): Promise<Reel> {
    const now = new Date().toISOString();
    const id = `${now.slice(0, 10)}-${crypto.randomBytes(4).toString('hex')}`;
    const stages = Object.fromEntries(STAGES.map((s) => [s, { status: 'pending' }])) as Reel['stages'];
    const reel: Reel = {
      id,
      createdAt: now,
      updatedAt: now,
      input,
      options,
      status: 'queued',
      stages,
      warnings: [],
    };
    await fs.mkdir(reelPaths(id).dir, { recursive: true });
    await this.save(reel);
    return reel;
  }

  /** Apply a change to the cached reel and persist it. */
  async update(id: string, change: (reel: Reel) => void): Promise<Reel> {
    const reel = this.cache.get(id);
    if (!reel) throw new Error(`Reel not found: ${id}`);
    change(reel);
    await this.save(reel);
    return reel;
  }

  async setStage(id: string, stage: StageName, status: Reel['stages'][StageName]['status'], message?: string) {
    return this.update(id, (r) => {
      r.stages[stage] = message ? { status, message } : { status };
    });
  }

  async delete(id: string): Promise<void> {
    this.cache.delete(id);
    await fs.rm(reelPaths(id).dir, { recursive: true, force: true });
    this.emit('change', { id, deleted: true });
  }

  /** Writes of one reel are chained so two saves never race on the same file. */
  private writes = new Map<string, Promise<void>>();
  private tmpCounter = 0;

  private async save(reel: Reel): Promise<void> {
    reel.updatedAt = new Date().toISOString();
    this.cache.set(reel.id, reel);
    const prev = this.writes.get(reel.id) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(() => this.writeFile(reel));
    this.writes.set(reel.id, next);
    try {
      await next;
    } finally {
      if (this.writes.get(reel.id) === next) this.writes.delete(reel.id);
    }
    this.emit('change', { id: reel.id, reel });
  }

  private async writeFile(reel: Reel): Promise<void> {
    if (!this.cache.has(reel.id)) return; // deleted meanwhile
    const file = reelPaths(reel.id).json;
    const tmp = `${file}.${process.pid}-${++this.tmpCounter}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(reel, null, 2));
    // Windows briefly locks files that antivirus/indexers or readers have open: retry.
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.rename(tmp, file);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (attempt >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '')) {
          await fs.rm(tmp, { force: true });
          throw err;
        }
        await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
      }
    }
  }
}

export const reelRepo = new ReelRepo();
reelRepo.setMaxListeners(100);
