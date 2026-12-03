# TypeScript Standards

TypeScript ~6.0. Formatting is Prettier (printWidth 100, single quotes). Run `npx prettier --write .` and don't hand-format against it.

## Compiler checks

The project enables `noImplicitOverride`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns` and `noFallthroughCasesInSwitch`. Code must compile cleanly under them:

- Add `override` when overriding a base member.
- Read index-signature properties with bracket access: `params['id']`, not `params.id`.
- Every code path of a function with a return type returns a value.

Write code as if `strict: true` is on: no implicit `any`, handle `null`/`undefined` explicitly.

## Types

- **No `any`.** Use `unknown` and narrow it, or a proper type.
- Model API data with `interface`s in `core/models/*.model.ts`. Use `type` for unions, mapped and utility types.
- Separate the raw API response type (`MovieApiResponse`) from the app model (`Movie`) and map between them in the service.
- Prefer string-literal unions over `enum`s: `type SortOrder = 'popularity' | 'rating' | 'release'`.
- Use `readonly` for properties and `ReadonlyArray<T>` / `readonly T[]` for data that shouldn't be mutated.
- Annotate return types of exported functions and public service methods.
- Avoid non-null assertions (`!`) and `as` casts. If one is truly needed, add a comment saying why it's safe.

## Naming

- Files: kebab-case (`movie-api.ts`, `movie.model.ts`).
- Classes, interfaces, types: PascalCase. No `I` prefix on interfaces.
- Variables, functions, methods: camelCase. Observables may end in `$`. Signals don't get a suffix.
- Constants that are true module-level constants: UPPER_SNAKE_CASE.
- Booleans read as questions: `isLoading`, `hasResults`.

## Style

- `const` by default, `let` only when reassigned, never `var`.
- `===` / `!==` only.
- Use optional chaining (`?.`) and nullish coalescing (`??`). Don't use `||` for defaults when `0` or `''` are valid values.
- `async`/`await` for one-off promises. Observables for streams and HTTP.
- Small, pure functions. Keep logic out of components and in services or plain functions that are easy to test.
- Named exports only, no default exports.
- Imports grouped: Angular, third-party, then app. No unused imports.
- No `console.log` in committed code.
