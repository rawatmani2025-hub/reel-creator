import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reel-repo-test-'));
process.env.DATA_DIR = dataDir;
const { reelRepo } = await import('./reel-repo.js');
const { reelPaths } = await import('./paths.js');
const { withDefaults } = await import('../pipeline/edit.js');

afterAll(() => fs.rm(dataDir, { recursive: true, force: true }));

describe('reel repo', () => {
  it('survives many concurrent saves of one reel and keeps the last state', async () => {
    await reelRepo.load();
    const reel = await reelRepo.create({ mode: 'script', text: 'hello' }, withDefaults({ style: 'story', lengthSec: 15, voice: 'v', music: null }));
    await Promise.all(Array.from({ length: 40 }, (_, i) => reelRepo.update(reel.id, (r) => (r.warnings = [`w${i}`]))));
    const onDisk = JSON.parse(await fs.readFile(reelPaths(reel.id).json, 'utf8'));
    expect(onDisk.warnings).toEqual(['w39']);
    expect((await fs.readdir(reelPaths(reel.id).dir)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('rejects ids that could escape the data folder', () => {
    expect(() => reelPaths('../../etc')).toThrow(/Invalid reel id/);
  });
});
