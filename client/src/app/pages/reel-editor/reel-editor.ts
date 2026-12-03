import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { STAGES, type StageName } from '../../../../../shared/types';
import { STAGE_LABELS } from '../../core/api.service';
import { CaptionsPanel } from './components/captions-panel/captions-panel';
import { FootagePanel, type ClipUpload } from './components/footage-panel/footage-panel';
import { RenderPanel } from './components/render-panel/render-panel';
import { ScriptPanel } from './components/script-panel/script-panel';
import { VoicePanel } from './components/voice-panel/voice-panel';
import { ReelEditorFacade } from './reel-editor.facade';

/** Live progress, preview, and one edit tab per generation step. */
@Component({
  selector: 'app-reel-editor',
  imports: [RouterLink, ScriptPanel, VoicePanel, FootagePanel, CaptionsPanel, RenderPanel],
  providers: [ReelEditorFacade],
  templateUrl: './reel-editor.html',
  styleUrl: './reel-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReelEditorPage {
  protected readonly facade = inject(ReelEditorFacade);
  private readonly router = inject(Router);

  /** route param, bound via withComponentInputBinding */
  readonly id = input.required<string>();
  /** ?tab= query param: which step's editor is open */
  readonly tab = input<string>();

  protected readonly stages = STAGES.map((s) => ({ id: s, label: STAGE_LABELS[s] ?? s }));
  protected readonly activeTab = computed<StageName>(() => {
    const t = this.tab();
    return STAGES.find((s) => s === t) ?? 'script';
  });
  protected readonly copied = signal(false);

  constructor() {
    // open the live connection for the reel in the URL (and reopen if the id changes)
    effect(() => this.facade.open(this.id()));
    effect(() => {
      if (this.facade.deleted()) void this.router.navigate(['/reels']);
    });
  }

  protected upload(e: ClipUpload): void {
    void this.facade.uploadClip(e.sceneIndex, e.file);
  }

  protected async copyCaption(): Promise<void> {
    await navigator.clipboard.writeText(this.facade.captionText());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }

  protected async remove(): Promise<void> {
    if (!confirm('Delete this reel and its video?')) return;
    if (await this.facade.deleteReel()) await this.router.navigate(['/reels']);
  }
}
