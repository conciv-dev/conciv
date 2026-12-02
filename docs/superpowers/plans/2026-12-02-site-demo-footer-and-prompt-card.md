# Site: demo footer keeps its columns, prompt card keeps one header row

Rebuild plan for PR #1314 (`fix/site-prompt-card-2`, which replaced #1298). It fixes issues #1294 and #1295. Do not reuse either branch.

## The two bugs (from the issues, causes verified in main's code)

- **#1294:** the demo footer (STEP / PLUGIN TOOLS / PAGE CHANGES / TIME) moves sideways every time the step name changes. `apps/site/src/components/demo-stats.tsx:41` uses `@sm:flex @sm:justify-between`, so each column is as wide as its current text.
- **#1295:** the setup prompt card's header (`PromptCard` in `apps/site/src/components/setup-prompt.tsx`) puts the description on one line and pushes Copy prompt / Open in Cursor / Open in Claude to a second, right-aligned row. The header is `flex flex-wrap justify-between`, the description span has no `min-w-0`/`flex-1` so its basis is its full one-line width, and `ms-auto` on `PromptActions` pushes the buttons right.

## Why #1314 is slop

- **Scope creep.** 7 files for two small bugs. It also:
  - rewrites the shadcn primitives `ui/button.tsx` (every size variant gets `TOUCH_TEXT`/`TOUCH_ICON` strings), `ui/select.tsx` and `ui/dropdown-menu.tsx`, with `pointer-coarse:` overrides;
  - restyles the plugins menu checkbox;
  - changes the home nav gaps and the quickstart dialog footer;
  - changes the outside-agent demo's permission card.

  None of that is in either issue.

- **Hand-edited shadcn components.** The site's `ui/*` files come from the shadcn CLI, and the standing rule is shadcn-first. Hand-forking every variant means the next `shadcn add`/update overwrites or conflicts with it.
- **Off-scale values:** `py-2.75`, `p-3.25`, plus more arbitrary values where scale steps exist.
- **The spec it cites (`docs/specs/site-prompt-card-and-demo-footer.md`) was never pushed.**

## The plan: two small fixes, nothing else

1. **#1294, `demo-stats.tsx`:** the row is a grid whose columns don't depend on their text. At `@sm`, one equal column per stat (`@sm:grid-flow-col @sm:auto-cols-fr`, dropping `@sm:flex @sm:justify-between`); below `@sm`, the current two columns. The step value already has `truncate`. Check that it truncates inside its column (`min-w-0` on the stat if the grid item needs it). Keep `STAT_ALIGN` as is.
2. **#1295, `setup-prompt.tsx` `PromptCard` header:**
   - The description gets `min-w-0 flex-1`, so it shrinks and wraps its own text before the buttons wrap.
   - `PromptActions` drops `ms-auto`, keeps `shrink-0`, and wraps onto its own row only when the card is too narrow for even a shrunk description. The card lays out by its own width (`@container` on the card), because it sits in callouts and in a dialog, not the full viewport.
   - No change to the buttons themselves, their labels, or the `Prompt` component.
3. **Nothing else.** If touch targets on the site's buttons and menus matter, that is a separate issue for the user to file. Its fix would come from the shadcn registry (the current upstream components, pulled with the CLI), not hand edits.

## Verify

- Headless Playwright on the dev site at 390, 768 and 1440 wide, light and dark:
  - a demo page while its steps play (the footer columns don't move between steps);
  - a docs page with the setup prompt card (one header row at 768 and 1440; at 390, the description above the buttons with nothing cut);
  - the card inside the quickstart dialog.
- Screenshots go to the user before the PR is opened.

## Done

- Two files changed: `demo-stats.tsx` and `setup-prompt.tsx`.
- No changeset: the site is not a published package (check `check-changesets --require-coverage`; add the `no-changeset` label if needed).
- The PR body says `Fixes #1294, fixes #1295`.
