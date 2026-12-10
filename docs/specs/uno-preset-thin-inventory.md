# uno-preset thin: every item, its users and its fate

Regenerated 2026-12-10 from `feat/design-tokens` 339ac243b1 (the main FIR-126 starts from): every export of `packages/uno-preset/src`, usage counted with ripgrep over `packages/` and `apps/` (`.ts`, `.tsx`, `.css`; the preset, `dist`, generated files and Markdown excluded). "Files" counts files outside the preset. Companion to `uno-preset-thin.md`; replaces the 2026-12-09 version.

Verdicts: **keep** (2+ packages, or preset machinery), **THEME** (stays as a theme value under a Wind4 key), **DELETE** (no user), **CUT** (spec decision), **PORT** (moves into the file or package named), **BRACKET** (a single-package data/aria state becomes an arbitrary variant at its call sites).

## Summary

| File                  | Lines | Keep | Theme | Delete or cut | Port |
| --------------------- | ----- | ---- | ----- | ------------- | ---- |
| `animation.ts`        | 47    | 1    | 0     | 0             | 0    |
| `blocklist.ts`        | 36    | 5    | 0     | 0             | 0    |
| `build-shadow-css.ts` | 23    | 1    | 0     | 0             | 0    |
| `chat.ts`             | 20    | 0    | 0     | 0             | 8    |
| `code-surface.ts`     | 20    | 0    | 0     | 0             | 7    |
| `colors.ts`           | 54    | 42   | 0     | 0             | 0    |
| `column.ts`           | 30    | 0    | 0     | 0             | 2    |
| `controls.ts`         | 75    | 6    | 0     | 0             | 32   |
| `density.ts`          | 27    | 0    | 0     | 0             | 2    |
| `duration.ts`         | 8     | 0    | 4     | 0             | 0    |
| `easing.ts`           | 8     | 0    | 3     | 0             | 1    |
| `effects.ts`          | 12    | 1    | 0     | 4             | 2    |
| `fab.ts`              | 27    | 0    | 0     | 0             | 14   |
| `fonts.ts`            | 7     | 0    | 3     | 0             | 0    |
| `gutter.ts`           | 30    | 1    | 0     | 2             | 9    |
| `inset.ts`            | 11    | 2    | 0     | 0             | 1    |
| `json-tree.ts`        | 70    | 0    | 0     | 0             | 1    |
| `loader.ts`           | 267   | 0    | 0     | 0             | 11   |
| `media.ts`            | 1     | 1    | 0     | 0             | 0    |
| `motion.ts`           | 114   | 22   | 0     | 12            | 35   |
| `optical.ts`          | 43    | 5    | 0     | 0             | 1    |
| `panel.ts`            | 14    | 3    | 0     | 0             | 0    |
| `radius.ts`           | 12    | 0    | 8     | 0             | 0    |
| `shadow.ts`           | 14    | 3    | 0     | 2             | 5    |
| `shortcuts.ts`        | 28    | 4    | 0     | 2             | 12   |
| `theme.ts`            | 30    | 1    | 0     | 0             | 0    |
| `trace.ts`            | 58    | 0    | 0     | 1             | 26   |
| `type-scale.ts`       | 25    | 4    | 6     | 3             | 1    |
| `typography.ts`       | 70    | 1    | 0     | 0             | 0    |
| `variants.ts`         | 111   | 15   | 0     | 5             | 37   |

Totals: 118 keep, 24 theme, 31 delete or cut, 207 port.

## `animation.ts`

| Item        | Kind | Files | Packages | Verdict                                               |
| ----------- | ---- | ----- | -------- | ----------------------------------------------------- |
| `keyframes` | key  | 0     | -        | keep (theme keyframes, used by kept motion shortcuts) |

## `blocklist.ts`

| Item                                    | Kind | Files | Packages | Verdict                    |
| --------------------------------------- | ---- | ----- | -------- | -------------------------- |
| `(raw) => BRACKET.test(raw)`            | rule | 0     | -        | keep (rewritten in Task 1) |
| `(raw) => MARGIN.test(raw)`             | rule | 0     | -        | keep (rewritten in Task 1) |
| `(raw) => VARIABLE_SHORTHAND.test(raw)` | rule | 0     | -        | keep (rewritten in Task 1) |
| `(raw) => TRANSPARENCY.test(raw)`       | rule | 0     | -        | keep (rewritten in Task 1) |
| `(raw) => PALETTE.test(raw)`            | rule | 0     | -        | keep (rewritten in Task 1) |

## `build-shadow-css.ts`

| Item               | Kind     | Files | Packages                                                                                                                                                                   | Verdict |
| ------------------ | -------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `buildPluginSheet` | function | 10    | plugins/design, plugins/insights, plugins/ios, plugins/page, plugins/recorder, plugins/tanstack, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard | keep    |

## `chat.ts`

| Item                     | Kind | Files | Packages          | Verdict                                                                       |
| ------------------------ | ---- | ----- | ----------------- | ----------------------------------------------------------------------------- |
| `gap-chat-turn`          | key  | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/styled/thread.tsx                     |
| `mask-fade-y`            | key  | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/styled/reasoning.tsx                  |
| `mask-fade-right`        | key  | 1     | ui-kit-chat-tools | PORT inline -> packages/ui-kit-chat-tools/src/styled/tools/search-matches.tsx |
| `bg-shimmer-text`        | key  | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/styled/shimmer.ts                     |
| `word-spacing-tight`     | key  | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/styled/harness-model-selector.tsx     |
| `max-w-available`        | key  | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/styled/harness-model-selector.tsx     |
| `content-data-label`     | key  | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/styled/harness-model-selector.tsx     |
| `/^code-surface-gap-2$/` | rule | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/styled/markdown-renderer.tsx          |

## `code-surface.ts`

| Item                                   | Kind | Files | Packages          | Verdict                                                                       |
| -------------------------------------- | ---- | ----- | ----------------- | ----------------------------------------------------------------------------- |
| `shiki-paintless`                      | rule | 3     | ui-kit-chat       | PORT -> classes module in packages/ui-kit-chat                                |
| `diffs-overflow-clip`                  | rule | 1     | ui-kit-chat-tools | PORT inline -> packages/ui-kit-chat-tools/src/styled/tools/search-matches.tsx |
| `/^diffs-line-(\d+(?:\.\d+)?)$/`       | rule | 1     | ui-kit-chat-tools | PORT inline -> packages/ui-kit-chat-tools/src/styled/tools/search-matches.tsx |
| `/^diffs-gap-(\d+(?:\.\d+)?)$/`        | rule | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/tools/styled/code-block.tsx           |
| `/^diffs-gap-block-(\d+(?:\.\d+)?)$/`  | rule | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/tools/styled/code-block.tsx           |
| `/^clamp-fade-from-chat-([a-z\d-]+)$/` | rule | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/tools/styled/code-block.tsx           |
| `/^max-h-headed-(\d+)lh$/`             | rule | 1     | ui-kit-chat       | PORT inline -> packages/ui-kit-chat/src/tools/styled/code-block.tsx           |

## `colors.ts`

| Item             | Kind | Files | Packages                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Verdict                                   |
| ---------------- | ---- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `bg-base`        | key  | 47    | frontend-defaults, plugins/insights, plugins/page, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | keep (closed color set, design-tokens.md) |
| `bg-secondary`   | key  | 46    | apps/site, brand, frontend-defaults, plugins/page, ui-kit-chat, ui-kit-chat-tools                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `bg-raised`      | key  | 2     | frontend-defaults, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | keep (closed color set, design-tokens.md) |
| `bg-sunken`      | key  | 18    | frontend-defaults, plugins/test-runner, ui-kit-chat, ui-kit-system, ui-kit-tap, ui-kit-terminal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | keep (closed color set, design-tokens.md) |
| `bg-hover`       | key  | 44    | frontend-app-api, frontend-defaults, plugins/insights, plugins/recorder, plugins/try-it, ui-kit-chat, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | keep (closed color set, design-tokens.md) |
| `bg-active`      | key  | 47    | frontend-app-api, frontend-defaults, plugins/insights, plugins/page, ui-kit-chat, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | keep (closed color set, design-tokens.md) |
| `bg-backdrop`    | key  | 2     | ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | keep (closed color set, design-tokens.md) |
| `color-base`     | key  | 133   | apps/storybook, frontend-app-api, frontend-defaults, plugins/insights, plugins/page, plugins/recorder, plugins/tanstack, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap                                                                                                                                                                                                                                                                                                                                 | keep (closed color set, design-tokens.md) |
| `color-muted`    | key  | 122   | frontend-app-api, frontend-defaults, plugins/insights, plugins/page, plugins/recorder, plugins/tanstack, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap, ui-kit-terminal                                                                                                                                                                                                                                                                                                                                                  | keep (closed color set, design-tokens.md) |
| `color-faint`    | key  | 118   | apps/storybook, brand, frontend-app-api, frontend-defaults, plugins/insights, plugins/page, plugins/recorder, plugins/tanstack, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap, ui-kit-terminal                                                                                                                                                                                                                                                                                                         | keep (closed color set, design-tokens.md) |
| `color-inverted` | key  | 25    | frontend-defaults, plugins/ios, plugins/try-it, ui-kit-chat, ui-kit-system, ui-kit-terminal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | keep (closed color set, design-tokens.md) |
| `border-base`    | key  | 87    | frontend-app-api, frontend-defaults, plugins/insights, plugins/page, plugins/recorder, plugins/terminal, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-terminal                                                                                                                                                                                                                                                                                                                                                                                   | keep (closed color set, design-tokens.md) |
| `border-strong`  | key  | 19    | frontend-defaults, plugins/terminal, ui-kit-chat, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | keep (closed color set, design-tokens.md) |
| `border-control` | key  | 13    | ui-kit-system, ui-kit-tap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | keep (closed color set, design-tokens.md) |
| `color-primary`  | key  | 40    | frontend-defaults, plugins/insights, plugins/page, plugins/tanstack, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                   | keep (closed color set, design-tokens.md) |
| `text-primary`   | key  | 18    | apps/site                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | keep (closed color set, design-tokens.md) |
| `color-error`    | key  | 37    | frontend-app-api, frontend-defaults, plugins/insights, plugins/page, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                   | keep (closed color set, design-tokens.md) |
| `text-error`     | key  | 0     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `color-success`  | key  | 10    | frontend-defaults, plugins/page, plugins/test-runner, ui-kit-chat, ui-kit-chat-tools, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | keep (closed color set, design-tokens.md) |
| `text-success`   | key  | 0     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `color-warning`  | key  | 12    | frontend-app-api, frontend-defaults, ui-kit-chat, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | keep (closed color set, design-tokens.md) |
| `text-warning`   | key  | 0     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `primary`        | key  | -     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `error`          | key  | -     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `success`        | key  | -     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `warning`        | key  | -     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `transparent`    | key  | -     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `current`        | key  | -     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `inherit`        | key  | -     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `bg`             | key  | 6     | apps/site, apps/site-snippets, frontend-defaults, protocol, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | keep (closed color set, design-tokens.md) |
| `color`          | key  | 80    | apps/examples, apps/site, apps/site-snippets, apps/storybook, frontend-app-api, frontend-defaults, frontend-plugin-api, mascot, plugins/design, plugins/insights, plugins/page, plugins/recorder, plugins/terminal, plugins/whiteboard, protocol, ui-kit-chat, ui-kit-system                                                                                                                                                                                                                                                                                                                  | keep (closed color set, design-tokens.md) |
| `border`         | key  | 133   | apps/examples, apps/site, frontend-app-api, frontend-defaults, mascot, plugins/design, plugins/insights, plugins/page, plugins/recorder, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap, ui-kit-terminal                                                                                                                                                                                                                                                                                                                                       | keep (closed color set, design-tokens.md) |
| `primary`        | key  | 13    | apps/site, frontend-defaults, log, plugins/page, plugins/whiteboard, protocol, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | keep (closed color set, design-tokens.md) |
| `error`          | key  | 555   | apps/site, apps/storybook, app, backend-app-api, backend-defaults, backend-plugin-api, bundle-size, cli, client, engine-kit, errors, frontend-app-api, frontend-defaults, frontend-plugin-api, harness, home, log, logs-query, plugins/design, plugins/insights, plugins/ios, plugins/page, plugins/recorder, plugins/tanstack, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard, protocol, publish, serve, simulation, storage-history, test-utils, try, types, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap, ui-kit-terminal, unplugin, vitest-config | keep (closed color set, design-tokens.md) |
| `success`        | key  | 78    | apps/site, backend-defaults, cli, frontend-app-api, frontend-defaults, frontend-plugin-api, plugins/insights, plugins/page, plugins/tanstack, plugins/test-runner, plugins/whiteboard, protocol, publish, simulation, test-utils, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, unplugin, vitest-config                                                                                                                                                                                                                                                                                      | keep (closed color set, design-tokens.md) |
| `warning`        | key  | 19    | apps/site, frontend-app-api, frontend-defaults, frontend-plugin-api, plugins/insights, plugins/ios, plugins/whiteboard, protocol, ui-kit-chat-tools, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                            | keep (closed color set, design-tokens.md) |
| `primary`        | key  | 13    | apps/site, frontend-defaults, log, plugins/page, plugins/whiteboard, protocol, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | keep (closed color set, design-tokens.md) |
| `error`          | key  | 555   | apps/site, apps/storybook, app, backend-app-api, backend-defaults, backend-plugin-api, bundle-size, cli, client, engine-kit, errors, frontend-app-api, frontend-defaults, frontend-plugin-api, harness, home, log, logs-query, plugins/design, plugins/insights, plugins/ios, plugins/page, plugins/recorder, plugins/tanstack, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard, protocol, publish, serve, simulation, storage-history, test-utils, try, types, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap, ui-kit-terminal, unplugin, vitest-config | keep (closed color set, design-tokens.md) |
| `success`        | key  | 78    | apps/site, backend-defaults, cli, frontend-app-api, frontend-defaults, frontend-plugin-api, plugins/insights, plugins/page, plugins/tanstack, plugins/test-runner, plugins/whiteboard, protocol, publish, simulation, test-utils, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, unplugin, vitest-config                                                                                                                                                                                                                                                                                      | keep (closed color set, design-tokens.md) |
| `warning`        | key  | 19    | apps/site, frontend-app-api, frontend-defaults, frontend-plugin-api, plugins/insights, plugins/ios, plugins/whiteboard, protocol, ui-kit-chat-tools, ui-kit-system                                                                                                                                                                                                                                                                                                                                                                                                                            | keep (closed color set, design-tokens.md) |
| `"color"`        | item | 0     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |
| `"text"`         | item | 0     | -                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | keep (closed color set, design-tokens.md) |

## `column.ts`

| Item               | Kind | Files | Packages    | Verdict                                                        |
| ------------------ | ---- | ----- | ----------- | -------------------------------------------------------------- |
| `/^chat-column$/`  | rule | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/turn-classes.ts |
| `/^chat-measure$/` | rule | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/turn-classes.ts |

## `controls.ts`

| Item                    | Kind    | Files | Packages                         | Verdict                                                      |
| ----------------------- | ------- | ----- | -------------------------------- | ------------------------------------------------------------ |
| `after-grabber`         | variant | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/drawer.tsx         |
| `after-header`          | variant | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/drawer.tsx         |
| `child-grabber`         | variant | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/drawer.tsx         |
| `is-hidden`             | variant | 3     | ui-kit-system                    | PORT -> classes module in packages/ui-kit-system             |
| `has-readonly`          | variant | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/input-frame.ts     |
| `has-field-focus`       | variant | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/input-frame.ts     |
| `has-field-disabled`    | variant | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/input-frame.ts     |
| `hover-editable`        | variant | 2     | ui-kit-system                    | PORT -> classes module in packages/ui-kit-system             |
| `margin-reset`          | key     | 6     | ui-kit-chat, ui-kit-system       | keep                                                         |
| `baseline-centre`       | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/field-shell.tsx    |
| `font-inherit-all`      | key     | 4     | ui-kit-chat, ui-kit-system       | keep                                                         |
| `press-scale`           | key     | 4     | frontend-defaults, ui-kit-system | keep                                                         |
| `trans-press`           | key     | 4     | frontend-defaults, ui-kit-system | keep                                                         |
| `grid-icon-body`        | key     | 3     | frontend-defaults, ui-kit-system | keep                                                         |
| `trans-op`              | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/scroll-area.tsx    |
| `trans-op-scale`        | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/swap.tsx           |
| `trans-tf-expo`         | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/radio-cards.tsx    |
| `trans-visibility-out`  | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/collapsible.tsx    |
| `trans-switch`          | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/switch.tsx         |
| `trans-switch-thumb`    | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/switch.tsx         |
| `trans-toast`           | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/toast.tsx          |
| `indicator-slide`       | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/tabs.tsx           |
| `indicator-slide-fast`  | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/segment-group.tsx  |
| `drop-shadow-panel`     | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/color-picker.tsx   |
| `underline-line`        | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/editable.tsx       |
| `underline-accent`      | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/editable.tsx       |
| `ring-danger`           | key     | 2     | ui-kit-system                    | PORT -> classes module in packages/ui-kit-system             |
| `kbd-face`              | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/kbd.tsx            |
| `shadow-tooltip`        | key     | 2     | plugins/insights, ui-kit-system  | keep                                                         |
| `max-w-viewport`        | key     | 2     | ui-kit-system                    | PORT -> classes module in packages/ui-kit-system             |
| `max-h-viewport`        | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/dialog.tsx         |
| `max-h-viewport-loose`  | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/zoomable-image.tsx |
| `w-dialog-lg`           | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/dialog.tsx         |
| `drawer-indent`         | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/drawer.tsx         |
| `w-dialog-xl`           | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/dialog.tsx         |
| `pad-drawer-translate`  | key     | 1     | ui-kit-system                    | PORT inline -> packages/ui-kit-system/src/drawer.tsx         |
| `grid-cols-label-value` | key     | 1     | plugins/insights                 | PORT inline -> packages/plugins/insights/src/data-list.tsx   |
| `grid-rows-label-value` | key     | 1     | plugins/insights                 | PORT inline -> packages/plugins/insights/src/stat.tsx        |

## `density.ts`

| Item               | Kind   | Files | Packages          | Verdict                                                          |
| ------------------ | ------ | ----- | ----------------- | ---------------------------------------------------------------- |
| `DENSITY_CLASS`    | string | 0     | -                 | goes with densityRules                                           |
| `/^chat-density$/` | rule   | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/pane/chat-pane.tsx |

## `duration.ts`

| Item          | Kind | Files | Packages            | Verdict                                |
| ------------- | ---- | ----- | ------------------- | -------------------------------------- |
| `chat-fast`   | key  | 1     | plugins/test-runner | THEME duration-* (key per decision D2) |
| `chat-normal` | key  | 0     | -                   | THEME duration-* (key per decision D2) |
| `chat-slow`   | key  | 0     | -                   | THEME duration-* (key per decision D2) |
| `chat-show`   | key  | 0     | -                   | THEME duration-* (key per decision D2) |

## `easing.ts`

| Item          | Kind | Files | Packages                                                                           | Verdict                                       |
| ------------- | ---- | ----- | ---------------------------------------------------------------------------------- | --------------------------------------------- |
| `chat`        | key  | 16    | frontend-defaults, plugins/page, plugins/test-runner, ui-kit-chat, ui-kit-terminal | THEME ease-* (key per decision D2)            |
| `chat-expo`   | key  | 2     | frontend-defaults, ui-kit-chat                                                     | THEME ease-* (key per decision D2)            |
| `chat-in-out` | key  | 0     | -                                                                                  | THEME ease-* (key per decision D2)            |
| `chat-drawer` | key  | 1     | ui-kit-system                                                                      | PORT -> packages/ui-kit-system/src/drawer.tsx |

## `effects.ts`

| Item                      | Kind | Files | Packages                                                                                                 | Verdict                                                             |
| ------------------------- | ---- | ----- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `focus-ring`              | key  | 23    | frontend-app-api, frontend-defaults, plugins/test-runner, plugins/whiteboard, ui-kit-chat, ui-kit-system | keep                                                                |
| `focus-ring-always`       | key  | 0     | -                                                                                                        | DELETE (no user; grep the stem and template strings first)          |
| `focus-ring-inset-always` | key  | 0     | -                                                                                                        | DELETE (no user; grep the stem and template strings first)          |
| `ring-accent`             | key  | 0     | -                                                                                                        | DELETE (no user; grep the stem and template strings first)          |
| `ring-inset-accent`       | key  | 0     | -                                                                                                        | DELETE (no user; grep the stem and template strings first)          |
| `skel-bg`                 | key  | 2     | frontend-defaults                                                                                        | PORT -> classes module in packages/frontend-defaults                |
| `accent-sweep`            | key  | 1     | frontend-defaults                                                                                        | PORT inline -> packages/frontend-defaults/src/routes/quick.lazy.tsx |

## `fab.ts`

| Item                            | Kind | Files | Packages          | Verdict                                                                   |
| ------------------------------- | ---- | ----- | ----------------- | ------------------------------------------------------------------------- |
| `fab-lift`                      | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-lock-motion`               | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-lock-shift-end`            | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-lock-shift-start`          | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-lock-chrome-motion`        | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-lock-icon-motion`          | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-unauthorized-track-motion` | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-unauthorized-motion`       | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `fab-press`                     | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx               |
| `edge-lock-track`               | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/launcher/edge-tab.tsx |
| `edge-lock-shown`               | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/launcher/edge-tab.tsx |
| `edge-lock-gone`                | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/launcher/edge-tab.tsx |
| `edge-label-ring`               | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/launcher/edge-tab.tsx |
| `edge-label-motion`             | key  | 1     | frontend-defaults | PORT inline -> packages/frontend-defaults/src/shell/launcher/edge-tab.tsx |

## `fonts.ts`

| Item           | Kind | Files | Packages                                                                                                                                                                      | Verdict            |
| -------------- | ---- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `chat`         | key  | 56    | frontend-defaults, plugins/insights, plugins/ios, plugins/page, plugins/recorder, plugins/whiteboard, ui-kit-chat, ui-kit-system, ui-kit-tap                                  | THEME font-sans    |
| `chat-mono`    | key  | 69    | frontend-defaults, plugins/insights, plugins/page, plugins/recorder, plugins/tanstack, plugins/test-runner, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system | THEME font-mono    |
| `chat-display` | key  | 1     | frontend-app-api                                                                                                                                                              | THEME font-display |

## `gutter.ts`

| Item                    | Kind | Files | Packages                       | Verdict                                                                     |
| ----------------------- | ---- | ----- | ------------------------------ | --------------------------------------------------------------------------- |
| `p-chat-gutter`         | rule | 1     | frontend-defaults              | PORT inline -> packages/frontend-defaults/src/composer/connected-agents.tsx |
| `ps-chat-gutter`        | rule | 4     | frontend-defaults, ui-kit-chat | keep                                                                        |
| `w-chat-gutter`         | rule | 1     | ui-kit-chat                    | PORT inline -> packages/ui-kit-chat/src/styled/turn-classes.ts              |
| `ps-chat-trace-content` | rule | 3     | ui-kit-chat                    | PORT -> classes module in packages/ui-kit-chat                              |
| `w-chat-mark`           | rule | 2     | ui-kit-chat                    | PORT -> classes module in packages/ui-kit-chat                              |
| `size-chat-mark`        | rule | 1     | ui-kit-chat                    | PORT inline -> packages/ui-kit-chat/src/styled/trace/trace-row.tsx          |
| `size-chat-mark-dot`    | rule | 1     | ui-kit-chat                    | PORT inline -> packages/ui-kit-chat/src/styled/trace/trace-row.tsx          |
| `start-chat-mark`       | rule | 0     | -                              | DELETE (no user; grep the stem and template strings first)                  |
| `start-chat-gutter`     | rule | 1     | ui-kit-chat                    | PORT inline -> packages/ui-kit-chat/src/styled/trace/trace.tsx              |
| `gap-chat-turn`         | rule | 1     | ui-kit-chat                    | PORT inline -> packages/ui-kit-chat/src/styled/thread.tsx                   |
| `pt-chat-turn`          | rule | 1     | ui-kit-chat                    | PORT inline -> packages/ui-kit-chat/src/styled/turn-classes.ts              |
| `h-chat-turn`           | rule | 0     | -                              | DELETE (no user; grep the stem and template strings first)                  |

## `inset.ts`

| Item            | Kind | Files | Packages                       | Verdict                                              |
| --------------- | ---- | ----- | ------------------------------ | ---------------------------------------------------- |
| `px-chat-inset` | rule | 2     | frontend-defaults, ui-kit-chat | keep                                                 |
| `ps-chat-inset` | rule | 5     | frontend-defaults, ui-kit-chat | keep                                                 |
| `pe-chat-inset` | rule | 4     | frontend-defaults              | PORT -> classes module in packages/frontend-defaults |

## `json-tree.ts`

| Item | Kind | Files | Packages | Verdict                                                             |
| ---- | ---- | ----- | -------- | ------------------------------------------------------------------- |
| `fn` | item | 0     | -        | PORT -> classes module in packages/ui-kit-chat (json tree, 3 files) |

## `loader.ts`

| Item                     | Kind | Files | Packages      | Verdict                                                                                                              |
| ------------------------ | ---- | ----- | ------------- | -------------------------------------------------------------------------------------------------------------------- |
| `getCSS`                 | key  | 0     | -             | PORT with the loader -> packages/ui-kit-system/src/loader.tsx (@property: preflight if no component-side form works) |
| `/^loader-size$/`        | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-orb$/`         | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-arc-a$/`       | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-arc-b$/`       | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-arc-c$/`       | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-arc-d$/`       | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-text$/`        | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-label$/`       | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `/^loader-description$/` | rule | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |
| `loader-arc`             | key  | 1     | ui-kit-system | PORT inline -> packages/ui-kit-system/src/loader.tsx                                                                 |

## `media.ts`

| Item                   | Kind   | Files | Packages                                             | Verdict |
| ---------------------- | ------ | ----- | ---------------------------------------------------- | ------- |
| `REDUCED_MOTION_QUERY` | string | 4     | mascot, plugins/tanstack, ui-kit-chat, ui-kit-system | keep    |

## `motion.ts`

| Item                       | Kind   | Files | Packages                                                                            | Verdict                                                                                         |
| -------------------------- | ------ | ----- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `COLLAPSE_CLOSE_DURATION`  | string | 0     | -                                                                                   | keep (internal to anim-collapse-*)                                                              |
| `COLLAPSE_OPEN_DURATION`   | string | 0     | -                                                                                   | keep (internal to anim-collapse-*)                                                              |
| `anim-dot1`                | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `anim-dot2`                | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `anim-dot3`                | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `anim-msg`                 | key    | 8     | frontend-defaults, plugins/page, ui-kit-chat                                        | keep                                                                                            |
| `anim-msg-lg`              | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `anim-rise`                | key    | 3     | frontend-defaults, plugins/try-it                                                   | keep                                                                                            |
| `anim-rise-d`              | key    | 1     | plugins/try-it                                                                      | PORT inline -> packages/plugins/try-it/src/connect-pane.tsx                                     |
| `anim-show-delayed`        | key    | 2     | frontend-app-api, ui-kit-system                                                     | keep                                                                                            |
| `anim-switching`           | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/pane/indicators.tsx                               |
| `anim-combo`               | key    | 5     | frontend-defaults, plugins/page, ui-kit-system                                      | keep                                                                                            |
| `anim-popup-in`            | key    | 5     | ui-kit-system                                                                       | PORT -> classes module in packages/ui-kit-system                                                |
| `anim-compact`             | key    | 4     | frontend-defaults, ui-kit-system                                                    | keep                                                                                            |
| `anim-fab`                 | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx                                     |
| `anim-fab-ring`            | key    | 2     | frontend-defaults, plugins/recorder                                                 | keep                                                                                            |
| `anim-now`                 | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `anim-word-in`             | key    | 2     | ui-kit-chat                                                                         | PORT -> classes module in packages/ui-kit-chat                                                  |
| `anim-word-out`            | key    | 1     | ui-kit-chat                                                                         | PORT inline -> packages/ui-kit-chat/src/styled/morph-label.tsx                                  |
| `anim-collapse-open`       | key    | 2     | frontend-defaults, ui-kit-system                                                    | keep                                                                                            |
| `anim-collapse-closed`     | key    | 2     | frontend-defaults, ui-kit-system                                                    | keep                                                                                            |
| `anim-shake`               | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/pin-input.tsx                                         |
| `anim-mark`                | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `anim-pop`                 | key    | 3     | frontend-defaults, plugins/try-it, ui-kit-system                                    | keep                                                                                            |
| `anim-presence-in`         | key    | 10    | frontend-defaults, plugins/insights, plugins/whiteboard, ui-kit-chat, ui-kit-system | keep                                                                                            |
| `anim-presence-out`        | key    | 3     | frontend-defaults, ui-kit-system                                                    | keep                                                                                            |
| `anim-tab-right`           | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `anim-tab-left`            | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/app/pane-session.ts                               |
| `anim-drawer-in-bottom`    | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-out-bottom`   | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-in-top`       | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-out-top`      | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-in-left`      | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-out-left`     | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-in-right`     | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-out-right`    | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-backdrop-in`  | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-drawer-backdrop-out` | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `anim-backdrop-in`         | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/dialog.tsx                                            |
| `anim-backdrop-out`        | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/dialog.tsx                                            |
| `anim-pulse`               | key    | 4     | frontend-defaults, plugins/try-it, ui-kit-system                                    | keep                                                                                            |
| `anim-skel`                | key    | 2     | frontend-defaults                                                                   | PORT -> classes module in packages/frontend-defaults                                            |
| `anim-tool-spin`           | key    | 5     | frontend-app-api, frontend-defaults, ui-kit-chat                                    | keep                                                                                            |
| `anim-run-ring`            | key    | 2     | frontend-defaults, ui-kit-chat                                                      | keep                                                                                            |
| `anim-think-shimmer`       | key    | 1     | ui-kit-chat                                                                         | PORT inline -> packages/ui-kit-chat/src/styled/shimmer.ts                                       |
| `toast-stacked`            | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/shell/notices.tsx                                 |
| `transform-pop-from`       | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx                             |
| `indicator-motion`         | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/pane/status-bar.tsx                               |
| `indicator-motion-slow`    | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/routes/panel._authed.$sessionId.settings.lazy.tsx |
| `trans-morph`              | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/composer/connected-agents.tsx                     |
| `trans-ruler`              | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx                             |
| `trans-bg`                 | key    | 8     | frontend-defaults, plugins/insights, ui-kit-chat, ui-kit-system                     | keep                                                                                            |
| `trans-bg-tf`              | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `trans-border`             | key    | 4     | frontend-defaults, ui-kit-system                                                    | keep                                                                                            |
| `trans-chip`               | key    | 5     | frontend-defaults, ui-kit-chat, ui-kit-system                                       | keep                                                                                            |
| `trans-composer`           | key    | 2     | ui-kit-system                                                                       | PORT -> classes module in packages/ui-kit-system                                                |
| `trans-input`              | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `trans-color-bg`           | key    | 12    | frontend-app-api, frontend-defaults, plugins/try-it, ui-kit-chat, ui-kit-system     | keep                                                                                            |
| `trans-cbb`                | key    | 5     | frontend-defaults, plugins/try-it, ui-kit-chat, ui-kit-system                       | keep                                                                                            |
| `trans-send`               | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `trans-btn`                | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/slider.tsx                                            |
| `trans-lift`               | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/shell/fab.tsx                                     |
| `trans-drawer`             | key    | 1     | ui-kit-system                                                                       | PORT inline -> packages/ui-kit-system/src/drawer.tsx                                            |
| `trans-tf150`              | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `trans-tf160`              | key    | 0     | -                                                                                   | DELETE (no user; grep the stem and template strings first)                                      |
| `trans-tf-op`              | key    | 1     | ui-kit-chat                                                                         | PORT inline -> packages/ui-kit-chat/src/styled/thread.tsx                                       |
| `trans-op-rotate`          | key    | 2     | frontend-defaults, ui-kit-chat                                                      | keep                                                                                            |
| `trans-pop-in`             | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx                             |
| `trans-pop-out`            | key    | 1     | frontend-defaults                                                                   | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx                             |

## `optical.ts`

| Item                                | Kind | Files | Packages                                                                                                                                                                                                              | Verdict                                                     |
| ----------------------------------- | ---- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `/^pad-optical-(\d+(?:\.\d+)?)$/`   | rule | 65    | frontend-defaults, plugins/ios, plugins/page, plugins/recorder, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-terminal             | keep                                                        |
| `/^optical-inset-(\d+(?:\.\d+)?)$/` | rule | 6     | frontend-defaults, plugins/whiteboard, ui-kit-system                                                                                                                                                                  | keep                                                        |
| `px-optical-inset`                  | rule | 7     | frontend-defaults, plugins/whiteboard, ui-kit-system                                                                                                                                                                  | keep                                                        |
| `tracking-trim`                     | rule | 1     | plugins/recorder                                                                                                                                                                                                      | PORT inline -> packages/plugins/recorder/src/panel-view.tsx |
| `icon-line`                         | rule | 38    | frontend-defaults, plugins/page, plugins/recorder, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-system                                                                                | keep                                                        |
| `/^text-cap-box$/`                  | rule | 74    | frontend-defaults, plugins/ios, plugins/page, plugins/recorder, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap, ui-kit-terminal | keep                                                        |

## `panel.ts`

| Item          | Kind   | Files | Packages                                                               | Verdict |
| ------------- | ------ | ----- | ---------------------------------------------------------------------- | ------- |
| `PANEL`       | object | 9     | frontend-app-api, frontend-defaults, plugins/whiteboard, ui-kit-system | keep    |
| `PHONE_WIDTH` | string | 2     | frontend-app-api, plugins/recorder                                     | keep    |
| `narrow`      | key    | 2     | frontend-defaults, ui-kit-chat                                         | keep    |

## `radius.ts`

| Item              | Kind | Files | Packages                                                                                                                                                           | Verdict                               |
| ----------------- | ---- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `chat-surface-sm` | key  | 34    | frontend-defaults, plugins/page, plugins/whiteboard, ui-kit-chat, ui-kit-system, ui-kit-tap                                                                        | THEME rounded-* (key per decision D1) |
| `chat-surface-md` | key  | 45    | frontend-app-api, frontend-defaults, plugins/insights, plugins/page, plugins/terminal, plugins/test-runner, plugins/try-it, ui-kit-chat, ui-kit-system, ui-kit-tap | THEME rounded-* (key per decision D1) |
| `chat-surface-lg` | key  | 5     | plugins/whiteboard, ui-kit-system                                                                                                                                  | THEME rounded-* (key per decision D1) |
| `chat-pill`       | key  | 40    | frontend-defaults, plugins/insights, plugins/page, plugins/recorder, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-system           | THEME rounded-* (key per decision D1) |
| `chat-chip`       | key  | 6     | frontend-defaults, ui-kit-chat, ui-kit-system                                                                                                                      | THEME rounded-* (key per decision D1) |
| `chat-sm`         | key  | 32    | frontend-defaults, plugins/page, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-terminal                                                                    | THEME rounded-* (key per decision D1) |
| `chat-md`         | key  | 6     | ui-kit-chat, ui-kit-system                                                                                                                                         | THEME rounded-* (key per decision D1) |
| `chat-lg`         | key  | 6     | frontend-defaults, ui-kit-chat, ui-kit-system, ui-kit-terminal                                                                                                     | THEME rounded-* (key per decision D1) |

## `shadow.ts`

| Item                           | Kind | Files | Packages                                                        | Verdict                                                                   |
| ------------------------------ | ---- | ----- | --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `shadow-sm`                    | key  | 3     | apps/site, plugins/whiteboard, ui-kit-system                    | keep                                                                      |
| `shadow-lg`                    | key  | 24    | apps/site, frontend-defaults, plugins/whiteboard, ui-kit-system | keep                                                                      |
| `shadow-chat`                  | key  | 1     | frontend-defaults                                               | PORT inline -> packages/frontend-defaults/src/pane/permission-strip.tsx   |
| `shadow-chat-sm`               | key  | 0     | -                                                               | DELETE (no user; grep the stem and template strings first)                |
| `shadow-chat-lg`               | key  | 3     | plugins/page, ui-kit-chat                                       | keep                                                                      |
| `shadow-chat-hover`            | key  | 0     | -                                                               | DELETE (no user; grep the stem and template strings first)                |
| `shadow-chat-ring-accent`      | key  | 1     | frontend-defaults                                               | PORT inline -> packages/frontend-defaults/src/settings/setting-fields.tsx |
| `shadow-chat-rule-left-accent` | key  | 1     | frontend-defaults                                               | PORT inline -> packages/frontend-defaults/src/settings/shortcuts-list.tsx |
| `shadow-chat-hairline-top`     | key  | 1     | frontend-defaults                                               | PORT inline -> packages/frontend-defaults/src/pane/chat-pane.tsx          |
| `shadow-chat-pick`             | key  | 1     | plugins/page                                                    | PORT inline -> packages/plugins/page/src/highlight.tsx                    |

## `shortcuts.ts`

| Item                    | Kind | Files | Packages                                                                                  | Verdict                                                                     |
| ----------------------- | ---- | ----- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `prose-chat`            | key  | 4     | solid-streamdown, ui-kit-chat                                                             | keep                                                                        |
| `pad-safe`              | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx         |
| `details-marker-hidden` | key  | 1     | plugins/test-runner                                                                       | PORT inline -> packages/plugins/test-runner/src/plugin-experimental.tsx     |
| `scrollbar-hidden`      | key  | 7     | frontend-defaults, ui-kit-chat, ui-kit-tap                                                | keep                                                                        |
| `outline-focus`         | key  | 25    | frontend-defaults, plugins/insights, plugins/page, ui-kit-chat, ui-kit-system, ui-kit-tap | keep                                                                        |
| `max-w-viewport-inset`  | key  | 3     | frontend-app-api, frontend-defaults                                                       | keep                                                                        |
| `content-middot`        | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/pane/chat-pane.tsx            |
| `progress-circle-sm`    | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/composer/connected-agents.tsx |
| `progress-circle-md`    | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/pane/indicators.tsx           |
| `respect-hidden`        | key  | 0     | -                                                                                         | DELETE (no user; grep the stem and template strings first)                  |
| `inherit-font`          | key  | 0     | -                                                                                         | DELETE (no user; grep the stem and template strings first)                  |
| `container-size`        | key  | 3     | frontend-defaults                                                                         | PORT -> classes module in packages/frontend-defaults                        |
| `hide-separators`       | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/shell/pip.ts                  |
| `mask-perforation-x`    | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx         |
| `mask-perforation-y`    | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx         |
| `mask-fade-bottom`      | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/composer/session-selector.tsx |
| `highlight-marks`       | key  | 2     | frontend-defaults                                                                         | PORT -> classes module in packages/frontend-defaults                        |
| `mask-scroll-fade-x`    | key  | 1     | frontend-defaults                                                                         | PORT inline -> packages/frontend-defaults/src/pane/status-bar.tsx           |

## `theme.ts`

| Item             | Kind   | Files | Packages    | Verdict                               |
| ---------------- | ------ | ----- | ----------- | ------------------------------------- |
| `variablePrefix` | string | 1     | ui-kit-chat | keep (machinery: typography, optical) |

## `trace.ts`

| Item                      | Kind | Files | Packages    | Verdict                                                            |
| ------------------------- | ---- | ----- | ----------- | ------------------------------------------------------------------ |
| `rail-spine`              | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-rows`               | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-end`                | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-mark`               | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `gap-trace-row`           | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/trace.tsx     |
| `pt-trace-row`            | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/turn-classes.ts     |
| `trace-fold`              | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/trace-row.tsx |
| `trace-glide`             | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/row-glide.tsx       |
| `trace-glide-area`        | key  | 2     | ui-kit-chat | PORT -> classes module in packages/ui-kit-chat                     |
| `rail-reset`              | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-at-half-gutter`     | key  | 0     | -           | DELETE (no user; grep the stem and template strings first)         |
| `rail-join-above`         | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-join-row`           | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-card-elbow`         | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-card-tee`           | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-card-head`          | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-run-svg`            | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-run-fade`           | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-run-bottom`         | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-run-top`            | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `rail-run-shift`          | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/rail.tsx      |
| `min-w-trace-label`       | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/trace-row.tsx |
| `max-h-trace-clamp`       | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/clamp.tsx     |
| `max-h-trace-clamp-tall`  | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/clamp.tsx     |
| `clamp-fade-up`           | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/clamp.tsx     |
| `clamp-fade-down`         | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/clamp.tsx     |
| `shadow-chat-accent-glow` | key  | 1     | ui-kit-chat | PORT inline -> packages/ui-kit-chat/src/styled/trace/trace-row.tsx |

## `type-scale.ts`

| Item          | Kind | Files | Packages                                                                                                                                                                                                                         | Verdict                                            |
| ------------- | ---- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `chat-caps`   | key  | 9     | frontend-defaults, ui-kit-chat, ui-kit-chat-tools                                                                                                                                                                                | keep                                               |
| `chat-tight`  | key  | 3     | frontend-defaults, plugins/insights, ui-kit-system                                                                                                                                                                               | keep                                               |
| `chat`        | key  | 14    | frontend-defaults, ui-kit-chat, ui-kit-system, ui-kit-tap                                                                                                                                                                        | keep                                               |
| `chat-tight`  | key  | 1     | plugins/insights                                                                                                                                                                                                                 | PORT inline (call site writes leading-[1.2])       |
| `chat-gutter` | key  | 11    | plugins/page, plugins/recorder, plugins/tanstack, ui-kit-chat, ui-kit-chat-tools                                                                                                                                                 | keep                                               |
| `chat-micro`  | key  | 23    | frontend-defaults, plugins/test-runner, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools                                                                                                                                       | THEME text-2xs                                     |
| `chat-2xs`    | key  | 6     | frontend-defaults, ui-kit-chat, ui-kit-chat-tools                                                                                                                                                                                | CUT: nearest step above (screenshot diff shows it) |
| `chat-xs`     | key  | 72    | frontend-app-api, frontend-defaults, plugins/page, plugins/recorder, plugins/tanstack, plugins/terminal, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-terminal | THEME text-xs                                      |
| `chat-sm`     | key  | 71    | frontend-app-api, frontend-defaults, plugins/insights, plugins/ios, plugins/page, plugins/recorder, plugins/test-runner, plugins/try-it, plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-terminal      | THEME text-sm                                      |
| `chat-base`   | key  | 7     | frontend-defaults, plugins/insights, plugins/try-it, ui-kit-chat, ui-kit-system                                                                                                                                                  | CUT: nearest step above (screenshot diff shows it) |
| `chat-md`     | key  | 46    | frontend-app-api, frontend-defaults, plugins/insights, plugins/page, plugins/try-it, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap                                                                                   | THEME text-md                                      |
| `chat-body`   | key  | 10    | frontend-app-api, frontend-defaults, plugins/try-it, ui-kit-chat, ui-kit-system                                                                                                                                                  | THEME text-base                                    |
| `chat-lg`     | key  | 6     | plugins/insights, ui-kit-system                                                                                                                                                                                                  | THEME text-lg                                      |
| `chat-xl`     | key  | 4     | frontend-defaults, ui-kit-system                                                                                                                                                                                                 | CUT: nearest step above (screenshot diff shows it) |

## `typography.ts`

| Item         | Kind   | Files | Packages | Verdict                           |
| ------------ | ------ | ----- | -------- | --------------------------------- |
| `typography` | object | 1     | -        | keep: prose-chat thinned (Task 4) |

## `variants.ts`

| Item            | Kind    | Files | Packages                                                                        | Verdict                                                                                      |
| --------------- | ------- | ----- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `invalid`       | key     | 8     | apps/site, ui-kit-system                                                        | keep                                                                                         |
| `current`       | key     | 2     | frontend-defaults, plugins/insights                                             | keep                                                                                         |
| `open`          | key     | 28    | apps/site, frontend-defaults, ui-kit-chat, ui-kit-system                        | keep                                                                                         |
| `closed`        | key     | 18    | apps/site, frontend-defaults, ui-kit-chat, ui-kit-system                        | keep                                                                                         |
| `checked`       | key     | 11    | apps/site, frontend-defaults, ui-kit-system                                     | keep                                                                                         |
| `on`            | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/hotkey-recorder.tsx               |
| `current`       | key     | 1     | plugins/try-it                                                                  | BRACKET variant at call site -> packages/plugins/try-it/src/connect-pane.tsx                 |
| `pending`       | key     | 1     | plugins/try-it                                                                  | BRACKET variant at call site -> packages/plugins/try-it/src/connect-pane.tsx                 |
| `vertical`      | key     | 4     | apps/site, ui-kit-system                                                        | keep                                                                                         |
| `horizontal`    | key     | 2     | apps/site, ui-kit-system                                                        | keep                                                                                         |
| `swipe-up`      | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/drawer.tsx                        |
| `swipe-down`    | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/drawer.tsx                        |
| `swipe-left`    | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/drawer.tsx                        |
| `swipe-right`   | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/drawer.tsx                        |
| `type-error`    | key     | 0     | -                                                                               | DELETE (no user; grep the stem and template strings first)                                   |
| `type-success`  | key     | 0     | -                                                                               | DELETE (no user; grep the stem and template strings first)                                   |
| `floating`      | key     | 1     | ui-kit-chat                                                                     | BRACKET variant at call site -> packages/ui-kit-chat/src/styled/action-bar.tsx               |
| `autohide`      | key     | 1     | ui-kit-chat                                                                     | BRACKET variant at call site -> packages/ui-kit-chat/src/styled/action-bar.tsx               |
| `active-true`   | key     | 1     | ui-kit-chat                                                                     | BRACKET variant at call site -> packages/ui-kit-chat/src/styled/action-bar.tsx               |
| `disabled`      | key     | 14    | apps/site, frontend-app-api, ui-kit-system                                      | keep                                                                                         |
| `readonly`      | key     | 6     | frontend-defaults, ui-kit-system                                                | keep                                                                                         |
| `invalid`       | key     | 5     | ui-kit-system                                                                   | BRACKET variant at call sites in packages/ui-kit-system                                      |
| `highlighted`   | key     | 9     | frontend-app-api, frontend-defaults, ui-kit-chat, ui-kit-system                 | keep                                                                                         |
| `selected`      | key     | 3     | frontend-defaults, ui-kit-system                                                | keep                                                                                         |
| `active`        | key     | 2     | frontend-app-api, ui-kit-system                                                 | keep                                                                                         |
| `focus`         | key     | 1     | frontend-defaults                                                               | BRACKET variant at call site -> packages/frontend-defaults/src/shell/address-bar.tsx         |
| `focus-visible` | key     | 7     | frontend-defaults, ui-kit-system                                                | keep                                                                                         |
| `dragging`      | key     | 2     | ui-kit-system                                                                   | BRACKET variant at call sites in packages/ui-kit-system                                      |
| `recording`     | key     | 1     | frontend-defaults                                                               | BRACKET variant at call site -> packages/frontend-defaults/src/settings/shortcuts-list.tsx   |
| `shown`         | key     | 1     | ui-kit-chat                                                                     | BRACKET variant at call site -> packages/ui-kit-chat/src/styled/thread.tsx                   |
| `hover`         | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/scroll-area.tsx                   |
| `scrolling`     | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/scroll-area.tsx                   |
| `overlap`       | key     | 0     | -                                                                               | DELETE (no user; grep the stem and template strings first)                                   |
| `acting`        | key     | 1     | frontend-defaults                                                               | BRACKET variant at call site -> packages/frontend-defaults/src/composer/connected-agents.tsx |
| `empty`         | key     | 1     | frontend-defaults                                                               | BRACKET variant at call site -> packages/frontend-defaults/src/composer/session-selector.tsx |
| `overflow-x`    | key     | 0     | -                                                                               | DELETE (no user; grep the stem and template strings first)                                   |
| `overflow-y`    | key     | 0     | -                                                                               | DELETE (no user; grep the stem and template strings first)                                   |
| `code-header`   | key     | 1     | ui-kit-chat                                                                     | BRACKET variant at call site -> packages/ui-kit-chat/src/tools/styled/code-block.tsx         |
| `code-corner`   | key     | 1     | ui-kit-chat                                                                     | BRACKET variant at call site -> packages/ui-kit-chat/src/tools/styled/code-block.tsx         |
| `code-surface`  | key     | 2     | ui-kit-chat                                                                     | BRACKET variant at call sites in packages/ui-kit-chat                                        |
| `pass-through`  | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/drawer.tsx                        |
| `topmost`       | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `behind`        | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-n`        | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-s`        | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-e`        | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-w`        | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-ne`       | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-nw`       | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-se`       | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `axis-sw`       | key     | 1     | ui-kit-system                                                                   | BRACKET variant at call site -> packages/ui-kit-system/src/floating-panel.tsx                |
| `touch`         | variant | 3     | test-utils, ui-kit-chat                                                         | keep                                                                                         |
| `can-hover`     | variant | 1     | ui-kit-chat                                                                     | PORT inline -> packages/ui-kit-chat/src/tools/styled/tool-error-card.tsx                     |
| `pointer-fine`  | variant | 1     | frontend-defaults                                                               | PORT inline -> packages/frontend-defaults/src/shell/launcher/edge-tab.tsx                    |
| `svg`           | variant | 30    | frontend-defaults, plugins/page, plugins/whiteboard, ui-kit-chat, ui-kit-system | keep                                                                                         |
| `in-thread`     | variant | 1     | ui-kit-chat                                                                     | PORT inline -> packages/ui-kit-chat/src/styled/turn-classes.ts                               |
| `lit`           | variant | 1     | frontend-defaults                                                               | PORT inline -> packages/frontend-defaults/src/shell/panel/place.tsx                          |
