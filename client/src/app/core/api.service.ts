import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import type {
  OptionsResponse,
  Reel,
  ReelInput,
  CreateOptions,
  ReelPatch,
  RegenerateRequest,
} from '../../../../shared/types';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  options() {
    return this.http.get<OptionsResponse>('/api/options');
  }
  list() {
    return this.http.get<Reel[]>('/api/reels');
  }
  create(input: ReelInput, options: CreateOptions) {
    return this.http.post<Reel>('/api/reels', { input, options });
  }
  patch(id: string, patch: ReelPatch) {
    return this.http.patch<Reel>(`/api/reels/${id}`, patch);
  }
  regenerate(id: string, req: RegenerateRequest) {
    return this.http.post<Reel>(`/api/reels/${id}/regenerate`, req);
  }
  /** Send the file as the raw request body; the browser sets Content-Type from the file. */
  uploadClip(id: string, sceneIndex: number, file: File) {
    return this.http.post<Reel>(`/api/reels/${id}/scenes/${sceneIndex}/upload`, file, {
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
    });
  }
  delete(id: string) {
    return this.http.delete<void>(`/api/reels/${id}`);
  }

  downloadUrl(reel: Reel) {
    return `/api/reels/${reel.id}/download`;
  }
  videoUrl(reel: Reel) {
    return reel.videoFile ? `/media/${reel.id}/${reel.videoFile}?v=${encodeURIComponent(reel.renderedAt ?? '')}` : null;
  }
  /** a scene's clip file ("clips/..."); names are unique per fetch, so no cache-busting needed */
  clipUrl(reelId: string, file: string) {
    return `/media/${reelId}/${file}`;
  }
  thumbUrl(reel: Reel) {
    return reel.thumbFile ? `/media/${reel.id}/${reel.thumbFile}?v=${encodeURIComponent(reel.renderedAt ?? '')}` : null;
  }

  /** Live updates of one reel via Server-Sent Events. Completes if the reel is deleted. */
  watch(id: string): Observable<Reel> {
    return new Observable<Reel>((sub) => {
      const es = new EventSource(`/api/reels/${id}/events`);
      es.onmessage = (e) => sub.next(JSON.parse(e.data) as Reel);
      es.addEventListener('deleted', () => sub.complete());
      // EventSource reconnects by itself after network errors; only a closed stream is fatal.
      es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) sub.error(new Error('Lost connection to the server.'));
      };
      return () => es.close();
    });
  }
}

/** The server sends `{ error: "..." }`; fall back to a generic message. */
export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Cannot reach the server. Is it running (npm run dev)?';
    return (err.error as { error?: string } | null)?.error ?? `Request failed (${err.status}).`;
  }
  return err instanceof Error ? err.message : String(err);
}

export const STAGE_LABELS: Record<string, string> = {
  script: 'Script',
  voice: 'Voiceover',
  visuals: 'Footage',
  captions: 'Captions',
  render: 'Render',
};
