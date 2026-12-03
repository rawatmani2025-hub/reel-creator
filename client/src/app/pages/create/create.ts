import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { InputMode, OptionsResponse, ReelLength, ReelStyle } from '../../../../../shared/types';
import { ApiService, errorMessage } from '../../core/api.service';

const MODES: { id: InputMode; label: string; hint: string; placeholder: string }[] = [
  {
    id: 'topic',
    label: 'Topic',
    hint: 'The AI writes the whole script.',
    placeholder: 'e.g. Why octopuses have three hearts',
  },
  {
    id: 'script',
    label: 'My script',
    hint: 'Your words are read as written and split into scenes.',
    placeholder: 'Paste the exact narration you want spoken…',
  },
  {
    id: 'prompt',
    label: 'Prompt',
    hint: 'Give the AI instructions: audience, angle, call to action…',
    placeholder: 'e.g. A 30-second motivational reel for students before exams, ending with "You got this."',
  },
];

@Component({
  selector: 'app-create',
  imports: [FormsModule],
  templateUrl: './create.html',
  styleUrl: './create.scss',
})
export class CreatePage {
  private api = inject(ApiService);
  private router = inject(Router);

  readonly modes = MODES;
  readonly options = signal<OptionsResponse | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  readonly mode = signal<InputMode>('topic');
  readonly text = signal('');
  readonly style = signal<ReelStyle>('informative');
  readonly lengthSec = signal<ReelLength>(30);
  readonly voice = signal('kokoro:af_heart');
  readonly music = signal<string | null>(null);

  readonly wordCount = computed(() => this.text().split(/\s+/).filter((w) => w.length > 0).length);
  readonly modeInfo = computed(() => MODES.find((m) => m.id === this.mode())!);
  /** topic/prompt need the local LLM */
  readonly needsLlm = computed(() => this.mode() !== 'script' && this.options()?.capabilities.llm === false);
  readonly canSubmit = computed(() => !this.submitting() && this.text().trim().length >= 3 && !!this.options() && !this.needsLlm());

  constructor() {
    this.api.options().subscribe({
      next: (o) => {
        this.options.set(o);
        if (!o.capabilities.llm) this.mode.set('script');
        if (!o.voices.some((v) => v.id === this.voice())) this.voice.set(o.voices[0]?.id ?? '');
      },
      error: (e) => this.loadError.set(errorMessage(e)),
    });
  }

  submit() {
    if (!this.canSubmit()) return;
    this.submitting.set(true);
    this.error.set(null);
    this.api
      .create(
        { mode: this.mode(), text: this.text().trim() },
        { style: this.style(), lengthSec: this.lengthSec(), voice: this.voice(), music: this.music() },
      )
      .subscribe({
        next: (reel) => this.router.navigate(['/reels', reel.id]),
        error: (e) => {
          this.error.set(errorMessage(e));
          this.submitting.set(false);
        },
      });
  }
}
