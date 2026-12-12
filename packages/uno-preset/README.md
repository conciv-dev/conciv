# @internal/uno-preset

## Overview

Private shared UnoCSS preset reused by other packages' `uno.config.ts` files, built with tsdown into `dist`. It holds only shared design: the theme, and the shortcuts and rules two packages or more use. A class one package needs is written in that package, with brackets where no utility fits. No new `.css` files or rules: a style is a class. The lint's `unocss/order` rule reads the repo-root `uno.config.ts` (`.oxlintrc.json` `settings.unocss.configPath`), which loads this preset from its source, so the lint needs no build of it. Source: [src/README.md](./src/README.md).

## Invariants

- Add a name to the preset only when two packages use it; when its users drop to one, it moves into that package.
- `exports` (`package.json`): `.`, `./theme`, `./colors` and `./plugin-sheet`, each `types` from `./src/<name>.ts`, `import` from `./dist/<name>.js`; private; peer `unocss`.

## Side Effects

- `build` script (`tsdown`, `tsdown.config.ts`): writes `dist/uno-preset.js`, `dist/theme.js`, `dist/colors.js` and `dist/plugin-sheet.js`, which plain `node` scripts and tsdown configs import (the source's `./x.js` specifiers do not resolve to `.ts` without a bundler)

## Verification

- Typecheck: `pnpm exec turbo run typecheck --filter=@internal/uno-preset` from the repo root
- Test: `pnpm exec turbo run test --filter=@internal/uno-preset` from the repo root
