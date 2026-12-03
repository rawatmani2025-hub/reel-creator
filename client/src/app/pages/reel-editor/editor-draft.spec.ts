import { STYLE_CAPTIONS, type Reel } from '../../../../../shared/types';
import { changesVideo, draftFromReel, newSceneDraft, parseHashtags, patchFromDraft, sameDraft } from './editor-draft';

const reel: Reel = {
  id: 'abc-123',
  createdAt: '',
  updatedAt: '',
  input: { mode: 'script', text: 'x' },
  options: {
    style: 'story',
    lengthSec: 30,
    voice: 'kokoro:af_heart',
    voiceSpeed: 1,
    music: null,
    musicVolume: 0.3,
    captions: { ...STYLE_CAPTIONS.story },
  },
  status: 'ready',
  stages: {} as Reel['stages'],
  warnings: [],
  script: {
    title: 'Title',
    description: 'Desc',
    hashtags: ['one', 'two'],
    scenes: [
      { narration: 'First.', visualQuery: 'sea' },
      { narration: 'Second.', visualQuery: 'sky' },
    ],
  },
};

describe('editor draft', () => {
  it('round-trips a reel without changes', () => {
    const d = draftFromReel(reel);
    expect(d.hashtags).toBe('#one #two');
    expect(sameDraft(d, draftFromReel(reel))).toBe(true);
    expect(patchFromDraft(d, true).scenes).toEqual([
      { narration: 'First.', visualQuery: 'sea', from: 0 },
      { narration: 'Second.', visualQuery: 'sky', from: 1 },
    ]);
  });

  it('tells post-text edits from edits that change the video', () => {
    const d = draftFromReel(reel);
    const titleOnly = { ...d, title: 'Other' };
    expect(sameDraft(titleOnly, d)).toBe(false);
    expect(changesVideo(titleOnly, d)).toBe(false);
    expect(changesVideo({ ...d, options: { ...d.options, lengthSec: 60 } }, d)).toBe(false);
    expect(changesVideo({ ...d, options: { ...d.options, voiceSpeed: 1.2 } }, d)).toBe(true);
    expect(changesVideo({ ...d, scenes: [d.scenes[1]!, d.scenes[0]!] }, d)).toBe(true);
  });

  it('new scenes carry no source index', () => {
    const d = draftFromReel(reel);
    const added = { ...d, scenes: [...d.scenes, { ...newSceneDraft(), narration: ' Third. ' }] };
    expect(patchFromDraft(added, true).scenes?.[2]).toEqual({ narration: 'Third.', visualQuery: '' });
  });

  it('sends only options before a script exists', () => {
    expect(Object.keys(patchFromDraft(draftFromReel(reel), false))).toEqual(['options']);
  });

  it('parses hashtags typed with # and commas', () => {
    expect(parseHashtags('#a, ##b  c')).toEqual(['a', 'b', 'c']);
  });
});
