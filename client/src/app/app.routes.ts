import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/create/create').then((m) => m.CreatePage), title: 'New reel · Reel Creator' },
  { path: 'reels', loadComponent: () => import('./pages/history/history').then((m) => m.HistoryPage), title: 'My reels · Reel Creator' },
  { path: 'reels/:id', loadComponent: () => import('./pages/reel-editor/reel-editor').then((m) => m.ReelEditorPage), title: 'Reel · Reel Creator' },
  { path: '**', redirectTo: '' },
];
