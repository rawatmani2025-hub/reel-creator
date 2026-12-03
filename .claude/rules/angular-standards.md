# Angular Standards

Target: Angular 22, standalone APIs, signals-first.

## Components

- Generate with `ng generate component <path/name>`. Files use the new naming: `name.ts`, `name.html`, `name.sass`, `name.spec.ts`. No `.component` suffix, and the class is `Name`, not `NameComponent`.
- Standalone only. Never create an NgModule. Don't write `standalone: true` (it's the default).
- Selector prefix is `app-`, kebab-case: `app-movie-card`.
- Set `changeDetection: ChangeDetectionStrategy.OnPush` on every new component.
- Use external `templateUrl` / `styleUrl` unless the template is a few lines.
- Keep components small. If a template passes ~100 lines or a class owns unrelated state, split it.
- Members used only by the template are `protected`. Members fixed after construction are `readonly`.

## Inputs, outputs, queries

- Use the signal APIs: `input()`, `input.required()`, `output()`, `model()`, `viewChild()`, `contentChildren()`. Don't use `@Input`, `@Output`, `@ViewChild` or `EventEmitter`.
- Derive values with `computed()`. Don't copy inputs into other signals in `ngOnChanges`.

## Dependency injection

- Use `inject()`, not constructor parameters.
- Services: `@Injectable({ providedIn: 'root' })` unless deliberately scoped to a route or component.

## Signals and RxJS

- Signals for state. RxJS for event streams and HTTP.
- Bridge with `toSignal()` / `toObservable()` from `@angular/core/rxjs-interop`, or use `resource()` / `httpResource()` for request-driven data.
- For search-as-you-type: debounce (~300ms), `distinctUntilChanged`, and `switchMap` so stale requests are cancelled.
- Never `subscribe()` manually in a component without `takeUntilDestroyed()`. Prefer `toSignal` so nothing needs unsubscribing.
- Use `effect()` only for side effects that leave Angular (localStorage, logging, imperative DOM APIs), never to set other signals.

## Routing

- Routes in `app.routes.ts`, features lazy-loaded with `loadComponent` / `loadChildren`.
- Read route and query params with component input binding (`withComponentInputBinding()`) rather than injecting `ActivatedRoute` where possible.
- Every route gets a `title`.
- Include a wildcard `**` route for a not-found page.

## HTTP

- `provideHttpClient(withFetch())` in `app.config.ts`. Cross-cutting concerns (API key header, error mapping) go in functional interceptors (`HttpInterceptorFn`).
- Every data view handles **loading, error and empty** states explicitly.

## Forms

- Use typed reactive forms (`FormControl<string>`, `nonNullable`) or signal forms. Don't use template-driven `ngModel` for anything beyond trivial cases.

## Performance

- `@defer` for heavy below-the-fold content.
- `NgOptimizedImage` (`ngSrc`) for posters, with `width`/`height` or `fill`, and `priority` on the LCP image.
- Always `track` by a stable id in `@for`.
- Stay within the build budgets (500kB initial bundle warning, 4kB per component stylesheet warning).
