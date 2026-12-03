---
paths:
  - "src/**/*.html"
---
# HTML Template Standards

Templates are formatted by Prettier with the Angular parser.

## Control flow

- Use the built-in control flow: `@if`, `@else`, `@for`, `@empty`, `@switch`, `@defer`, `@let`. Never `*ngIf`, `*ngFor`, `*ngSwitch`.
- Every `@for` has a `track` on a stable unique id (`track movie.id`), never `$index` for data lists.
- Use `@empty` for the "no results" state.

```html
@if (isLoading()) {
  <app-spinner />
} @else if (error()) {
  <p role="alert">{{ error() }}</p>
} @else {
  <ul class="results">
    @for (movie of movies(); track movie.id) {
      <li><app-movie-card [movie]="movie" /></li>
    } @empty {
      <li>No movies found for "{{ query() }}".</li>
    }
  </ul>
}
```

## Bindings

- Call signals in templates: `movies()`, not `movies`.
- Keep templates declarative. No complex expressions, arithmetic or method calls with side effects. Move logic into `computed()` signals or pure pipes.
- Use `[class.name]` / `[style.prop]` bindings rather than `ngClass` / `ngStyle`.
- Use self-closing tags for components with no content: `<app-movie-card [movie]="m" />`.
- Event handlers are named for intent: `(click)="selectMovie(movie)"`, not `(click)="onClick()"`.

## Semantics and accessibility

- Use semantic elements: `<header>`, `<nav>`, `<main>`, `<section>`, `<article>` (each movie card), `<ul>`/`<li>` for lists, `<button>` for actions, `<a routerLink>` for navigation. Never a clickable `<div>`.
- One `<h1>` per page, with headings in order and no skipped levels.
- Every form control has a visible `<label>` (or `aria-label` when a visual label really isn't possible). The search input uses `type="search"`.
- Every `<img>` has meaningful `alt` (movie title + "poster"), or `alt=""` if decorative. Use `ngSrc` (NgOptimizedImage) for posters and provide a fallback image when a poster is missing.
- Announce async results and errors: `role="status"` / `aria-live="polite"` for result counts, `role="alert"` for errors.
- Everything works with keyboard only, and focus order follows visual order.

## Safety

- Rely on Angular's interpolation escaping. Don't bind untrusted content to `[innerHTML]`, and never bypass the sanitizer (`bypassSecurityTrust*`) for API data.
- External links use `target="_blank" rel="noopener noreferrer"`.
