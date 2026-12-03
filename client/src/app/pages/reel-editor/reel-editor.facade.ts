import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, firstValueFrom, of, type Subscription } from 'rxjs';
import { STAGES, type Reel, type RegenerateRequest, type StageName } from '../../../../../shared/types';
import { ApiService, errorMessage } from '../../core/api.service';
import { changesVideo, draftFromReel, parseHashtags, patchFromDraft, sameDraft, type EditorDraft } from './editor-draft';

/** Largest upload the server accepts. */
const MAX_UPLOAD_BYTES = 300 * 1024 * 1024;

/**
 * State and actions of the reel editor. Holds the live reel (pushed by the
 * server while it generates) and one draft of all edits across the tabs,
 * saved together.
 */
@Injectable()
export class ReelEditorFacade {
  private readonly api = inject(ApiService);
  private watching?: Subscription;

  private readonly _reel = signal<Reel | null>(null);
  private readonly _draft = signal<EditorDraft | null>(null);
  private readonly _notFound = signal(false);
  private readonly _deleted = signal(false);
  private readonly _actionError = signal<string | null>(null);
  private readonly _working = signal(false);

  readonly reel = this._reel.asReadonly();
  readonly draft = this._draft.asReadonly();
  readonly notFound = this._notFound.asReadonly();
  /** the reel was deleted (here or elsewhere) */
  readonly deleted = this._deleted.asReadonly();
  readonly actionError = this._actionError.asReadonly();
  readonly options = toSignal(this.api.options().pipe(catchError(() => of(null))), { initialValue: null });

  private readonly saved = computed(() => {
    const r = this._reel();
    return r ? draftFromReel(r) : null;
  });
  readonly isBusy = computed(() => ['queued', 'running'].includes(this._reel()?.status ?? ''));
  /** controls are disabled while generating or while a request is in flight */
  readonly isLocked = computed(() => this.isBusy() || this._working());
  readonly isDirty = computed(() => {
    const d = this._draft();
    const s = this.saved();
    return !!d && !!s && !sameDraft(d, s);
  });
  /** unsaved edits that change the video itself (not only the post text) */
  readonly hasVideoEdits = computed(() => {
    const d = this._draft();
    const s = this.saved();
    return !!d && !!s && changesVideo(d, s);
  });
  /** saved edits not yet in the video */
  readonly needsUpdate = computed(() => !!this._reel()?.staleFrom && !!this._reel()?.videoFile && !this.isBusy());
  readonly runningStage = computed(() => {
    const r = this._reel();
    return r ? STAGES.map((s) => ({ id: s, ...r.stages[s] })).find((s) => s.status === 'running') : undefined;
  });
  readonly videoUrl = computed(() => {
    const r = this._reel();
    return r ? this.api.videoUrl(r) : null;
  });
  readonly downloadUrl = computed(() => {
    const r = this._reel();
    return r ? this.api.downloadUrl(r) : '';
  });
  readonly mediaBase = computed(() => `/media/${this._reel()?.id ?? ''}/`);
  /** credit lines required by image licenses (CC BY / BY-SA), one per distinct image */
  readonly credits = computed(() => [
    ...new Set((this._reel()?.script?.scenes ?? []).flatMap((s) => (s.clip?.attribution ? [s.clip.attribution] : []))),
  ]);
  /** title, description, hashtags and credits, ready to paste into a post */
  readonly captionText = computed(() => {
    const d = this._draft();
    if (!d) return '';
    const tags = parseHashtags(d.hashtags).map((h) => `#${h}`).join(' ');
    const credits = this.credits().length ? `Credits:\n${this.credits().join('\n')}` : '';
    return [d.title, d.description, tags, credits].filter(Boolean).join('\n\n');
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.watching?.unsubscribe());
  }

  /** Follow one reel's live updates. */
  open(id: string): void {
    this.watching?.unsubscribe();
    this._notFound.set(false);
    this._deleted.set(false);
    this.watching = this.api.watch(id).subscribe({
      next: (r) => this.receive(r),
      error: () => this._notFound.set(true),
      complete: () => this._deleted.set(true),
    });
  }

  /** New server state: keep the user's unsaved edits, otherwise follow the server. */
  private receive(reel: Reel): void {
    const keepDraft = this.isDirty();
    this._reel.set(reel);
    if (!keepDraft || !this._draft()) this._draft.set(draftFromReel(reel));
  }

  updateDraft(change: Partial<EditorDraft>): void {
    const d = this._draft();
    if (d) this._draft.set({ ...d, ...change });
  }

  discard(): void {
    const r = this._reel();
    if (r) this._draft.set(draftFromReel(r));
  }

  save(): Promise<void> {
    return this.run(() => this.persist());
  }

  /** Save, then redo every step the edits affect. */
  saveAndUpdate(): Promise<void> {
    return this.run(async () => {
      const reel = await this.persist();
      if (reel.staleFrom) await this.enqueue({ stage: reel.staleFrom });
    });
  }

  /** Bring the video up to date with saved edits. */
  updateVideo(): Promise<void> {
    return this.regenerate({ stage: this._reel()?.staleFrom ?? 'render' });
  }

  writeNewScript(): Promise<void> {
    return this.run(async () => {
      this.discardScriptEdits();
      await this.persist();
      await this.enqueue({ stage: 'script', force: true });
    });
  }

  newClip(sceneIndex: number): Promise<void> {
    return this.regenerate({ stage: 'visuals', force: true, sceneIndex });
  }

  rerecordVoice(): Promise<void> {
    return this.regenerate({ stage: 'voice', force: true });
  }

  renderAgain(): Promise<void> {
    return this.regenerate({ stage: 'render', force: true });
  }

  /** Re-run from the step that failed. */
  retry(): Promise<void> {
    const r = this._reel();
    const failed: StageName = STAGES.find((s) => r?.stages[s].status === 'failed') ?? 'script';
    return this.regenerate({ stage: failed });
  }

  /** Replace a scene's visual with the user's own video or image. */
  uploadClip(sceneIndex: number, file: File): Promise<void> {
    if (file.size > MAX_UPLOAD_BYTES) {
      this._actionError.set('That file is over 300 MB. Trim or compress it first.');
      return Promise.resolve();
    }
    return this.run(async () => {
      await this.persist();
      const id = this.requireReel().id;
      this._reel.set(await firstValueFrom(this.api.uploadClip(id, sceneIndex, file)));
    });
  }

  /** Returns true once the reel is gone. */
  async deleteReel(): Promise<boolean> {
    let ok = false;
    await this.run(async () => {
      await firstValueFrom(this.api.delete(this.requireReel().id));
      ok = true;
    });
    return ok;
  }

  // --- internals ---

  private regenerate(req: RegenerateRequest): Promise<void> {
    return this.run(async () => {
      await this.persist();
      await this.enqueue(req);
    });
  }

  private async enqueue(req: RegenerateRequest): Promise<void> {
    this._reel.set(await firstValueFrom(this.api.regenerate(this.requireReel().id, req)));
  }

  /** Save the draft if it has changes; returns the latest reel. */
  private async persist(): Promise<Reel> {
    const r = this.requireReel();
    const d = this._draft();
    if (!d || !this.isDirty()) return r;
    const reel = await firstValueFrom(this.api.patch(r.id, patchFromDraft(d, !!r.script)));
    this._reel.set(reel);
    this._draft.set(draftFromReel(reel));
    return reel;
  }

  /** A new script replaces the scenes and post text, but keeps voice, caption and music choices. */
  private discardScriptEdits(): void {
    const d = this._draft();
    const s = this.saved();
    if (d && s) this._draft.set({ ...s, options: d.options });
  }

  private requireReel(): Reel {
    const r = this._reel();
    if (!r) throw new Error('The reel is not loaded yet.');
    return r;
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this._actionError.set(null);
    this._working.set(true);
    try {
      await action();
    } catch (e) {
      this._actionError.set(errorMessage(e));
    } finally {
      this._working.set(false);
    }
  }
}
