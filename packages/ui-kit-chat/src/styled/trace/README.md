# ui-kit-chat/src/styled/trace

## Overview

Trace view components: the collapsible trace list with its rail, tool and run rows, output blocks with copy, clamped bodies, permission prompts and action rows.

## Interface

- `trace.tsx`: the trace list; `trace-row.tsx`, `output-block.tsx`, `permission-block.tsx`, `action-row.tsx`, `clamp.tsx`, `rail.tsx`: its rows, output blocks, permission prompt, action row, clamped body and the rail (its CSS classes and the live run segment).

## Invariants

- `permission-block.tsx` handles keys only while the permission is pending: Escape rejects, Ctrl/Meta+Enter approves. It announces no decision: the host does, since it may drop the answered card at once. The card has no trace indent or rail mark: it renders outside the trace (the pane's permission strip).
- `output-block.tsx` resets the copy state after `COPY_RESET_MS` (3000).
- `trace.tsx:Trace` with `headless` has no header or fold toggle and is always open; its rail starts at the top of the trace. With `joinsBelow` the rail runs straight to the bottom of the trace with an arm on every row; when its turn opens with it and the turn above ends in a trace, the turn has no top padding (`railContinues`, `styled/thread.tsx`), so the trace's first row sits right under the last row of the trace above and stacked outside calls read as one continuous rail at one row pitch; any other joined trace (under a card, or after a card in its own turn) keeps the turn's gap and draws the rail up through it (`joinsAbove`, `RAIL_JOIN_ABOVE`, `h-chat-turn` above the trace at `start-chat-mark`).
- A group row (the page card's wrapper) sits on the turn's left edge, as a standalone card does (`GROUP_ROW_CLASS`, no indent), unless it joins a rail: only in an outside turn that follows an outside turn is it indented to the trace's content column (`GROUP_ROW_JOINED_CLASS`, `--chat-trace-content`), and there it draws its own rail piece (`RAIL_CARD_ELBOW`, or `RAIL_CARD_TEE` when the next turn is outside too): from one turn gap above the wrapper, at the spine's x, down to the middle of the card's header (its line, `--chat-trace-gutter`, plus the flush header's `pad-optical-2.5` at `--chat-text-md` above and below, so half of it is the gutter's half plus `0.625 * --chat-text-md * --optical-scale`, plus its 1px border), then an arm to the card's left edge (`--chat-trace-content`); a tee keeps the spine running to the bottom of the wrapper. Only the first group of such a turn is placed right: a second group in the same outside turn would draw its piece one gap above itself.
- The rail is drawn in CSS, per row, as fumadocs' table of contents draws its track: every `li` of the list draws its own spine segment through its full height (`RAIL_ROWS`), and every row line draws its tick at its own vertical centre (`RAIL_MARK`, part of `TRACE_LINE`), so rows grow with their padding and nothing is measured. The last row of a trace that does not join below draws an elbow in place of its spine and tick (`RAIL_END`). An opened body (`BLOCK`) resets the tick for the rows nested in it. Only the live run segment (the accent stretch from the row above to the running row, with its travel) is measured, from the `data-rail-line` row lines (`rail.tsx:TraceRail`).
- Rows are padded (`py-1.5` on `TRACE_LINE`) and the list has no gap, so hover boxes sit edge to edge. That padding is the trace's only vertical spacing: every row line (tool and run rows, the action row) is a `TRACE_LINE`, and a block (a row's opened body, `BLOCK`) has only a bottom padding the size of a row padding (`pb-1.5`), so a block sits one row padding below the line above it and the next row's hover box keeps one row padding of space below the block, the same as the gap between the frames inside a body (`gap-1.5`). Inside a block its children sit on its one gap (`gap-1`).
- Every row line, the trace header included, ends in one fold column: a foldable row's chevron (`FoldIndicator`), an empty slot of the same width on a row with nothing to fold (`FoldSlot`, `trace-row.tsx:TraceFoldableRow`, `basic-tool.tsx`), and on the header the same chevron for the whole trace, so every row's meta ends on one edge. The header is a fold row (`FOLD_ROW`: its hover background, its chevron shown on hover and when closed); its "Show trace"/"Hide trace" words are screen-reader only.
- A row's body is mounted even while the row is closed (`trace-row.tsx:TraceFoldableRow`, `lazyMount={false}`): a tool row reads its line (title, meta, mark) from the header its card publishes (`tool-call-card.tsx:ToolTraceRow`), so a row that starts closed (a code run whose only body is its folded script, a stopped call) shows the same line it shows once opened.
- `trace.tsx:Trace` renders inside its own `AgentRegistryProvider` with a registry of its own (`createRegistry` from `@conciv/ui-kit-system/agent`) that no agent reads, so none of its kit components register with the widget's agent. The trace is `data-agent-hidden` and never reachable by the agent; its rows carry the agent's own calls as labels, and in the widget's registry those labels would collide with the refs of the very call they show.

## Side Effects

- `clamp.tsx` and `rail.tsx` (the live run segment only) measure with `requestAnimationFrame` and resize observers.
- `permission-block.tsx` adds a `keydown` listener on its element; `output-block.tsx` writes to the clipboard.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/ui-kit-chat` from the repo root
