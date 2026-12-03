import { TestBed } from '@angular/core/testing';
import { STYLE_CAPTIONS } from '../../../../../../../shared/types';
import type { EditorDraft } from '../../editor-draft';
import { ScriptPanel } from './script-panel';

const draft: EditorDraft = {
  title: 'T',
  description: '',
  hashtags: '',
  scenes: [
    { key: 'a', narration: 'One.', visualQuery: 'x', from: 0 },
    { key: 'b', narration: 'Two.', visualQuery: 'y', from: 1 },
  ],
  options: {
    style: 'story',
    lengthSec: 30,
    voice: 'v',
    voiceSpeed: 1,
    music: null,
    musicVolume: 0.3,
    captions: { ...STYLE_CAPTIONS.story },
  },
};

async function setup() {
  const fixture = TestBed.createComponent(ScriptPanel);
  fixture.componentRef.setInput('draft', draft);
  const changes: Partial<EditorDraft>[] = [];
  fixture.componentInstance.draftChange.subscribe((c) => changes.push(c));
  await fixture.whenStable();
  const el: HTMLElement = fixture.nativeElement;
  const button = (title: string, n = 0) => el.querySelectorAll<HTMLButtonElement>(`button[title="${title}"]`)[n]!;
  return { el, changes, button };
}

describe('ScriptPanel', () => {
  it('moves a scene down', async () => {
    const { changes, button } = await setup();
    button('Move down', 0).click();
    expect(changes[0]?.scenes?.map((s) => s.key)).toEqual(['b', 'a']);
  });

  it('adds a new scene below and deletes scenes', async () => {
    const { changes, button } = await setup();
    button('Add a scene below', 0).click();
    expect(changes[0]?.scenes?.map((s) => s.from)).toEqual([0, undefined, 1]);
    button('Delete scene', 1).click();
    expect(changes[1]?.scenes?.map((s) => s.key)).toEqual(['a']);
  });

  it('disables moving the first scene up', async () => {
    const { button } = await setup();
    expect(button('Move up', 0).disabled).toBe(true);
    expect(button('Move up', 1).disabled).toBe(false);
  });
});
