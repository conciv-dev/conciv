# Site docs run on fumadocs-ui itself

Rebuild plan for PR #1316 (`refactor/site-docs-on-fumadocs-2`, which replaced #1288). Do not reuse either branch. Its spec (`docs/specs/docs-on-fumadocs-ui.md`) was never pushed.

## Goal

The docs layout uses fumadocs-ui's own parts, and the forked copy in `apps/site/src/components/fumadocs/` is deleted, about 2,000 lines:

- the sidebar, the notebook header and sidebar slots, and the table of contents;
- tabs, codeblock and callout;
- the helpers `merge-refs` and `urls`;
- `cli.json`, `clipboard-copy-button`, `docs-tabs`, `ui/tabs`, `ui/collapsible`;
- the fork-only dependencies `@fuma-translate/react`, `@radix-ui/react-presence`, `scroll-into-view-if-needed`.

The site's look comes through fumadocs' own theming, not through edits to its parts.

## What #1316 got right (keep the direction)

- Deleting the fork.
- `DocsLayout`/`DocsPage` from `fumadocs-ui/layouts/notebook`, with fumadocs' own TOC (`tableOfContent`, `tableOfContentPopover`).
- `MarkdownCopyButton`, `ViewOptionsPopover` and `EditOnGitHub` from fumadocs for the page actions.
- `defaultMdxComponents` for callouts and code-block tabs.
- Breadcrumb JSON-LD from `fumadocs-core/breadcrumb`'s `getBreadcrumbItems`.

## Why #1316 is slop

- **It changed shared site tokens to make the docs look right.** `--accent`/`--accent-foreground` and `--sidebar-accent*` (`apps/site/src/styles/app.css`, light and dark) went from the brand tint to a neutral surface. That restyles every shadcn select and dropdown focus, the quickstart cards' hover and the landing page, outside the docs. The PR body admits it: "check on screen".
- **Invented tokens:** `--color-fd-idea: var(--color-fd-success)`, `--color-callout`, `--color-brand-soft`. A `Callout` wrapper adds `border-callout/40 bg-callout/8` on top of fumadocs' callout.
- **The header nav is still hand-rolled** (`docs-header-nav.tsx`):
  - its own `Link`s, a `linkClass` string with `after:` underline rules, a hand-made "More" `Popover`;
  - an active state computed by splitting `_splat` and overriding `data-status`.

  Only the mobile menu uses fumadocs' `links`. fumadocs' layout already renders nav links with active matching (`active: 'url' | 'nested-url' | 'none'`), menus (`type: 'menu'`) and custom items (`type: 'custom'`), placed with `on: 'nav' | 'menu' | 'all'`.
- **A loader that throws on content:** `readCrumb` throws when a breadcrumb name is not a string. Breadcrumb names come from the page tree, so render a text fallback or skip the crumb; don't take the page down.
- **`ui/scroll-area.tsx` (shadcn) edited.** Removing the fork's `viewport`/`scrollBar` props is fine only if it brings the file back to the shadcn registry version. Re-pull it with the shadcn CLI instead of editing by hand.

## The plan

1. **Read first:** fumadocs' docs for the notebook layout, layout links (`links`, `on`, `active`, `type: 'menu' | 'custom'`), slots, TOC styles, and Themes (the CSS presets in `fumadocs-ui/css/*`, and the `--color-fd-*` variables). Pin to the installed `fumadocs-ui@16.19.8`. The site imports `fumadocs-ui/css/shadcn.css` + `preset.css` today, so fumadocs already reads shadcn's tokens: decide every colour change against that.
2. **Delete the fork** and the files listed above, and remove the three dependencies.
3. **Layout:**
   - `DocsLayout` in `apps/site/src/routes/docs/$.tsx` takes every header item from `links`: Docs (`active: 'nested-url'`), Plugins, Comparison, Changelog (external), More (`type: 'menu'` with llms.txt and llms-full.txt), Quickstart (`type: 'custom'`).
   - Each item gets `on: 'all'`, or `on: 'nav'`/`'menu'` where the two differ.
   - Docs must not stay active on Plugins/Comparison pages. fumadocs' `nested-url` makes Docs active on every `/docs/*` page. If the layout has no exclusion, make Plugins and Comparison their own top-level page-tree sections (fumadocs' "root folders" / sidebar tabs), which is the fumadocs way to have separate sections, instead of computing it in a component. Check the docs.
   - `DocsHeaderActions` (GitHub stars, sound, theme, Quickstart) goes in the layout's `themeSwitch` slot or a `custom` link, whichever the docs show.
   - `docs-header-nav.tsx` shrinks to the links array plus the header actions component, or is deleted.
4. **Look, docs only:**
   - The docs' colours come from the `--color-fd-*` variables, set in a docs-scoped rule (fumadocs' layout root, or `:root` only for `--color-fd-*` names that nothing else reads).
   - Never change `--accent`, `--sidebar-accent` or other shared shadcn tokens in this PR.
   - Callouts use fumadocs' callout as is (types `info`, `warn`, `error`, `success`, `idea`). If the success tint must differ, set fumadocs' own callout colour variable for that type, documented in its theming page. No wrapper component, no new token names.
5. **Breadcrumb JSON-LD** from `getBreadcrumbItems`, Docs first. Non-text names get a text fallback (the item's URL segment), with no throw.
6. **Page actions:** the TOC footer and the mobile row both use `MarkdownCopyButton`, `ViewOptionsPopover` and `EditOnGitHub`. `ViewOptionsPopover` already offers "Open in Claude / ChatGPT" and "View as Markdown". Confirm in its source that the hand links can go.

## Verify

- Headless Playwright on the dev site, light and dark, at 1440 and 390:
  - a docs page, a Plugins page and the Comparison page, each with the right header item active;
  - the mobile menu open;
  - the TOC (clerk style) and its popover on mobile;
  - a callout of each type;
  - code-block tabs and the twoslash popups.
- The landing page and the quickstart dialog look exactly as on main (no token change leaks). Compare screenshots side by side.
- Site tests pass. `pnpm --filter site build` prerenders every docs page.
- Screenshots go to the user before the PR.

## Done

- `apps/site/src/components/fumadocs/` is gone.
- No change to `--accent*` or `--sidebar-accent*`.
- No invented `--color-*` names.
- No changeset (the site is unpublished; `no-changeset` label).
