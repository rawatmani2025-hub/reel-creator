/**
 * npm run smoke: generates a 15 s reel end to end through the real pipeline
 * and checks the output with ffprobe. Uses "script" mode so it works without
 * Ollama. Pass --voice=sapi:default to use the Windows voice, or
 * --topic="..." to make a 30 s reel in topic mode through Ollama.
 */
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reel-smoke-'));
process.env.DATA_DIR = dataDir;

const { reelRepo } = await import('../storage/reel-repo.js');
const { enqueue } = await import('../pipeline/job-runner.js');
const { reelPaths } = await import('../storage/paths.js');
const { probe } = await import('../providers/ffmpeg.js');
const { withDefaults } = await import('../pipeline/edit.js');

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const voice = arg('voice') ?? 'kokoro:af_heart';
const topic = arg('topic');
const started = Date.now();

await reelRepo.load();
const reel = await reelRepo.create(
  topic
    ? { mode: 'topic', text: topic }
    : {
        mode: 'script',
        text: 'Octopuses have three hearts. Two pump blood to the gills, and one pumps it to the rest of the body. Their blood is blue, because it uses copper instead of iron. Follow for more ocean facts!',
      },
  withDefaults({ style: 'informative', lengthSec: topic ? 30 : 15, voice, music: null }),
);

reelRepo.on('change', (e: { reel?: { stages: Record<string, { status: string; message?: string }> } }) => {
  const running = Object.entries(e.reel?.stages ?? {}).find(([, s]) => s.status === 'running');
  if (running) process.stdout.write(`\r  ${running[0]}: ${(running[1].message ?? '').padEnd(70)}`);
});

await enqueue({ reelId: reel.id, from: 'script' });
// the queue is internal: wait for the reel to settle
while (['queued', 'running'].includes(reelRepo.get(reel.id)!.status)) await new Promise((r) => setTimeout(r, 300));
console.log();

const done = reelRepo.get(reel.id)!;
const checks: [string, boolean][] = [];
if (done.status !== 'ready') {
  console.error(`✘ Pipeline failed: ${done.error}`);
  process.exit(1);
}
const info = await probe(reelPaths(reel.id).final);
checks.push(['1080x1920', info.width === 1080 && info.height === 1920]);
checks.push([`duration ${info.durationSec.toFixed(1)} s is 3-60 s`, info.durationSec > 3 && info.durationSec < 60]);
checks.push(['H.264 video', info.videoCodec === 'h264']);
checks.push(['AAC audio', info.audioCodec === 'aac']);
for (const [name, pass] of checks) console.log(`${pass ? '✔' : '✘'} ${name}`);
if (done.warnings.length) console.log(`warnings:\n  - ${done.warnings.join('\n  - ')}`);
if (topic) console.log(`script: "${done.script?.title}"\n  ${done.script?.scenes.map((s) => `${s.narration}  [${s.visualQuery}]`).join('\n  ')}`);
console.log(`scenes: ${done.script?.scenes.length}, took ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log(`output: ${reelPaths(reel.id).final}`);
process.exit(checks.every(([, p]) => p) ? 0 : 1);
