# ui-kit-chat/src/primitives/thread

## Overview

Headless `Thread` compound: viewport with virtualized turns, messages, scroll-to-bottom, suggestions and empty state, plus viewport and turn-estimate contexts.

## Interface

- `thread.tsx`: the `Thread` compound, exported as `ThreadPrimitive`; `viewport-context.tsx`, `viewport-internal.tsx` and `turn-estimate.tsx`: the viewport and turn-estimate contexts; `virtualize-threshold.ts`: the turn count past which the thread virtualizes.

## Invariants

- Below `VIRTUALIZE_THRESHOLD` turns the overscan equals the turn count, so nothing is evicted; above it overscan is `EVICTING_OVERSCAN` (8) with a `ROW_ESTIMATE_PX` (72) estimate (`thread.tsx`).
- The plain list (no viewport) wraps its turns in a `flex flex-col` `data-thread-list` element (`PlainMessages`), so a class scoped to the chat's list (the `in-thread:` variant) applies there too, and its parent's gap is not added to the spacing the turns carry.
- The virtualized turns sit in one `data-thread-list` element with no gap between them: a turn's spacing is part of its own box (the styled layer's top padding), so the virtualizer measures it with the turn, and `TurnEstimator.estimateTurn(turn)` includes it.
- `Thread` (`Root`) takes `onNearStart`: the virtualized thread calls it when the viewport arrives within three viewport heights of the first row and is not scrolling, from the virtualizer's scroll and change handling. It is called once per arrival: again only after the viewport left the start and came back, or when rows were added in front while it stays there (a new first row), so a caller loads one older page per call.
- `useThreadViewport` throws `Thread.ScrollToBottom must be used within a Thread.Root`.

## Side Effects

- `thread.tsx` schedules `requestAnimationFrame` scroll-margin refreshes, refreshes the turn estimates when `document.fonts.ready` resolves and once the list's width stops changing (`@tanstack/pacer` `Debouncer`, `WIDTH_SETTLE_MS`), and never clears measured turn heights: the virtualizer's own resize observation gives mounted turns their new heights, so a resize unmounts and mounts nothing, and a refresh that moves unmeasured turns above the reader scrolls by the same amount so the turn they read stays put; it observes viewport width with `createResizeObserver`, and re-measures the scroll margin whenever the viewport's own children change (a `MutationObserver`, `childList` only), so the rows' offset follows content above them such as the empty-state welcome leaving; scrolling is driven by `createThreadVirtualizer` (behaviors).

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/ui-kit-chat` from the repo root
