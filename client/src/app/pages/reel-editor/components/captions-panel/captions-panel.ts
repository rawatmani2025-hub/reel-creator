import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  STYLE_CAPTIONS,
  type CaptionOptions,
  type CaptionPosition,
  type CaptionSize,
} from '../../../../../../../shared/types';
import { inputValue, isChecked } from '../../../../shared/dom';
import type { EditorDraft } from '../../editor-draft';

const SAMPLE = 'This is how your captions will look on screen';
const SWATCHES = ['#FFD700', '#FF901E', '#FF4D6D', '#4AE85B', '#7BC2F0', '#B388FF', '#FFFFFF'];

/** Captions tab: on/off, placement, size, case, highlight colour and words per line, with a live preview. */
@Component({
  selector: 'app-captions-panel',
  templateUrl: './captions-panel.html',
  styleUrl: './captions-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CaptionsPanel {
  readonly draft = input.required<EditorDraft>();
  readonly locked = input(false);
  readonly draftChange = output<Partial<EditorDraft>>();

  protected readonly positions: { id: CaptionPosition; label: string }[] = [
    { id: 'top', label: 'Top' },
    { id: 'middle', label: 'Middle' },
    { id: 'bottom', label: 'Bottom' },
  ];
  protected readonly sizes: { id: CaptionSize; label: string }[] = [
    { id: 'small', label: 'S' },
    { id: 'medium', label: 'M' },
    { id: 'large', label: 'L' },
  ];
  protected readonly wordCounts = [1, 2, 3, 4, 5];
  protected readonly swatches = SWATCHES;

  protected readonly caps = computed(() => this.draft().options.captions);
  protected readonly isStyleDefault = computed(() => {
    const def = STYLE_CAPTIONS[this.draft().options.style];
    const cur = this.caps();
    return (Object.keys(def) as (keyof CaptionOptions)[]).every((k) => def[k] === cur[k]);
  });
  /** one on-screen chunk of the sample sentence, with its second word highlighted */
  protected readonly preview = computed(() => {
    const c = this.caps();
    const words = SAMPLE.split(' ').slice(0, c.wordsPerLine).map((w) => (c.uppercase ? w.toUpperCase() : w));
    return words.map((text, i) => ({ text, active: i === Math.min(1, words.length - 1) }));
  });

  protected set<K extends keyof CaptionOptions>(key: K, value: CaptionOptions[K]): void {
    this.emit({ ...this.caps(), [key]: value });
  }

  protected setEnabled(event: Event): void {
    this.set('enabled', isChecked(event));
  }

  protected setUppercase(event: Event): void {
    this.set('uppercase', isChecked(event));
  }

  protected setColor(event: Event): void {
    this.set('highlight', inputValue(event).toUpperCase());
  }

  protected resetToStyle(): void {
    this.emit({ ...STYLE_CAPTIONS[this.draft().options.style] });
  }

  private emit(captions: CaptionOptions): void {
    this.draftChange.emit({ options: { ...this.draft().options, captions } });
  }
}
