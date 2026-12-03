import { describe, expect, it } from 'vitest';
import { STYLE_CAPTIONS, type Reel, type Scene } from '../../../shared/types.js';
import { applyPatch, earliest, withDefaults } from './edit.js';
import { audioFileFor, audioKey } from './voice.stage.js';

function reel(scenes: Scene[]): Reel {
  return {
    id: 'test-reel',
    createdAt: '',
    updatedAt: '',
    input: { mode: 'script', text: 'x' },
    options: withDefaults({ style: 'informative', lengthSec: 30, voice: 'kokoro:af_heart', music: null }),
    status: 'ready',
    stages: {} as Reel['stages'],
    warnings: [],
    videoFile: 'final.mp4',
    script: { title: 't', description: 'd', hashtags: [], scenes },
  };
}

const scene = (n: number): Scene => ({
  narration: `Scene ${n} text.`,
  visualQuery: `query ${n}`,
  audioSec: 2,
  audioFile: `audio/a${n}.wav`,
  clip: { provider: 'openverse', kind: 'image', file: `clips/c${n}.jpg`, query: `query ${n}` },
});

const keep = (r: Reel, i: number) => ({ narration: r.script!.scenes[i]!.narration, visualQuery: r.script!.scenes[i]!.visualQuery, from: i });

describe('applyPatch', () => {
  it('title and hashtags need no re-render', () => {
    const r = reel([scene(0)]);
    applyPatch(r, { title: 'New', hashtags: ['#a b', '##c'] });
    expect(r.script!.title).toBe('New');
    expect(r.script!.hashtags).toEqual(['ab', 'c']);
    expect(r.staleFrom).toBeUndefined();
  });

  it('marks the earliest affected step', () => {
    const r = reel([scene(0), scene(1)]);
    applyPatch(r, { options: { music: 'song.mp3' } });
    expect(r.staleFrom).toBe('render');
    applyPatch(r, { options: { captions: { ...r.options.captions, size: 'large' } } });
    expect(r.staleFrom).toBe('captions');
    applyPatch(r, { scenes: [keep(r, 0), { ...keep(r, 1), visualQuery: 'cats' }] });
    expect(r.staleFrom).toBe('visuals');
    applyPatch(r, { options: { voiceSpeed: 1.2 } });
    expect(r.staleFrom).toBe('voice');
  });

  it('unchanged values do not mark anything', () => {
    const r = reel([scene(0), scene(1)]);
    applyPatch(r, { scenes: [keep(r, 0), keep(r, 1)], options: { ...r.options } });
    expect(r.staleFrom).toBeUndefined();
  });

  it('reorders scenes keeping their audio and clips, and adds/removes scenes', () => {
    const r = reel([scene(0), scene(1), scene(2)]);
    applyPatch(r, { scenes: [keep(r, 2), keep(r, 0), { narration: 'Brand new ocean sunset.', visualQuery: '' }] });
    const s = r.script!.scenes;
    expect(s.map((x) => x.audioFile)).toEqual(['audio/a2.wav', 'audio/a0.wav', undefined]);
    expect(s[0]!.clip?.file).toBe('clips/c2.jpg');
    expect(s[2]!.visualQuery).toBeTruthy(); // derived from the narration
    expect(s[2]!.clip).toBeUndefined();
    expect(r.staleFrom).toBe('voice');
  });

  it('a scene can switch to the animated background', () => {
    const r = reel([scene(0)]);
    applyPatch(r, { scenes: [{ ...keep(r, 0), useBackground: true }] });
    expect(r.script!.scenes[0]!.clip).toMatchObject({ provider: 'generated', kind: 'none' });
    expect(r.staleFrom).toBe('render');
  });

  it('a new style brings its caption look unless captions are given too', () => {
    const r = reel([scene(0)]);
    applyPatch(r, { options: { style: 'listicle' } });
    expect(r.options.captions).toEqual(STYLE_CAPTIONS.listicle);
    const custom = { ...STYLE_CAPTIONS.story, wordsPerLine: 1 };
    applyPatch(r, { options: { style: 'story', captions: custom } });
    expect(r.options.captions).toEqual(custom);
  });

  it('earliest picks the first step in pipeline order', () => {
    expect(earliest('render', 'voice')).toBe('voice');
    expect(earliest(undefined, 'captions')).toBe('captions');
    expect(earliest(undefined, undefined)).toBeUndefined();
  });
});

describe('voice audio files', () => {
  it('are named by voice, speed and text', () => {
    const a = audioFileFor(audioKey('v', 1, 'Hello.'));
    expect(a).toMatch(/^audio\/[0-9a-f]{12}\.wav$/);
    expect(audioFileFor(audioKey('v', 1, 'Hello.'))).toBe(a);
    expect(audioFileFor(audioKey('v', 1.2, 'Hello.'))).not.toBe(a);
  });
});
