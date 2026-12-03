import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { Choice, ReelLength, ReelStyle } from '../../../../../../../shared/types';
import { inputValue } from '../../../../shared/dom';
import { estimateSeconds, newSceneDraft, type EditorDraft, type SceneDraft } from '../../editor-draft';

/** Script tab: post text, scene narration (add, remove, reorder), style and length. */
@Component({
  selector: 'app-script-panel',
  templateUrl: './script-panel.html',
  styleUrl: './script-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScriptPanel {
  readonly draft = input.required<EditorDraft>();
  readonly styles = input<readonly Choice[]>([]);
  readonly lengths = input<readonly ReelLength[]>([15, 30, 45, 60]);
  readonly locked = input(false);
  /** writing a script needs the local AI model, except in "my script" mode */
  readonly canWriteScript = input(false);

  readonly draftChange = output<Partial<EditorDraft>>();
  readonly newScript = output<void>();

  protected readonly maxScenes = 12;
  protected readonly estimate = computed(() => {
    const d = this.draft();
    return estimateSeconds(d.scenes.map((s) => s.narration).join(' '), d.options.voiceSpeed);
  });

  protected wordCount(text: string): number {
    return text.split(/\s+/).filter(Boolean).length;
  }

  protected setText(field: 'title' | 'description' | 'hashtags', event: Event): void {
    this.draftChange.emit({ [field]: inputValue(event) });
  }

  protected setStyle(event: Event): void {
    // the select only offers the server's style ids
    this.draftChange.emit({ options: { ...this.draft().options, style: inputValue(event) as ReelStyle } });
  }

  protected setLength(lengthSec: ReelLength): void {
    this.draftChange.emit({ options: { ...this.draft().options, lengthSec } });
  }

  protected setNarration(index: number, event: Event): void {
    this.setScenes(this.draft().scenes.map((s, i) => (i === index ? { ...s, narration: inputValue(event) } : s)));
  }

  protected move(index: number, by: -1 | 1): void {
    const list = [...this.draft().scenes];
    const target = index + by;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target]!, list[index]!];
    this.setScenes(list);
  }

  protected remove(index: number): void {
    this.setScenes(this.draft().scenes.filter((_, i) => i !== index));
  }

  protected addAfter(index: number): void {
    const list = [...this.draft().scenes];
    list.splice(index + 1, 0, newSceneDraft());
    this.setScenes(list);
  }

  protected confirmNewScript(): void {
    if (confirm('Write a brand-new script? The scenes and post text will be replaced (voice, captions and music settings stay).')) {
      this.newScript.emit();
    }
  }

  private setScenes(scenes: SceneDraft[]): void {
    this.draftChange.emit({ scenes });
  }
}
