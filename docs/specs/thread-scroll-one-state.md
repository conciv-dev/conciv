# One state for the thread's scroll

## Why

`behaviors/create-thread-virtualizer.ts` (489 lines) answers one question — where should the thread be
right now — from eight places that each hold part of the answer:

| state           | what it claims                                                   | writers |
| --------------- | ---------------------------------------------------------------- | ------- |
| `ownership`     | untouched / touched / aiming-at-end / gliding-to-end             | 2       |
| `landedOffset`  | the offset the thread landed on, or none                         | 6       |
| `restingAnchor` | resume following, or preserve the reader's offset                | 2       |
| `recovery`      | viewport attached / offset discarded / deferred behind a gesture | 4       |
| `lastReaderTop` | the scrollTop the last scroll event was compared against         | 5       |
| `reader` store  | travel, direction, scrolling                                     | —       |
| `landing` store | the element and the thread's first and last row key              | —       |
| `edges` store   | at the end, near the start                                       | —       |

over two more the thread does not own: virtual-core's `scrollOffset`, and the DOM's `scrollTop`.

Every scroll bug this package has had was two of those disagreeing, and every fix has written one more
of them in one more place:

- CONCIV-224: the landing was computed before the list's height was written.
- CONCIV-250: a code block's growth yanked the reader back, and the follow then believed they wanted it.
- CONCIV-285: the thread scrolled past its last message into empty space.
- CONCIV-290: Latest landed 158px short after the pane was resized.
- [#1704](https://github.com/conciv-dev/conciv/pull/1704): sending glided to the end, `restingAnchor` still said
  _preserve the reader's offset_, and the next layout settle put the reader back where they were. The fix was a
  ninth write to keep the two in sync.

CONCIV-256 had the same disease one level down, in the live code block, and was cured by replacing three
overlapping answers with one machine (`follow-newest-line-machine.ts`). This spec does that for the thread.

## The design

One pure machine, `behaviors/thread-scroll-machine.ts`, in the shape the kit already uses: `(state, event) →
{state, effects}`, no DOM, no Solid, unit-tested on its own. One adapter inside the virtualizer turns DOM and
virtual-core events into machine events and applies the effects.

### State

```ts
type ThreadScroll =
  | {type: 'following'} // the end is the reader's place; growth writes the end
  | {type: 'holding'; offset: number} // the reader's place; nothing writes but a re-attach
  | {type: 'travelling'} // a smooth command is on its way to the end
  | {type: 'detached'; resume: ThreadScroll} // the viewport left the DOM; resume says what to restore
```

The state IS the anchor: `holding` carries the offset to restore, `following` and `travelling` restore the end.
`restingAnchor`, `landedOffset`, `ownership` and `recovery` all collapse into it.

### Events

`reader-took-it` · `wheel-reached-the-end` · `key-pressed{key, shift, distanceFromEnd}` ·
`scrolled{offset, distanceFromEnd, pointerHeld}` · `content-grew` · `rows-appended` ·
`asked-for-the-end{reducedMotion}` (Latest, and a send) · `thread-replaced` ·
`viewport-detached` · `viewport-attached`

### Effects

`write-the-end` (one instant scroll write) · `glide-to-the-end` (jump to `GLIDE_VIEWPORTS` above the end, then one
smooth command) · `write-offset{offset}` · `cancel-the-command`

### The transitions that carry today's bugs

- `travelling` + `content-grew` → no write (the glide owns the offset until it arrives), which is what keeps a
  stream from fighting the animation.
- `travelling` + `scrolled` at the end, no pointer held → `following`. Arrival is observed, never assumed.
- `travelling` + `reader-took-it` → `cancel-the-command`, `holding{offset}`. The reader always wins.
- `travelling` + `viewport-attached` → `write-the-end`, not the offset the reader last rested on: the
  [#1704](https://github.com/conciv-dev/conciv/pull/1704) bounce cannot be expressed in this machine.
- `holding` + `content-grew` → no write, ever. CONCIV-250 cannot be expressed either.
- `asked-for-the-end{reducedMotion: true}` → `write-the-end`.

### What stays where it is

- virtual-core keeps item measurement, `scrollToFn` corrections and `shouldAdjustScrollPositionOnItemSizeChange`.
  The machine owns intent; virtual-core owns geometry. The adapter is the only place the two meet.
- `edges` (at the end, near the start) stays a derived store: it is read by the UI (Latest, paging), not by the
  machine.
- `reader` (travel, direction, scrolling) stays, as the rail's input, fed from the same `scrolled` event.
- The public `ThreadScroller` surface does not change: `items`, `totalSize`, `measured`, `atEnd`, `nearStart`,
  `readerScroll`, `landOnEnd`, `glideToEnd`, `measureRow`, `remeasure`.

## Tests

- `test/unit/thread-scroll-machine.unit.test.ts`: the machine, one case per transition above, including the
  [#1704](https://github.com/conciv-dev/conciv/pull/1704) case (`travelling` + `viewport-attached` writes the end)
  and the CONCIV-250 case (`holding` + `content-grew` writes nothing). Pure, no DOM, no budget pressure.
- No new browser test: the journeys that already cover this behaviour (`thread-replies`, `shell`, the launcher
  motion journey, the calm perf gate) are the proof the rework changed nothing a reader sees. They must pass
  untouched — a rework that needs its journeys edited has changed behaviour.
- Live check before the PR leaves draft: open the panel, scroll up, send, watch the offset for 15s; scroll up
  mid-stream and confirm the stream never pulls; press Latest from the top of a long thread.

## Risks

- This is the package's flakiest area, and the two hazards the README names stay real: virtual-core keeps a
  smooth command alive through user scroll events and re-aims it when the end moves, and it drops its prepend
  anchor while one travels. Both live in the adapter, as `cancel-the-command` on reader input and
  `thread-replaced` on a page landing above.
- One PR, no shim: the flags are deleted, not deprecated.

## Not in scope

CONCIV-82 (virtualizing by turn, so one long reply mounts everything) and CONCIV-200 (the wheel handler's layout
flush) touch the same file and stay for their own PRs.
