---
paths:
  - "src/**/*.sass"
---
# CSS / Styling Standards

## Syntax

- All styles use **indented Sass syntax (`.sass`)**, not `.scss` or `.css`. No braces or semicolons. Indentation is significant (2 spaces).
- This includes inline component styles: if a component uses `styles`, write them in indented syntax.
- Use `@use`, never `@import`.

```sass
@use 'tokens' as *

.movie-card
  display: grid
  gap: $space-2
  border-radius: $radius-md

  &__title
    font-size: 1rem
```

## Organisation

- `src/styles.sass`: global resets, base typography, and CSS custom properties (design tokens). Nothing component-specific.
- Component styles go in the component's own `.sass` file and rely on Angular's default emulated encapsulation.
- Don't use `::ng-deep` or `ViewEncapsulation.None`. Expose styling hooks via CSS custom properties or inputs instead.
- Use `:host` to style the component's root element (e.g. `:host` → `display: block`).
- Per-component stylesheets must stay under the 4kB warning budget (8kB hard error). If one grows past that, split the component or move shared rules into a partial.

## Design tokens

- Colors, spacing, radii, font sizes and shadows are tokens defined once as CSS custom properties in `styles.sass` (e.g. `--color-surface`, `--space-2`). Components use `var(--token)`. No hard-coded hex values or magic pixel numbers in components.
- Support light and dark themes through the tokens (`prefers-color-scheme` or a theme class on `<html>`).

## Naming and selectors

- Class names are kebab-case, BEM-style for parts and variants: `.movie-card`, `.movie-card__poster`, `.movie-card--featured`.
- Style by class only. No ID selectors, no element selectors beyond resets, no `!important`.
- Keep nesting at most 3 levels deep.

## Layout and responsiveness

- Mobile-first: base styles for small screens, `@media (min-width: ...)` to enhance.
- Use Grid for page layouts and the poster grid (`grid-template-columns: repeat(auto-fill, minmax(160px, 1fr))`) and Flexbox for one-dimensional alignment.
- Use relative units (`rem`, `%`, `fr`, `clamp()`) over fixed `px` for type and spacing.
- Posters keep their aspect ratio with `aspect-ratio: 2 / 3` and `object-fit: cover`, so layout doesn't shift while images load.

## Accessibility

- Text contrast meets WCAG AA (4.5:1 body, 3:1 large text).
- Never remove focus outlines without a visible `:focus-visible` replacement.
- Respect `prefers-reduced-motion` for transitions and animations.
