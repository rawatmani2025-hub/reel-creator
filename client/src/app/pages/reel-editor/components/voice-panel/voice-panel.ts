import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SPEED_RANGE, type Choice, type Reel } from '../../../../../../../shared/types';
import { inputNumber, inputValue } from '../../../../shared/dom';
import { estimateSeconds, type EditorDraft } from '../../editor-draft';

interface VoiceRow {
  readonly key: string;
  readonly narration: string;
  /** recorded length, or null when this scene will be (re)recorded on the next update */
  readonly seconds: number | null;
  readonly estimate: number;
}

/** Voiceover tab: voice, pace, and what each scene's recording looks like. */
@Component({
  selector: 'app-voice-panel',
  templateUrl: './voice-panel.html',
  styleUrl: './voice-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoicePanel {
  readonly draft = input.required<EditorDraft>();
  readonly reel = input.required<Reel>();
  readonly voices = input<readonly Choice[]>([]);
  readonly locked = input(false);

  readonly draftChange = output<Partial<EditorDraft>>();
  readonly rerecord = output<void>();

  protected readonly speed = SPEED_RANGE;

  protected readonly rows = computed<VoiceRow[]>(() => {
    const d = this.draft();
    const saved = this.reel().script?.scenes ?? [];
    return d.scenes.map((s) => {
      const old = s.from !== undefined ? saved[s.from] : undefined;
      // same key format as the server's voice step: the recording is reused only if all three match
      const key = `${d.options.voice}|${d.options.voiceSpeed}|${s.narration.trim()}`;
      const recorded = old?.audioKey === key ? old.audioSec : undefined;
      return {
        key: s.key,
        narration: s.narration,
        seconds: recorded ?? null,
        estimate: estimateSeconds(s.narration, d.options.voiceSpeed),
      };
    });
  });
  protected readonly total = computed(() =>
    this.rows().reduce((sum, r) => sum + (r.seconds ?? r.estimate) + 0.25, 0),
  );
  protected readonly pending = computed(() => this.rows().filter((r) => r.seconds === null).length);

  protected setVoice(event: Event): void {
    this.draftChange.emit({ options: { ...this.draft().options, voice: inputValue(event) } });
  }

  protected setSpeed(event: Event): void {
    this.draftChange.emit({ options: { ...this.draft().options, voiceSpeed: Math.round(inputNumber(event) * 100) / 100 } });
  }

  protected resetSpeed(): void {
    this.draftChange.emit({ options: { ...this.draft().options, voiceSpeed: 1 } });
  }
}
