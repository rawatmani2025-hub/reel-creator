import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Reel } from '../../../../../shared/types';
import { ApiService, errorMessage } from '../../core/api.service';

@Component({
  selector: 'app-history',
  imports: [RouterLink, DatePipe],
  templateUrl: './history.html',
  styleUrl: './history.scss',
})
export class HistoryPage {
  readonly api = inject(ApiService);
  readonly reels = signal<Reel[] | null>(null);
  readonly error = signal<string | null>(null);

  constructor() {
    this.api.list().subscribe({
      next: (r) => this.reels.set(r),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  label(r: Reel): string {
    return r.script?.title ?? (r.input.text.length > 60 ? `${r.input.text.slice(0, 57)}…` : r.input.text);
  }
}
