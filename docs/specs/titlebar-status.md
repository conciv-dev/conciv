# Title bar status

Status: decided by Omri on 2026-12-09. This spec holds only his decisions. Anything not here is not decided yet.

## Problem

A message at the top of the panel ("The agent can inspect conciv") shifts the layout. Omri: "we are not suppose to
have such messages that shift the layout". It comes from `PanelNotices`
(`packages/frontend-defaults/src/shell/panel-notices.tsx:7-20`), rendered in flow above the panel's content
(`packages/frontend-defaults/src/routes/panel.tsx:101`).

## Decisions

1. **The eye in the address bar.** The notice becomes an eye icon in the address bar instead of a message in the
   flow.
2. **An internal plugin API, in opencode's shape.** A `TitlebarItem` registry, added with `ctx.add` as an object or
   as a function `() => item | undefined`. The item, in Omri's words:

   ```ts
   ctx.add(TitlebarItem, () =>
     locked()
       ? {id: 'locked', label: 'Engine locked', icon: 'lock', tone: 'warning', description: 'Log in', run: openLogin}
       : undefined,
   )
   ```

   Fields: `id`, `label`, `icon`, `tone`, `description`, `run`, plus opencode's `title`, `busy` and `pressed`
   (2026-12-10). Reference: opencode's `TitlebarItem` (`_ref/opencode/packages/plugin/src/gui/registries.ts:600-616`).

3. **Grouped, not avatars.** The items are grouped in one place, as bare tone icons like the eye, not avatar
   circles. On hover they deal out like cards, with real animations, and hovering an item shows a card with what it
   does.
4. **The card glides.** One hover card glides between the icons. It is the kit's `HoverCard`
   (`packages/ui-kit-system/src/hover-card.tsx`) extended with several triggers, each with a `value` (Ark's name),
   and a glide that copies zag's navigation menu idea (`@zag-js/navigation-menu`). Ark's collections are not used.
5. **The address is centred, Safari style.**
6. **The mockup is the reference** for look and motion: `~/Public/web/aidx-mockups/titlebar-stack/index.html`
   (approved: "ok much better", then "lgtm" after the centred address).
7. **No GSAP in the product.** The mockup's GSAP is translated to our own animation code.
8. **Core's items (2026-12-10).** Besides the eye, "engine locked" (Log in) and "engine outdated" are items too.
   "Engine unreachable" stays a toast. ("Engine stale" is gone: #1506 deleted the engine staleness check, 2026-12-10.)
9. **Order (2026-12-10).** Icons sort by tone, danger first.
10. **Place.** The group sits right after the connection dot, as in the mockup.
11. **The card (2026-12-10).** The host draws it from the item: the icon in its tone, `label`, and `description`.
    Every item shows it on hover. A click runs `run`; an item without `run` opens its card on click.
12. **The address at rest.** Only the current page, centred; on focus it slides left and shows the full address,
    all selected (the mockup's "Current page" mode).
13. **The kit's `HoverCard` is compound, Ark style (2026-12-10).** `HoverCard.Root`, `HoverCard.Trigger` (with
    `value`) and `HoverCard.Content`, Ark's own parts and names, with the glide built in; several triggers share the
    one card. Nothing else is added to the kit (`AGENTS.md`, "The design system").
14. **The single-trigger `HoverCard` moves to styled (2026-12-10).** The composed one with a `trigger` prop goes to
    `packages/ui-kit-chat/src/styled/hover-card.tsx` for now; its two users (`pane/context-tracker.tsx`,
    `composer/connected-agents.tsx`) import it from there.
15. **Locked: focus stays where it is (2026-12-10).** When the engine locks, focus does not move.
16. **Keyboard and motion are the mockup's** (decision 6): every icon is a button in the Tab order; focusing one deals
    the group out and shows its card; Escape folds the group; leaving it folds it after the mockup's pause. The
    timings and easings are the mockup's GSAP values, translated (`index.html` `rest()`, `expand()`, `collapse()`,
    `show()`, `hide()`, `dwell()`, `scheduleCollapse()`).
17. **The hover card opens and closes with the tooltip's motion (2026-12-10).** Not `anim-popup-in` and not the
    mockup's values: the kit's `popIn` / `popOut` from `tooltip-motion.ts` (open 160 ms, close 128 ms).
18. **`busy` stays `aria-busy` only for now (2026-12-10).** How a busy item looks comes later.
19. **Clicking an item with `run` folds the group and closes its card first, then runs (2026-12-10).** Nothing stays
    under what `run` opens (a dialog opened over the open card was closed with it).
20. **Settings opened from the eye closes back to where you were (2026-12-10),** like the address bar's Settings
    button (`from`).
21. **Every status icon has the hover background of the bar's other icon buttons, always (2026-12-10),** like the
    Connection button next to it (`SITE` in `address-bar.tsx`), not only while the group is dealt out.
22. **Locked while typing: keep focus as is (2026-12-10).** Omri locked the engine while typing and it works fine;
    nothing moves focus (decision 15 stands).
23. **The address re-centres instantly (2026-12-10)** when its width changes (navigation, an item appears, a resize).
24. **A long address keeps its folder path whole while it slides into edit mode (2026-12-10)** and cuts the page name
    with "…", so the slide ends showing what the input shows next.
25. **Clicking away mid-slide keeps the mockup's jump (2026-12-10):** the text jumps to the input's start, then slides
    back to the centre.
26. **Escape takes two presses with the suggestion list open (2026-12-10):** the first closes the list, the second
    leaves the address.
