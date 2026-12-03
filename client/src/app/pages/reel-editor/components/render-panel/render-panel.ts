import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import type { Choice, Reel } from '../../../../../../../shared/types';
import { inputNumber, inputValue } from '../../../../shared/dom';
import type { EditorDraft } from '../../editor-draft';

/** Render tab: background music and its volume, output details, render again. */
@Component({
  selector: 'app-render-panel',
  imports: [DatePipe],
  templateUrl: './render-panel.html',
  styleUrl: './render-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RenderPanel {
  readonly draft = input.required<EditorDraft>();
  readonly reel = input.required<Reel>();
  readonly music = input<readonly Choice[]>([]);
  readonly locked = input(false);

  readonly draftChange = output<Partial<EditorDraft>>();
  readonly renderAgain = output<void>();

  protected readonly volumePct = computed(() => Math.round(this.draft().options.musicVolume * 100));

  protected setMusic(event: Event): void {
    const id = inputValue(event);
    this.draftChange.emit({ options: { ...this.draft().options, music: id || null } });
  }

  protected setVolume(event: Event): void {
    this.draftChange.emit({ options: { ...this.draft().options, musicVolume: inputNumber(event) / 100 } });
  }
}
