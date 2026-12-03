/** npm run doctor: checks every dependency of the pipeline and says how to fix what's missing. */
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { config } from '../config.js';
import { ffmpeg, probeDuration } from '../providers/ffmpeg.js';
import { ollamaStatus } from '../providers/llm/ollama.js';
import { musicChoices } from '../providers/music.js';
import { footageFiles } from '../providers/visuals/library.js';
import { synthesize } from '../providers/tts/index.js';

const ok = (m: string) => console.log(`  \x1b[32m✔\x1b[0m ${m}`);
const warn = (m: string) => console.log(`  \x1b[33m!\x1b[0m ${m}`);
const fail = (m: string) => console.log(`  \x1b[31m✘\x1b[0m ${m}`);

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'reel-doctor-'));
let problems = 0;

console.log('Reel Creator setup check\n');

try {
  await ffmpeg(['-f', 'lavfi', '-i', 'gradients=s=320x568:d=1', '-frames:v', '1', path.join(tmp, 'g.png')]);
  ok('FFmpeg (bundled) works');
} catch (e) {
  problems++;
  fail(`FFmpeg failed: ${(e as Error).message}`);
}

const llm = await ollamaStatus();
if (llm.running && llm.modelPulled) ok(`Ollama running with ${config.ollamaModel}`);
else if (llm.running) warn(`Ollama is running but the model is missing. Run: ollama pull ${config.ollamaModel}`);
else warn('Ollama not reachable: topic/prompt mode disabled. Install from https://ollama.com, then: ollama pull ' + config.ollamaModel);

const footage = await footageFiles();
if (footage.length) ok(`${footage.length} clip(s) in your footage folder (server/assets/footage)`);
else warn('Footage folder is empty: add your own clips to server/assets/footage, named by what they show (optional).');
if (config.pexelsKey || config.pixabayKey) ok(`Stock video key set (${config.pexelsKey ? 'Pexels' : 'Pixabay'})`);
try {
  const res = await fetch('https://api.openverse.org/v1/images/?q=ocean&page_size=1&license=cc0', {
    headers: { 'User-Agent': 'ReelCreator/0.1 (local video tool)' },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) ok('Openverse image search reachable (no key needed)');
  else warn(`Openverse answered HTTP ${res.status}: scenes may fall back to animated backgrounds.`);
} catch (e) {
  warn(`Openverse not reachable (${(e as Error).message}): scenes may fall back to animated backgrounds.`);
}

console.log('  … loading Kokoro voice (first run downloads ~90 MB)');
try {
  const f = path.join(tmp, 'k.wav');
  await synthesize('kokoro:af_heart', 'Hello! Your reel creator is ready.', f);
  ok(`Kokoro voice works (${(await probeDuration(f)).toFixed(1)} s sample)`);
} catch (e) {
  problems++;
  fail(`Kokoro voice failed: ${(e as Error).message}`);
  if (process.platform === 'win32') {
    try {
      await synthesize('sapi:default', 'Fallback voice test.', path.join(tmp, 's.wav'));
      warn('Windows system voice works and can be used as a fallback.');
    } catch (e2) {
      fail(`Windows system voice failed too: ${(e2 as Error).message}`);
    }
  }
}

const music = await musicChoices();
if (music.length) ok(`${music.length} music track(s) in server/assets/music`);
else warn('No music yet: drop royalty-free .mp3 files into server/assets/music (optional).');

await fs.rm(tmp, { recursive: true, force: true });
console.log(problems ? `\n${problems} problem(s) need fixing.` : '\nAll required parts work.');
process.exit(problems ? 1 : 0);
