import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { ClipSource, Reel } from '../../../../../../../shared/types';
import { inputValue } from '../../../../shared/dom';
import type { EditorDraft, SceneDraft } from '../../editor-draft';

export interface ClipUpload {
  readonly sceneIndex: number;
  readonly file: File;
}

interface FootageRow {
  readonly draft: SceneDraft;
  /** the scene's current visual, if it keeps one */
  readonly clip?: ClipSource;
  /** a new visual will be searched on the next update */
  readonly willSearch: boolean;
}

const LABELS: Record<ClipSource['provider'], string> = {
  library: 'Your footage folder',
  upload: 'Your upload',
  pexels: 'Pexels video',
  pixabay: 'Pixabay video',
  openverse: 'Openverse image',
  generated: 'Animated background',
};

/** Footage tab: each scene's visual, search words, new clip, upload, or plain background. */
@Component({
  selector: 'app-footage-panel',
  templateUrl: './footage-panel.html',
  styleUrl: './footage-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FootagePanel {
  readonly draft = input.required<EditorDraft>();
  readonly reel = input.required<Reel>();
  /** "/media/<id>/": where clip files are served */
  readonly mediaBase = input.required<string>();
  /** automatic source, e.g. "Openverse images" */
  readonly sourceLabel = input('');
  readonly credits = input<readonly string[]>([]);
  readonly locked = input(false);

  readonly draftChange = output<Partial<EditorDraft>>();
  readonly newClip = output<number>();
  readonly upload = output<ClipUpload>();

  protected readonly labels = LABELS;
  protected readonly accept = 'video/mp4,video/quicktime,video/webm,video/x-matroska,image/jpeg,image/png,image/webp';

  protected readonly rows = computed<FootageRow[]>(() => {
    const saved = this.reel().script?.scenes ?? [];
    return this.draft().scenes.map((s) => {
      const old = s.from !== undefined ? saved[s.from] : undefined;
      if (s.useBackground) return { draft: s, clip: { provider: 'generated', kind: 'none', query: s.visualQuery }, willSearch: false };
      const clip = old?.clip;
      const keeps = !!clip && (clip.provider === 'upload' || clip.query === s.visualQuery.trim());
      return { draft: s, clip: keeps ? clip : undefined, willSearch: !keeps };
    });
  });

  protected setQuery(index: number, event: Event): void {
    this.setScene(index, { visualQuery: inputValue(event), useBackground: false });
  }

  protected useBackground(index: number): void {
    this.setScene(index, { useBackground: true });
  }

  protected pick(index: number, picker: HTMLInputElement): void {
    const file = picker.files?.[0];
    picker.value = ''; // allow picking the same file again later
    if (file) this.upload.emit({ sceneIndex: index, file });
  }

  private setScene(index: number, change: Partial<SceneDraft>): void {
    this.draftChange.emit({ scenes: this.draft().scenes.map((s, i) => (i === index ? { ...s, ...change } : s)) });
  }
}
