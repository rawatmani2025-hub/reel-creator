import { describe, expect, it } from 'vitest';
import { STYLE_CAPTIONS } from '../../../shared/types.js';
import { assColor, assTime, buildAss, chunkWords, timeWords } from './captions.stage.js';
import { finalArgs, panFilter, segmentArgs, voiceTrackArgs } from './render.stage.js';
import { needsNewClip } from './visuals.stage.js';
import type { StageContext } from './context.js';
import { matchFootage, tokens } from '../providers/visuals/library.js';
import { rankImages } from '../providers/visuals/openverse.js';
import { buildPrompts, mergeUserScript } from './script.stage.js';
import { SCENE_GAP_SEC, buildTimeline, totalDuration } from './timeline.js';
import { groupIntoScenes, heuristicScript, keywords, splitSentences } from '../providers/llm/heuristic.js';
import { normalizeScript, scriptSchema } from '../providers/llm/script-schema.js';
import { STYLE_PRESETS, wordBudget } from '../prompts/styles.js';
import { pickFile } from '../providers/visuals/pexels.js';
import { pickRendition } from '../providers/visuals/pixabay.js';

describe('timeline', () => {
  it('lays scenes end to end with a gap after each', () => {
    const tl = buildTimeline([
      { narration: 'a', visualQuery: 'x', audioSec: 2 },
      { narration: 'b', visualQuery: 'y', audioSec: 3 },
    ]);
    expect(tl[1]!.start).toBeCloseTo(2 + SCENE_GAP_SEC);
    expect(totalDuration(tl)).toBeCloseTo(5 + 2 * SCENE_GAP_SEC);
  });

  it('refuses scenes without audio', () => {
    expect(() => buildTimeline([{ narration: 'a', visualQuery: 'x' }])).toThrow(/voiceover/);
  });
});

describe('captions', () => {
  it('spreads words exactly over the narration time', () => {
    const words = timeWords('Octopuses have three hearts.', 10, 2);
    expect(words).toHaveLength(4);
    expect(words[0]!.start).toBe(10);
    expect(words[3]!.end).toBeCloseTo(12);
    for (let i = 1; i < words.length; i++) expect(words[i]!.start).toBeCloseTo(words[i - 1]!.end);
    // longer words get more time
    expect(words[0]!.end - words[0]!.start).toBeGreaterThan(words[1]!.end - words[1]!.start);
  });

  it('chunks up to 3 words and breaks after punctuation', () => {
    const chunks = chunkWords(timeWords('Hi, this is a very short test sentence.', 0, 3));
    expect(chunks.map((c) => c.map((w) => w.word).join(' '))).toEqual(['Hi,', 'this is a', 'very short test', 'sentence.']);
  });

  it('formats ASS timestamps', () => {
    expect(assTime(0)).toBe('0:00:00.00');
    expect(assTime(61.237)).toBe('0:01:01.24');
    expect(assTime(3725.5)).toBe('1:02:05.50');
  });

  it('builds one event per word, highlights it, escapes override braces', () => {
    const scenes = [{ narration: 'Use {braces} now', visualQuery: 'x', audioSec: 1.5 }];
    const ass = buildAss(scenes, buildTimeline(scenes), STYLE_CAPTIONS.motivational);
    const events = ass.split('\n').filter((l) => l.startsWith('Dialogue:'));
    expect(events).toHaveLength(3);
    expect(ass).toContain('PlayResY: 1920');
    expect(events[1]).toContain(`{\\c${assColor(STYLE_CAPTIONS.motivational.highlight)}}(BRACES)`); // uppercase + escaped
    expect(ass).not.toContain('{braces}');
  });

  it('applies caption options: position, size, words per line, off', () => {
    const scenes = [{ narration: 'one two three four five six', visualQuery: 'x', audioSec: 3 }];
    const base = { ...STYLE_CAPTIONS.informative };
    const top = buildAss(scenes, buildTimeline(scenes), { ...base, position: 'top', size: 'large', wordsPerLine: 2 });
    expect(top).toMatch(/Style: Default,Arial Black,124,.*,8,90,90,330,1/);
    // 6 words in chunks of 2: each event shows exactly 2 words
    const firstEvent = top.split('\n').find((l) => l.startsWith('Dialogue:'))!;
    expect(firstEvent.replace(/\{[^}]*\}/g, '').split(',,').pop()!.trim().split(' ')).toHaveLength(2);
    const off = buildAss(scenes, buildTimeline(scenes), { ...base, enabled: false });
    expect(off).not.toContain('Dialogue:');
  });

  it('converts #RRGGBB to ASS colours', () => {
    expect(assColor('#FFD700')).toBe('&H00D7FF&');
    expect(assColor('#4ae85b')).toBe('&H5BE84A&');
  });
});

describe('heuristic script splitter', () => {
  it('splits sentences', () => {
    expect(splitSentences('One. Two!  Three? "Four."')).toEqual(['One.', 'Two!', 'Three?', '"Four."']);
  });

  it('groups sentences into scenes near the target size', () => {
    const scenes = groupIntoScenes(['a b c d.', 'e f g h.', 'i j k l.'], 8);
    expect(scenes).toEqual(['a b c d. e f g h.', 'i j k l.']);
  });

  it('finds keywords, not stopwords', () => {
    expect(keywords('The octopus has three hearts and the octopus is smart', 2)).toEqual(['octopus', 'hearts']);
  });

  it('produces a schema-valid script', () => {
    const s = heuristicScript('Coffee wakes you up. It blocks adenosine in the brain. But too much ruins sleep. Drink it before noon.', 3);
    expect(() => scriptSchema.parse(s)).not.toThrow();
    expect(s.scenes.length).toBeGreaterThanOrEqual(2);
    expect(s.scenes.every((sc) => sc.visualQuery.length > 0)).toBe(true);
  });
});

describe('script normalisation and prompts', () => {
  it('cleans hashtags and whitespace', () => {
    const s = normalizeScript({
      title: ' "Big   title" ',
      description: 'd',
      hashtags: ['#Space', 'space', '#Deep Sea', ''],
      scenes: [{ narration: ' hello   world ', visualQuery: 'sea' }],
    });
    expect(s.title).toBe('Big title');
    expect(s.hashtags).toEqual(['space', 'deepsea']);
    expect(s.scenes[0]!.narration).toBe('hello world');
  });

  it('puts the word budget and mode into the prompts', () => {
    const p = buildPrompts({ mode: 'script', text: 'My words. More words.' }, { style: 'story', lengthSec: 30 }, ['My words.', 'More words.']);
    expect(p.system).toContain(`about ${wordBudget(30)} words`);
    expect(p.user).toContain('word-for-word');
    expect(p.user).toContain('exactly 2 scenes');
    expect(p.user).toContain('Scene 2: More words.');
    expect(buildPrompts({ mode: 'topic', text: 'Octopus' }, { style: 'story', lengthSec: 30 }).user).toContain('Octopus');
  });

  it('keeps the user\'s own words in script mode, taking only extras from the model', () => {
    const own = { title: 'Mine', description: 'd', hashtags: ['a'], scenes: [{ narration: 'Exactly this.', visualQuery: 'exactly' }] };
    const model = { title: 'Model title', description: 'Model d', hashtags: ['b'], scenes: [{ narration: 'Rewritten!', visualQuery: 'ocean waves' }] };
    expect(mergeUserScript(own, model)).toEqual({
      title: 'Model title',
      description: 'Model d',
      hashtags: ['b'],
      scenes: [{ narration: 'Exactly this.', visualQuery: 'ocean waves' }],
    });
    // scene counts differ: search words can't be matched up, keep our own
    const extra = { ...model, scenes: [...model.scenes, { narration: 'x', visualQuery: 'y' }] };
    expect(mergeUserScript(own, extra).scenes).toEqual(own.scenes);
  });
});

describe('ffmpeg arguments', () => {
  it('loops and crops stock clips to 1080x1920 for the exact scene length', () => {
    const args = segmentArgs({ kind: 'video', file: 'clip.mp4' }, 3.25, ['0x000000', '0xffffff'], 'out.mp4');
    expect(args.slice(0, 4)).toEqual(['-stream_loop', '-1', '-i', 'clip.mp4']);
    expect(args).toContain('3.250');
    expect(args.join(' ')).toContain('crop=1080:1920');
  });

  it('uses a gradient when there is no clip', () => {
    expect(segmentArgs(null, 2, ['0x111111', '0x222222'], 'o.mp4').join(' ')).toMatch(/gradients=.*c0=0x111111:c1=0x222222/);
  });

  it('pads and concatenates every scene narration', () => {
    const f = voiceTrackArgs(['a.wav', 'b.wav'], 'v.wav').join(' ');
    expect(f).toContain(`apad=pad_dur=${SCENE_GAP_SEC}`);
    expect(f).toContain('[a0][a1]concat=n=2:v=0:a=1');
  });

  it('ducks music under the voice only when music is chosen', () => {
    const withMusic = finalArgs({ music: 'C:/m.mp3', duration: 20, out: 'o.mp4' }).join(' ');
    expect(withMusic).toContain('sidechaincompress');
    expect(withMusic).toContain('-t 20.000');
    expect(withMusic).toContain('+faststart');
    expect(finalArgs({ music: null, duration: 20, out: 'o.mp4' }).join(' ')).not.toContain('sidechaincompress');
  });
});

describe('pexels file choice', () => {
  it('prefers a portrait rendition close to 1920 high', () => {
    const f = (id: number, width: number, height: number) => ({ id, quality: 'hd', file_type: 'video/mp4', width, height, link: `l${id}` });
    expect(pickFile([f(1, 1920, 1080), f(2, 720, 1280), f(3, 1080, 1920), f(4, 2160, 3840)])!.id).toBe(3);
    expect(pickFile([f(1, 1920, 1080), f(2, 540, 960)])!.id).toBe(2);
  });
});

describe('pixabay', () => {
  const r = (width: number, height: number) => ({ url: `u${width}x${height}`, width, height, size: 1 });

  it('picks the rendition closest to 1920 on the long side, ignoring empty ones', () => {
    expect(pickRendition({ large: r(3840, 2160), medium: r(1920, 1080), small: r(1280, 720), tiny: { url: '', width: 0, height: 0, size: 0 } })!.url).toBe('u1920x1080');
    expect(pickRendition({ medium: r(1080, 1920), small: r(720, 1280) })!.url).toBe('u1080x1920');
  });

  it('prefers a long-enough portrait clip, skips excluded ids, and sends the query', async () => {
    const { config } = await import('../config.js');
    const { pixabayFind } = await import('../providers/visuals/pixabay.js');
    config.pixabayKey = 'test-key';
    const hits = [
      { id: 1, pageURL: 'p1', duration: 20, user: 'a', videos: { medium: r(1920, 1080) } }, // landscape
      { id: 2, pageURL: 'p2', duration: 3, user: 'b', videos: { medium: r(1080, 1920) } }, // portrait, too short
      { id: 3, pageURL: 'p3', duration: 12, user: 'c', videos: { medium: r(1080, 1920) } }, // excluded
      { id: 4, pageURL: 'p4', duration: 15, user: 'd', videos: { medium: r(1080, 1920) } }, // winner
    ];
    let requested = '';
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: URL) => {
      requested = String(url);
      return new Response(JSON.stringify({ hits }), { status: 200 });
    }) as typeof fetch;
    try {
      const clip = await pixabayFind('ocean waves', 8, new Set([3]));
      expect(clip).toMatchObject({ provider: 'pixabay', id: 4, author: 'd', pageUrl: 'p4', downloadUrl: 'u1080x1920' });
      expect(requested).toContain('q=ocean+waves');
      expect(requested).toContain('key=test-key');

      globalThis.fetch = (async () => new Response('[ERROR 400] Invalid or missing API key', { status: 400 })) as unknown as typeof fetch;
      await expect(pixabayFind('x', 1, new Set())).rejects.toThrow(/PIXABAY_API_KEY/);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('still images', () => {
  it('loops the image and pans the crop window over the scene', () => {
    const args = segmentArgs({ kind: 'image', file: 'a.jpg' }, 4, ['0x0', '0x1'], 'o.mp4', 0);
    expect(args.slice(0, 6)).toEqual(['-loop', '1', '-framerate', '30', '-i', 'a.jpg']);
    expect(args.join(' ')).toContain("crop=1080:1920:x='(iw-ow)*min(t/4.000,1)'");
  });

  it('alternates pan direction per scene', () => {
    const dirs = [0, 1, 2, 3].map((i) => panFilter(5, i));
    expect(new Set(dirs).size).toBe(4);
    expect(panFilter(5, 4)).toBe(dirs[0]);
  });
});

describe('footage folder matching', () => {
  const files = ['city-night-traffic.mp4', 'ocean_waves_sunset.jpg', 'ocean-waves-drone.mp4', 'coffee cup.mov'];

  it('stems simple plurals and drops noise words', () => {
    expect(tokens('Ocean WAVES stock footage 4k')).toEqual(['ocean', 'wave']);
  });

  it('picks the file sharing most words, videos winning ties', () => {
    expect(matchFootage('night city', files, new Set())).toBe('city-night-traffic.mp4');
    expect(matchFootage('ocean wave', files, new Set())).toBe('ocean-waves-drone.mp4');
    expect(matchFootage('ocean wave', files, new Set(['library:ocean-waves-drone.mp4']))).toBe('ocean_waves_sunset.jpg');
    expect(matchFootage('mountain hike', files, new Set())).toBeNull();
  });
});

describe('openverse', () => {
  it('ranks portrait and taller images first and skips used ones', () => {
    const img = (id: string, width: number, height: number) => ({ id, url: `u${id}`, license: 'by', width, height });
    const ranked = rankImages([img('wide', 2000, 1000), img('small', 600, 900), img('tall', 1000, 1600), img('used', 1080, 1920)], new Set(['openverse:used']));
    expect(ranked.map((i) => i.id)).toEqual(['tall', 'small', 'wide']);
  });

  it('downloads the first image that works and keeps the credit line only when required', async () => {
    const os = await import('node:os');
    const path = await import('node:path');
    const { promises: fsp } = await import('node:fs');
    const { openverseFetch } = await import('../providers/visuals/openverse.js');
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ov-test-'));
    const results = [
      { id: 'a', url: 'https://img/a', license: 'by', attribution: 'credit A', width: 800, height: 1200, foreign_landing_url: 'pa', creator: 'Ann' },
      { id: 'b', url: 'https://img/b', license: 'cc0', attribution: 'credit B', width: 700, height: 1100, foreign_landing_url: 'pb', creator: 'Bo' },
    ];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: URL | string) => {
      const u = String(url);
      if (u.startsWith('https://api.openverse.org')) return new Response(JSON.stringify({ results }), { status: 200 });
      if (u === 'https://img/a') return new Response('nope', { status: 403 }); // host refuses: try next
      return new Response(new Uint8Array(10_000), { status: 200, headers: { 'content-type': 'image/jpeg' } });
    }) as typeof fetch;
    try {
      const got = await openverseFetch({ query: 'sea', minSec: 3, exclude: new Set(), outBase: path.join(dir, 'x') });
      expect(got).toMatchObject({ provider: 'openverse', kind: 'image', ext: 'jpg', id: 'b', author: 'Bo' });
      expect(got!.attribution).toBeUndefined(); // CC0 needs no credit
      expect((await fsp.stat(path.join(dir, 'x.jpg'))).size).toBe(10_000);
    } finally {
      globalThis.fetch = realFetch;
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('when a scene gets a new visual', () => {
  const ctx = (over: Partial<StageContext>) => ({ forced: false, paths: { abs: (p: string) => p }, ...over }) as unknown as StageContext;
  const scene = (provider: 'upload' | 'openverse', query = 'sea') => ({
    narration: 'n', visualQuery: 'sea', clip: { provider, kind: 'none' as const, query },
  });

  it('keeps uploads even when the search words change', () => {
    expect(needsNewClip(ctx({}), scene('upload', 'old words'), 0)).toBe(false);
    expect(needsNewClip(ctx({}), scene('openverse', 'old words'), 0)).toBe(true);
  });

  it('replaces only the scene asked for', () => {
    expect(needsNewClip(ctx({ forced: true, sceneIndex: 1 }), scene('upload'), 1)).toBe(true);
    expect(needsNewClip(ctx({ forced: true, sceneIndex: 1 }), scene('openverse'), 0)).toBe(false);
  });
});
