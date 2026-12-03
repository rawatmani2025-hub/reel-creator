---
paths:
  - "src/**/*.spec.ts"
---
# Testing Standards

Unit tests run on **Vitest** in jsdom via `@angular/build:unit-test`. This is not Karma/Jasmine: use Vitest APIs (`vi.fn()`, `vi.spyOn()`, `vi.useFakeTimers()`), not `jasmine.createSpy` or `spyOn`.

## Commands

- All tests: `npm test`
- Single run (CI / before committing): `ng test --watch=false`
- One file: `ng test --include src/app/path/to/file.spec.ts`
- By name: `ng test --filter "shows empty state"`

## What to test

- Every service, facade, component, pipe, guard and interceptor has a co-located `name.spec.ts`. Test each layer in isolation, mocking only the layer directly below it (see the data flow in `architecture.md`).
- **Services:** request URLs and params, mapping from API response to app model, and error handling. Use `provideHttpClient()` + `provideHttpClientTesting()` and `HttpTestingController`, and finish with `httpMock.verify()`. Never hit the real API.
- **Facades:** mock the services with `vi.fn()` returning `of(...)` / `throwError(...)`. Call facade methods and assert the exposed signals (`movies()`, `isLoading()`, `error()`) through the loading → success and loading → error transitions. Use fake timers to check that search debouncing works and stale requests are cancelled.
- **Smart components:** provide a mock facade (signals plus `vi.fn()` methods). Check that facade state reaches the dumb components, and that dumb-component outputs call the right facade method.
- **Dumb components:** no providers needed. Set inputs with `fixture.componentRef.setInput()` and test the rendered DOM: loading, error, empty and populated states. Assert outputs by subscribing to the output.
- Don't test Angular itself, or private implementation details.

## Structure

- Arrange / Act / Assert, one behavior per test.
- Test names describe behavior: `it('shows "No movies found" when the search returns no results')`.
- Configure with `TestBed.configureTestingModule({ imports: [ComponentUnderTest], providers: [...] })`. Standalone components go in `imports`.
- Mock dependencies with providers (`{ provide: MovieApi, useValue: { search: vi.fn() } }`). Keep test data in small factory functions (`createMovie({ title: 'Alien' })`), not large inline objects.
- Call `await fixture.whenStable()` after changes, since the app is zoneless.
- Query the DOM by role, label or text where possible, not by CSS class.
- No `fdescribe` / `fit` / `.only` and no skipped tests in committed code.

## Housekeeping

- `src/app/app.spec.ts` currently asserts the placeholder "Hello, movie-finder" heading. Update or remove that test when the placeholder template is replaced.
- A change isn't done until `ng test --watch=false` and `npm run build` both pass.
