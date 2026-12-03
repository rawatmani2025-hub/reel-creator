# Architecture

Movie Finder is a standalone Angular 22 single-page app. There are no NgModules and no backend in this repo. The app talks to a third-party movie API over HTTP.

## Data flow

Every feature is built in four layers. Data flows down through them, and user events flow back up:

```
  Services (many)        MovieApi   GenreApi   WatchlistStorage ...
        │                    └──────────┼──────────┘
        ▼                               ▼
  Facade (one per feature)        SearchFacade
        │                               │
        ▼                               ▼
  Smart component (page)          SearchPage
        │                      ┌────────┼──────────┐
        ▼                      ▼        ▼          ▼
  Dumb components (many)   SearchBar  MovieGrid  Pagination
```

- **Down:** services → facade (combines them into state) → smart component (reads facade signals) → dumb components (`input()`).
- **Up:** dumb components emit `output()` events → smart component calls a facade method → facade calls the services and updates its state → new state flows back down.

A layer only talks to the layer directly next to it. No layer is skipped.

### 1. Services: data access

- Live in `core/services/`, `@Injectable({ providedIn: 'root' })`.
- Each one does one job: an API client (`MovieApi`), storage (`WatchlistStorage`), etc. All HTTP lives here. Map raw API responses to the app's models in `core/models` so API shapes never leak upward.
- **Stateless.** Return `Observable`s / `Promise`s. Hold no UI state.
- Never inject another feature's facade or any component.

### 2. Facade: feature state and orchestration

- One facade per feature, in the feature folder: `features/search/search.facade.ts`.
- The **only** thing a smart component injects for data. It hides how many services exist and how they're combined.
- Injects as many services as the feature needs and orchestrates them (combining calls, debouncing search, caching, error mapping).
- Owns the feature's state in private `signal()`s and exposes it **read-only**: `asReadonly()` and `computed()` (e.g. `movies`, `isLoading`, `error`, `hasResults`).
- Exposes intent-named methods for actions: `search(query)`, `goToPage(n)`, `toggleWatchlist(id)`. Components never set facade state directly.
- Provided on the feature's route (`providers: [SearchFacade]` in the route config), so its state lives as long as the feature does. Use `providedIn: 'root'` only for state that must survive leaving the feature, such as the watchlist.
- No DOM, template or router-view concerns. A facade never injects a component.

### 3. Smart component: one per route

- The routed page component: `features/search/search-page.ts`.
- Injects **only its facade**: never services and never `HttpClient`. It may also inject `Router` for navigation and receive route params through component input binding.
- Reads facade signals and passes them to dumb components through inputs.
- Handles dumb components' outputs by calling facade methods.
- Composes the layout and contains almost no logic of its own.

### 4. Dumb components: presentation

- Live in `features/<feature>/components/`, or in `shared/components/` when used by more than one feature.
- Receive everything through `input()` and report user actions through `output()`. **They inject nothing that provides data** (no services, no facades, no store).
- No HTTP and no knowledge of where data comes from. They render inputs and emit events.
- Small, reusable and `OnPush`. They're easy to test in isolation.

## Folder layout

```
src/
├── main.ts                    # bootstraps App with appConfig
├── styles.sass                # global styles, design tokens
└── app/
    ├── app.ts / app.html / app.sass / app.spec.ts   # root shell (header, <router-outlet>)
    ├── app.config.ts          # app-wide providers
    ├── app.routes.ts          # top-level routes (lazy-loaded features)
    ├── core/
    │   ├── models/            # app models (movie.model.ts)
    │   ├── services/          # layer 1: stateless data services (movie-api.ts)
    │   └── interceptors/      # functional HTTP interceptors
    ├── shared/
    │   ├── components/        # layer 4: dumb components used by several features
    │   └── pipes/             # pure pipes
    └── features/
        ├── search/
        │   ├── search.facade.ts            # layer 2
        │   ├── search-page.ts / .html / .sass  # layer 3: smart component
        │   ├── search.routes.ts
        │   └── components/                 # layer 4: dumb components for this feature
        │       ├── search-bar/
        │       ├── movie-grid/
        │       └── pagination/
        └── movie-detail/
            ├── movie-detail.facade.ts
            ├── movie-detail-page.ts / .html / .sass
            └── components/
```

## Dependency rules

| Layer | May inject / import | Must not |
|---|---|---|
| Service | `HttpClient`, other services, `core/models` | facades, components |
| Facade | services, `core/models` | components, other features' facades |
| Smart component | its own facade, `Router`, dumb components | services, `HttpClient` |
| Dumb component | `core/models` (types), other dumb components, pipes | services, facades |

- Features never import from each other. Move shared code to `shared/` or `core/`.
- `core` never imports from `features` or `shared`.

## Other rules

- **Lazy-load every feature route** with `loadComponent`, or `loadChildren` for features with sub-routes.
- **App-wide providers live in `app.config.ts`**, e.g. `provideHttpClient(withFetch(), withInterceptors([...]))`.
- **State lives in facades as signals.** Dumb components may keep purely visual local state (e.g. "dropdown open"). Don't add a state library (NgRx etc.) unless the app clearly outgrows facades.
- **URL as state:** the search query, filters and page number go in query params so results are linkable and survive reload. The smart component reads them and passes them to the facade.

## Configuration and secrets

- API base URLs and keys are read from configuration, never hard-coded in components.
- **Never commit secrets** (API keys, tokens) to any file, including README.md, `.mcp.json` or environment files. `.mcp.json` is git-ignored. GitHub push protection rejects commits containing tokens.
- A key shipped to the browser is public. If the movie API requires a private key, put a proxy in front of it rather than embedding the key.
