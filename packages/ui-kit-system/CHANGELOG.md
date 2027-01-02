# @conciv/ui-kit-system

## 0.0.27

### Patch Changes

- [#1912](https://github.com/conciv-dev/conciv/pull/1912) [`75358fe`](https://github.com/conciv-dev/conciv/commit/75358fe88ddbc3a35ee15706574801bd578103df) Thanks [@omridevk](https://github.com/omridevk)! - A menu's surface is rendered into the widget's layer instead of beside its trigger, so it paints
  above everything around it. A thread row is positioned with a transform, which makes it a stacking
  context, so an open menu could not rise above its own row: the message action bar's "..." menu
  opened over the next turn and that turn's text was painted across it, which read as the message's
  own words sitting in the menu as a row. Ark composes every menu as a portalled positioner, and the
  kit already renders its dialogs, drawers and tooltips through the same layer.

  The message action bar's menu is also denser now that it can be read: its rows take one optical step
  less (`pad-optical-1.5`), its surface the same `p-1` every other list panel uses, and their icons the
  `icon-lg` step, so an icon is as tall as the words beside it instead of two thirds of their line.
  The row keeps its one-line box: the icon preflight gives the icon the block margin its step leaves
  over, so a bigger icon never moves the line it sits on.

- [#1992](https://github.com/conciv-dev/conciv/pull/1992) [`36e9d5a`](https://github.com/conciv-dev/conciv/commit/36e9d5a093cfc35e589c63cfe164a71fa1cd698f) Thanks [@omridevk](https://github.com/omridevk)! - A padding utility sets padding, and a gap has a utility of its own. `pad-optical-<n>` also set
  `gap: var(--optical-px)`, so every flex or grid element that asked for optical padding silently got an optical gap
  between all of its children, which nothing in its class list said and the preset's own docs never mentioned. The rule
  now sets only `--optical-py`, `--optical-px`, `padding-block` and `padding-inline`.

  Two sibling rules say the gap out loud: `row-optical-<n>` sets that padding and `gap`, and `row-x-optical-<n>` sets
  it and `column-gap`, both from the same `--optical-px` the padding publishes, so one class carries a whole row and
  its halves cannot drift apart. Every element that wanted the gap now writes one of them in place of its
  `pad-optical-<n>`, the value is unchanged, and those rows look exactly as before; where a gap was never asked for it
  is gone, starting with the quick terminal header, whose six children were pushed apart and whose badge wrapped to
  two lines.

- [#1994](https://github.com/conciv-dev/conciv/pull/1994) [`0d4ea1a`](https://github.com/conciv-dev/conciv/commit/0d4ea1ad5fda38e149e19b77d3370cf887e79c71) Thanks [@omridevk](https://github.com/omridevk)! - Escape dismisses the top open layer and leaves the chat panel open, including when an agent opened the layer with focus in the composer.

- [#1922](https://github.com/conciv-dev/conciv/pull/1922) [`3f44510`](https://github.com/conciv-dev/conciv/commit/3f445102b9a5551df2f867a968d2f0b938d0cadf) Thanks [@omridevk](https://github.com/omridevk)! - Every floating surface in the kit opens in the widget's layer, not beside its trigger. A menu already
  did; a popover, a select, a combobox, a hover card and a colour picker did not, so any of them opened
  inside a thread row, whose `transform` makes it a stacking context no `z-index` can leave: the next
  turn painted across the open surface. `Select` and `Combobox` re-exported Ark's own positioner, so
  nothing in the kit stood between a caller and the defect; each namespace now carries its own
  `Positioner` part and every call site gets the layer without changing. A surface keeps its box and
  its placement; only its paint order changes.

  One wrapper does the portalling, so the next surface added to the kit cannot forget it: a namespace's
  `Positioner` part is that wrapper applied to its Ark component, and no file repeats the portal by hand.
  `FloatingPanel` was the last namespace without the part, so a panel opened inside whatever box held it
  and a story had to portal it by hand; it has the part now, and the hand-rolled portal is gone. Lint
  holds the line with nothing excused from it: rendering Ark's own positioner is an error, and one file
  renders it. The three surfaces that portal their own layer take the same wrapper without the portal —
  a dialog, whose backdrop and positioner travel as one subtree so a plugin can redirect both, a drawer,
  which stays in its box when it is contained, and the tooltip provider, which portals one root for every
  tooltip on the page. Each keeps the class merge and places itself, so no surface moves and no file asks
  lint to look away.

  The layer is now a place the widget owns rather than the page's body. Mounted in a shadow root it
  already was; mounted into a page it is the widget's own root, so a surface sits above whatever the
  widget sits above and a click inside one is a click inside the widget — with "Close on outside
  click" on, choosing from a dropdown no longer closed the panel.

  A click inside one is a click inside the widget; so is focus inside one. The panel's focus trap read
  focus inside a layered surface as focus taken by the host page, so opening a dropdown switched the
  trap off and closing it switched the trap back on — and arming the trap puts focus in the composer.
  It now counts the layer as the panel's own place, so a surface keeps focus while it is open and the
  composer is left alone when it closes.

  Which place that is only the host provider knows, and it told only the page-mounted path. Mounted in
  a shadow root — how the widget mounts in a host page — nothing named the layer, so the four focus
  predicates still read a surface's focus as the host page's: an armed trap pulled focus out of an open
  menu on the first Tab, and the keyboard could not reach the menu's own items. The shadow root is now
  the layer there, and the trap keeps its host element, so focus inside a surface is the panel's own in
  every host kind.

  The panel is not the only trap the widget arms. A plugin's page overlay has its own, and nothing told
  it about the layer either, so a plugin's floating surface lost the focus the widget used to give it:
  the field a plugin marks `autofocus` was found by scanning the trap's own box, and a layered surface
  is no longer in that box, so a comment popover opened with nothing focused and the user had to click
  before typing; a surface that did focus its own field had that focus pulled straight back to the pin
  that opened it, because the trap read the layer as somewhere else on the page. The plugin overlay's
  trap now counts the layer as its own in both senses — it looks there for the field to focus first, and
  it leaves focus alone once a surface holds it.

  The layer is the widget's own place, but it was not a themed one. It is a sibling of the element that
  carries the colour scheme and the skin, so with the terminal skin chosen a dropdown opened in the
  default skin: the conciv red where the panel reads green, rounded corners where the panel is square,
  and the panel's font nowhere — mounted in a page the surfaces fell back to whatever the page sets, and
  mounted in a shadow root to the reset the host puts on itself, so a menu rendered in a serif face
  beside a monospace panel. The widget now gives the layer the resolved theme the same way it already
  gives it to the shadow host, so a surface opens in the skin the panel is wearing and follows a skin
  the user changes while it is open. `data-chat-width` stays off it: it sizes thread turns, and no
  thread turn opens in the layer.

  A themed layer is a place to stand, not a face of one's own. `Popover` was the one kit surface whose
  content set no font: a select, a hover card, a dialog, a drawer and the list panel behind the menu and
  the combobox each named the skin's body face, and a popover took whatever the box it landed in happened
  to set. Inside the panel that was right by accident, and in a plain story it was not — a popover opened
  on the page's own face while a select beside it opened on the skin's, which in the terminal skin is the
  difference between a proportional face and JetBrains Mono. The popover's content now names the same
  face its siblings name, so it stands on its own wherever it opens and the layer's font is a floor rather
  than the only thing holding it up.

- [#1929](https://github.com/conciv-dev/conciv/pull/1929) [`2c3f0b8`](https://github.com/conciv-dev/conciv/commit/2c3f0b88d6d61fc67906e5bfe0f7ff475233d772) Thanks [@omridevk](https://github.com/omridevk)! - A confirm region can name the steps it covers, and typing in conciv's own composer no longer needs a person.

  `data-agent-confirm="<sentence>"` marked everything inside it as needing the person, so the wrapper around the
  composer's editor made `setValue` ask with the sentence "Sends this message as you" — a sentence about sending, on a
  step that sends nothing. An agent could not type a message at all without an answer to that ask, while the step it
  was really about, the submit, asked with the same words.

  A region may now carry `data-agent-confirm-on="<actions>"` beside its sentence, space separated, and then asks only
  for the actions it names; a region without it asks for every step, as before. The composer's editor carries
  `data-agent-confirm-on="submit"`, so an agent types and clears the draft on its own and the person is asked about
  the send. Send and the starter prompts keep their blanket mark: every step on them is a press that sends. A step's
  ask walks outward past a region that does not cover it, so an inner scoped region never weakens an outer one, and in
  development a `data-agent-confirm-on` with no `data-agent-confirm` on the same element reports itself.

- [#1994](https://github.com/conciv-dev/conciv/pull/1994) [`0d4ea1a`](https://github.com/conciv-dev/conciv/commit/0d4ea1ad5fda38e149e19b77d3370cf887e79c71) Thanks [@omridevk](https://github.com/omridevk)! - Share the Solid context helper between the plugin API and the layer stack. Plugins keep their existing import, and standalone positioners still render without a layer stack provider.

- [#1881](https://github.com/conciv-dev/conciv/pull/1881) [`069b27c`](https://github.com/conciv-dev/conciv/commit/069b27cac3037267bb33c7725379cf7166aa8c2c) Thanks [@omridevk](https://github.com/omridevk)! - Mounting an agent-aware component costs the same whatever else is on the page. The registry's indices are written in place instead of being copied entry by entry on every mount and unmount, a component kind's anatomy is read once instead of twice per instance, recording a part's events no longer rebuilds its prop object, and reading one value off a part's api no longer copies the whole api into a Map. Over 25 frames of scrolling a thread with 250 live parts: map entries copied 113,115 to 148, regex replaces 46,142 to 1,166, object keys enumerated 262,646 to 9,054.

- [#1881](https://github.com/conciv-dev/conciv/pull/1881) [`069b27c`](https://github.com/conciv-dev/conciv/commit/069b27cac3037267bb33c7725379cf7166aa8c2c) Thanks [@omridevk](https://github.com/omridevk)! - A component's anatomy is read once by the module that defines it, not cached in a module-level map: each machine package carries the reading of its own anatomy, so the scope name and the part selector are computed when the component's module loads and never per mount.

- [#2040](https://github.com/conciv-dev/conciv/pull/2040) [`09f1a24`](https://github.com/conciv-dev/conciv/commit/09f1a24ac26fba1254d156810940ebe1c3188b4a) Thanks [@omridevk](https://github.com/omridevk)! - `prefersReducedMotion()` answers from a signal again, so a component that reads it inside a memo or uses it as
  a reactive timer delay follows the OS preference when it changes. It keeps the one listener and no reactive
  root: a single `matchMedia` listener writes a signal, created the first time the question is asked.

- [#2035](https://github.com/conciv-dev/conciv/pull/2035) [`79207a0`](https://github.com/conciv-dev/conciv/commit/79207a0381c41b308e927a87f3df3c55a80ab7c0) Thanks [@omridevk](https://github.com/omridevk)! - `prefersReducedMotion()` reads the media query when it is asked instead of keeping a reactive one alive.
  It used to build a `createMediaQuery` inside a `createRoot` whose disposer was discarded and cache it in a
  module-level object, so the listener it registered lived for as long as the page and could never be
  released. Every caller asks it at the moment it is about to animate, so the answer is read then.
- Updated dependencies [[`e697dd3`](https://github.com/conciv-dev/conciv/commit/e697dd354b76febb37065d5c9fcf111ed6ee9262), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`b8a0705`](https://github.com/conciv-dev/conciv/commit/b8a0705efd9cb9b144ca916e7bb1747255ede98c), [`ea5cac7`](https://github.com/conciv-dev/conciv/commit/ea5cac7261d13ffb4d2792b2d1c9aa7ee5b5ee6b), [`e5932d6`](https://github.com/conciv-dev/conciv/commit/e5932d6eba92db018e027b24d17fee81e7f68e0d), [`5d991ff`](https://github.com/conciv-dev/conciv/commit/5d991ffa72b05ba338f99f8bbd1847cb9c0d2adc), [`2bc0f19`](https://github.com/conciv-dev/conciv/commit/2bc0f199766d7ec0720880668a934d9f50d47981), [`4f62403`](https://github.com/conciv-dev/conciv/commit/4f62403cf518cbba56ee42fb281289e63a568fe9), [`ecf3066`](https://github.com/conciv-dev/conciv/commit/ecf3066b04417aaf1d250b88a47d2cff87e1027b)]:
  - @conciv/errors@0.0.27
  - @conciv/types@0.0.27
  - @conciv/protocol@0.0.27

## 0.0.26

### Patch Changes

- [#1711](https://github.com/conciv-dev/conciv/pull/1711) [`eae6948`](https://github.com/conciv-dev/conciv/commit/eae694802bdf8e2df5d7578e225b70f43780c314) Thanks [@omridevk](https://github.com/omridevk)! - A part states the fact a story used to measure. Six kit stories reached for the box model — rects, hit tests
  and `scrollHeight` against `clientHeight` — to ask questions the parts never answered out loud, so the kit now
  answers them. A textarea carries `data-fit`, read back from its own box after it autosizes, and `data-rows` for
  the number of rows it shows. A capped code viewport carries `data-code-capped` when its log is longer than the
  cap it scrolls within. A popup's positioner carries `data-layer` with the rung it sits on — `tooltip`,
  `dropdown`, `modal` or `drawer` — so a tooltip opened inside a dialog can say where it sits instead of being
  hit-tested. The corner remove button on an attachment chip carries `data-corner`, naming the corner it sits
  outside of rather than leaving the chip's controls to be compared rect by rect.

- [#1725](https://github.com/conciv-dev/conciv/pull/1725) [`aaac015`](https://github.com/conciv-dev/conciv/commit/aaac01507c53fd7fc37d6fde8f430c21526bef23) Thanks [@omridevk](https://github.com/omridevk)! - A detached reactive root owns the cleanups registered inside it. A `createRoot` callback that declares no parameter gets Solid's shared page-lifetime `UNOWNED` sentinel instead of a root of its own: there is no disposer, the `detachedOwner` argument is ignored, and every `onCleanup` inside piles up on an array that lives as long as the page and never runs. The plugin composer slot, made once per mounted session, now takes its disposer, disposes the root it replaces when the session or the composer binding changes, and disposes the last one when the mounted session goes away, so a session switch no longer strands the slot's draft resource; it also genuinely inherits the owner the call always passed. The reduced-motion media query, created once per page on purpose, gets a real root as well rather than parking its listener's cleanup on the sentinel. What it returns and when it is created are unchanged. The status group's fold timer, scheduled from a pointer-out or focus-out handler where no owner is active at all, no longer asks `makeTimer` to register a cleanup that Solid then discards with a warning: it holds its own timeout and the component clears it on a second schedule, on an explicit turn, and on unmount. The fold timing is unchanged.

- [#1659](https://github.com/conciv-dev/conciv/pull/1659) [`227439c`](https://github.com/conciv-dev/conciv/commit/227439c1f947336eefd9ef401d34e9cb4fd22259) Thanks [@omridevk](https://github.com/omridevk)! - The chat thread no longer scrolls past its last message into empty space, and no longer offers "Latest" while the newest reply is already the last thing rendered. Two decorations inside the thread's scroller were holding the position of something that had moved: the row hover highlight kept the translate of the last row it sat on, and a trace's run rail kept its `--rail-bottom` when the run ended or the trace folded. Both are hidden by opacity rather than removed, and an absolutely positioned box still occupies scrollable layout at `opacity: 0`, so the scroller ran down to whichever sat lowest. Each now draws inside a layer that clips, so no offset it is given can reach past the content.

  Pressing "Latest" after the pane is resized now lands on the end the thread has, instead of stopping short of it: the browser's own smooth scroll could still be easing toward a target the resize had invalidated, and every re-landing path then declined to correct the frames it produced.

  A collapsible closes whether or not it may animate. Its height collapse was performed only by an animation, which `prefers-reduced-motion: reduce` disables, so readers with reduced motion closed a section and kept every pixel of its height with its contents hidden. The closed state now sets that height itself and the animation only eases between the two.

  A turn carrying a fenced code block is estimated as the capped block it renders as, rather than as wrapped prose of the same character count, so the thread's scrollbar states its length honestly while turns are still unmeasured.

- [#1434](https://github.com/conciv-dev/conciv/pull/1434) [`866c472`](https://github.com/conciv-dev/conciv/commit/866c472d655611ea0c66335a88011811ba60f94b) Thanks [@omridevk](https://github.com/omridevk)! - Sending a message while a tooltip in the last answer's action bar is open no longer stops the chat from updating: Refresh, Edit, Previous and Next now sit inside their tooltip instead of feeding it their button's state.

- [#1408](https://github.com/conciv-dev/conciv/pull/1408) [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd) Thanks [@omridevk](https://github.com/omridevk)! - Every error the widget agent's steps can end in now comes from its own `agent` error catalog (`agentErrors`, codes `agent.<NAME>`, like `agent.NOT_FOUND`), with a code, a status, a why and a fix, and the same message the agent read before. The four agent errors the `tool` catalog held (`MALFORMED`, `CALLBACK_THREW`, `OUTSIDE_CALL`, `ENGINE_SILENT`) moved there too. The agent tells a wrong guess, a missing component and an unanswered step apart by the error's code.

- [#1493](https://github.com/conciv-dev/conciv/pull/1493) [`91fd42e`](https://github.com/conciv-dev/conciv/commit/91fd42e96bb2c5e39a7313d8bf7a87189c3e0ccf) Thanks [@omridevk](https://github.com/omridevk)! - An agent action no longer keeps the pressed component alive for 15 seconds after it settles, and an answered permission check no longer holds its wait open until the timeout.

- [#1503](https://github.com/conciv-dev/conciv/pull/1503) [`2ba1593`](https://github.com/conciv-dev/conciv/commit/2ba15932093d3488ca94c28be861298ea1c83ab3) Thanks [@omridevk](https://github.com/omridevk)! - Colors now come from one closed set of tokens named with antfu's classes, a skin sets only the token values, and Storybook has a token page generated from the preset. The old color names are gone, the preset knows only the set's colors (no Tailwind palette, no `bg-white`), and its blocklist refuses `$` variable shorthand and `/NN` transparency on color utilities. The `conciv/no-color-literal` lint keeps hex, `rgb()`, `oklch()` and `color-mix()` values out of product source.

- [#1317](https://github.com/conciv-dev/conciv/pull/1317) [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa) Thanks [@omridevk](https://github.com/omridevk)! - The composer's context gains `submit()`, which sends the draft as the form does and resolves when the send is done; it
  rejects with `SEND_FAILED` when the attachment upload or the send fails. The rich text editor reports a submit's
  pending and failure, so an agent submit waits for the send and fails its step when the send fails.

- [#1616](https://github.com/conciv-dev/conciv/pull/1616) [`838ccc1`](https://github.com/conciv-dev/conciv/commit/838ccc1956c831e3a499ddefa3fe497cc07459b4) Thanks [@omridevk](https://github.com/omridevk)! - Dark mode separates its surfaces again: a card no longer shares the page's exact colour, sunken areas go deeper, and dark borders carry more weight than light ones rather than less. An active control now reads as pressed rather than merely hovered.

  Settings sits in the address bar wherever the panel has room for it, and folds into the connection card only on a narrow panel, where Panel position has always been. The card's leading separator shows only when a row precedes it, and the session menu's Context section appears only when there is usage to show.

  The settings rail stops paying for its spacing twice, so its tabs line up with the title above them and the cards beside them.

  A wide turn no longer gives the thread a horizontal scrollbar, and a screenshot says when it left conciv's own panel out.

- [#1399](https://github.com/conciv-dev/conciv/pull/1399) [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6) Thanks [@omridevk](https://github.com/omridevk)! - The ready-made Drawer takes `actions`, controls shown on the header's one row before the close button. A contained, non-modal Drawer's backdrop no longer takes clicks, so a click on the list under it reaches the list (an outside click still closes the drawer). Insights moves its back step, Previous, Next and More actions into that header row, and the details title no longer shows a focus ring when the drawer opens. The Drawer and the Insights plugin now write only the preset's vocabulary, which gains `data-pass-through:`, `aria-current:`, `after-header:`, `child-grabber:`, `pad-drawer-translate`, `ghost-bleed-start`, `grid-cols-label-value`, `grid-rows-label-value` and `leading-chat-tight`.

- [#1399](https://github.com/conciv-dev/conciv/pull/1399) [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6) Thanks [@omridevk](https://github.com/omridevk)! - The ready-made Drawer passes `onInteractOutside` through, so a caller can keep it open for a chosen outside click. A contained Drawer's fractional snap points are fractions of its container, not of the window, and it follows the container when it resizes, open or closed; every open starts at the first snap point. In Insights a click on another row while the details drawer is open now shows that row's details in one click instead of closing the drawer, and the drawer opens at half the height of the list it covers. A contained, non-modal Drawer draws no backdrop, so the list it sits over keeps its own colour instead of turning dark. In Insights, focus moving into the details drawer (a click, Tab, or following a link to a session or a run) no longer scrolls the list up under the filters or shows the drawer at full height; it stays at half until the user drags it. The Insights section tabs' bottom border runs edge to edge, like the header divider above it. A contained, non-modal Drawer's sheet draws its top edge with the emphasised hairline (`chat-line-2`), so in dark mode it reads as a sheet over the list rather than the list being cut off. A bottom Drawer's body ends at the sheet's visible edge at every snap point, so Tab never lands on a control hidden below the half-open sheet: the focused control is scrolled into view inside the visible part. A contained, non-modal Drawer's sheet lays the soft fill over the panel colour, so in dark mode it reads one step lighter than the list behind it; its text and controls keep their colours. A bottom Drawer's handle and header are compact, as in shadcn's drawer: a 12px handle strip, then 8px to the header and 8px to the content, so about 60px of chrome sits above the first line instead of about 95px. While a bottom Drawer is dragged, its content follows the sheet's edge on every frame instead of filling in only when it is released.

- [#1656](https://github.com/conciv-dev/conciv/pull/1656) [`96411e7`](https://github.com/conciv-dev/conciv/commit/96411e778168b573d5e575fc27d4bce657ddb766) Thanks [@omridevk](https://github.com/omridevk)! - A drawer dragged past its edge keeps the colour of the sheet: the strip that bleeds over the gap now carries the same pass-through fill the panel has, instead of reading one step darker.

- [#1427](https://github.com/conciv-dev/conciv/pull/1427) [`1ccf0da`](https://github.com/conciv-dev/conciv/commit/1ccf0da37a7bdbda88a9720e6084224558d6cf16) Thanks [@omridevk](https://github.com/omridevk)! - The ready-made Drawer returns focus to the element that opened it, even when focus moved into the drawer before its first frame. A contained Drawer keeps its snap point while its content changes, and reports itself expanded at its full snap point.

- [#1403](https://github.com/conciv-dev/conciv/pull/1403) [`a461d6e`](https://github.com/conciv-dev/conciv/commit/a461d6e7a178a896d4ac4aa6ba2cdc2b4952d603) Thanks [@omridevk](https://github.com/omridevk)! - Every "nothing here" place draws the same empty state. The kit gains `Empty` (shadcn's Empty: an icon tile, a title, a description and actions, centred in its space) and plugins draw it with `ctx.ui.Empty`. The whiteboard inbox, the recorder, the test runner and the chat pane's new session moved onto it.

- [#1542](https://github.com/conciv-dev/conciv/pull/1542) [`77c92df`](https://github.com/conciv-dev/conciv/commit/77c92df3fb51b611573633eef0108268c79ec7b7) Thanks [@omridevk](https://github.com/omridevk)! - Ten z layers named by purpose replace the twenty-one named per component; two elements on one layer stack in DOM order.

- [#1541](https://github.com/conciv-dev/conciv/pull/1541) [`d23fe22`](https://github.com/conciv-dev/conciv/commit/d23fe221b24c1954bacfb991fe4d15736212411a) Thanks [@omridevk](https://github.com/omridevk)! - The hover card sizes from its content with CSS and glides between triggers with a measured animation started by the trigger change, so no observer callback resizes what floating-ui watches.

  A hover card that moves to another trigger while open restarts its positioning for the new trigger, so floating-ui never swaps its observers inside its own resize callback. A caller that controls `triggerValue` gets the same restart when it changes the value.

  Menus no longer fit the viewport through floating-ui's measured available height. Their content is capped by the viewport height alone and scrolls when taller, so a menu's size never depends on where it is placed, and a menu that does not fit below its trigger flips above it.

- [#1509](https://github.com/conciv-dev/conciv/pull/1509) [`2405cd4`](https://github.com/conciv-dev/conciv/commit/2405cd42f6311a54071c314496f3ba8d7ae95f59) Thanks [@omridevk](https://github.com/omridevk)! - `HoverCard` is compound parts in Ark's names: `HoverCard.Root`, `HoverCard.Trigger` (with Ark's `value`), `HoverCard.Content` and `HoverCard.Context`. Several triggers share the one card, which glides between them, resizes to the new content and fades it in. The composed single-trigger `HoverCard` (`trigger`, `label` props) moved to `@conciv/ui-kit-chat`; `HoverCardGroup`, `useHoverCardGroup` and the `springEasing` export are gone.

- [#1399](https://github.com/conciv-dev/conciv/pull/1399) [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6) Thanks [@omridevk](https://github.com/omridevk)! - Insights: a click on any log, run or session row opens one details drawer over the list. It opens at half height with the status, the title, the facts and the sections for that kind. Links inside it (a log's session, a session's runs and errors, a run's logs) swap the content and add a back step. Runs are clickable, every empty list says what fills it or which filters hide its rows, and the Overview tiles and the errors-by-service bars drill down into Runs and Logs. Sessions always lists the session you are in, even one that has not run yet and whose terminal you opened. Plugins get `ui.FormatNumber`, Ark's `Format.Number` from the kit, and every number Insights shows (costs, counts, durations) goes through it.

- [#1233](https://github.com/conciv-dev/conciv/pull/1233) [`0ab97e3`](https://github.com/conciv-dev/conciv/commit/0ab97e3f7db952f4163d2d9869ff0d45adad0881) Thanks [@omridevk](https://github.com/omridevk)! - Add `Callout`, an inline note in four tones (info, success, warn, danger) built from `Callout.Root`, `Callout.Icon`, `Callout.Title` and `Callout.Description`, and expose it to plugins as `ctx.ui.Callout` (`title`, `tone`, `icon`, the description as children).

- [#1543](https://github.com/conciv-dev/conciv/pull/1543) [`7aa529f`](https://github.com/conciv-dev/conciv/commit/7aa529fd5f8d89e66a9cd0dcc7300317b97f6e8d) Thanks [@omridevk](https://github.com/omridevk)! - A class you pass to a kit part now replaces the kit's class of the same kind: every part merges it with `cn()`, which `@conciv/ui-kit-system` exports (tailwind-merge, taught the conciv preset's rules). A caller's longhand next to a kit rule's shorthand of another kind (`px-3` beside `pad-optical-1.5`) keeps both, and the stylesheet order decides between them. No `!important` is needed or allowed any more.

- [#1365](https://github.com/conciv-dev/conciv/pull/1365) [`bbbc0aa`](https://github.com/conciv-dev/conciv/commit/bbbc0aa01015f28bc4d251215465b639c95f63c2) Thanks [@omridevk](https://github.com/omridevk)! - A Drawer in the kit, on Ark UI's: it slides in from any edge, follows the pointer while dragged, snaps to its snap points, and can sit inside its nearest positioned box instead of the page. An agent can read it, open or close it, and move it between snap points. Plugins get it through the internal ui.

- [#1472](https://github.com/conciv-dev/conciv/pull/1472) [`46aad61`](https://github.com/conciv-dev/conciv/commit/46aad619cac246916bb455d1320804ad4615572f) Thanks [@omridevk](https://github.com/omridevk)! - The login dialog says "Authorizing…" while it checks a code, with the code boxes and "Send a new code" disabled until the answer comes. After a wrong or expired code, a failed check or a new code, focus goes back to the first code box, so you can type again without clicking. `PinInput` takes `disabled`, and its controls gain `focus`, also handed out through `onReady`.

- [#1366](https://github.com/conciv-dev/conciv/pull/1366) [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d) Thanks [@omridevk](https://github.com/omridevk)! - The login dialog opens on a route: `/login` with the panel closed, and `/panel/$sessionId/login` over the chat from the locked notice's Log in. The session routes and `/quick` sit behind one guard that waits for the boot login (a query per engine) and sends a locked browser to `/login`; the login routes send the page back once it is trusted. The dialog looks as before, its error texts now come from the widget error catalog, and the kit `PinInput` keeps only digits from a paste.

  The kit `PinInput` shakes its digits while it is invalid, so a wrong code gets a short shake (none with reduced motion).

- [#1405](https://github.com/conciv-dev/conciv/pull/1405) [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb) Thanks [@omridevk](https://github.com/omridevk)! - No loader flash: `minDelay(work)` in `@conciv/client` and `MIN_DELAY = {ms: 300, minMs: 500}` in `@conciv/types` (both re-exported from `@conciv/frontend-plugin-api`) settle work that finishes within 300ms at once, and anything slower no earlier than 800ms after it started. The engine query utils wrap a query's first load and every mutation in it, plugin bundle loads go through it, and the router's `defaultPendingMs`/`defaultPendingMinMs` read the same constant. The kit `Loader` (and so a busy button) stays hidden for the first 300ms through the `--chat-show-delay` token and the `anim-show-delayed` shortcut. The recorder waits for its recording and player through Suspense instead of its own loading branches. Plugins get `ctx.ui.Loading({title})`, a whole loading state (a small spinner above the title) that shows nothing for the first 300ms; the recorder, the terminal, the TanStack devtools and the shell's own loading states use it, so their titles no longer flash either.

- [#1533](https://github.com/conciv-dev/conciv/pull/1533) [`1ce19f1`](https://github.com/conciv-dev/conciv/commit/1ce19f17450df5bcb1a8f689f0e0faab56a7f44b) Thanks [@omridevk](https://github.com/omridevk)! - Layers are named: every z-index is a rung of one ladder, so a tooltip or dropdown opened inside a dialog or drawer shows on top.

- [#1446](https://github.com/conciv-dev/conciv/pull/1446) [`59ea0c2`](https://github.com/conciv-dev/conciv/commit/59ea0c2481ff01aefcc1b566839374852bae7c97) Thanks [@omridevk](https://github.com/omridevk)! - A chat panel no wider than 400px, such as a phone or a narrow docked strip, spends less width on padding: the panel's side inset and the trace gutter shrink there, so answers, tool rows and their output start closer to the edge. A window too short for the floating panel now gets the full sheet, as a narrow one does.

- [#1407](https://github.com/conciv-dev/conciv/pull/1407) [`89f85b7`](https://github.com/conciv-dev/conciv/commit/89f85b7d65162b320b25833e16e05cd8554332bd) Thanks [@omridevk](https://github.com/omridevk)! - Styles come from the preset alone: no class holds an arbitrary `[...]` value and no element sets a margin except to centre itself. Spacing is padding and the parent's gap. The preset names every value the kit used by hand (fonts, chat type steps, colours, radii, leading, tracking, and `touch:`/`pointer-fine:`/`data-open:` style variants). `pnpm conciv-publish check-uno-blocklist` and the `unocss/blocklist` lint keep it that way.

- [#1398](https://github.com/conciv-dev/conciv/pull/1398) [`d456789`](https://github.com/conciv-dev/conciv/commit/d456789c0a4f33385120cb1d5d67a71f8f8d8238) Thanks [@omridevk](https://github.com/omridevk)! - Every text box in the kit (buttons, inputs, selects, list and menu items, tabs, segments, tooltips, keycaps, callouts, radio cards, tag chips) pads its text from the font's line and cap height, so the space around the letters is the same on every side and a control's size follows its text size. Icon-only buttons are the same frame as a text button, with a one-line-tall glyph. `ClipboardCopyButton` takes Button's `icon-xs`, `icon-sm`, `icon` and `icon-lg` sizes through a new `size` prop. Text inside a control is centred on its capitals: Button wraps string children itself, and a new `ButtonLabel` part does the same for text inside mixed content.

- [#1439](https://github.com/conciv-dev/conciv/pull/1439) [`091978f`](https://github.com/conciv-dev/conciv/commit/091978f5110f1f032131aea4d846acebd352c6db) Thanks [@omridevk](https://github.com/omridevk)! - Pending permission cards now sit in their own strip above the composer, right above the queue, instead of at the end of the thread: the call's trace rows arriving later no longer push the card down while you reach for Allow or Deny. TracePermissionBlock drops its trace indent and rail mark. A TruncatedText reveal tooltip opens only when its text is clipped, so hovering text that fits no longer leaves an empty tooltip open that swallows Escape.

- [#1600](https://github.com/conciv-dev/conciv/pull/1600) [`c68010b`](https://github.com/conciv-dev/conciv/commit/c68010bfbd01c891359a0bb7463eb5326f4a90b2) Thanks [@omridevk](https://github.com/omridevk)! - A pin input centres its code boxes, and they are bigger and further apart, so a six-digit code reaches across the dialog that asks for it.

- [#1505](https://github.com/conciv-dev/conciv/pull/1505) [`a82efd5`](https://github.com/conciv-dev/conciv/commit/a82efd58d15b56240fb838a871bb8df4704c3c12) Thanks [@omridevk](https://github.com/omridevk)! - The Panel position menu checks only the current position, and each row reads icon, name, then the check at the far end, with icons that match the menu's button. Before, every row showed a check. Plugin menus' radio and checkbox rows put the check after the label in the same way. The kit `Menu` draws its `RadioItem`, `CheckboxItem` and `ItemIndicator` parts, and an indicator shows only on a checked row.

- [#1624](https://github.com/conciv-dev/conciv/pull/1624) [`3e964a9`](https://github.com/conciv-dev/conciv/commit/3e964a9813785792d7bf006660c841d4c79d6fa0) Thanks [@omridevk](https://github.com/omridevk)! - A user preference is declared once, in a file for its area, and read by key. `@conciv/types` holds the declarations and derives the key union, the key guard, the layer decode and each key's type from them; `@conciv/client` reads a key out of ordered layers with `latest`; the widget decodes each layer once and asks for the field it needs.

- [#1363](https://github.com/conciv-dev/conciv/pull/1363) [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e) Thanks [@omridevk](https://github.com/omridevk)! - Settings keep the session header and the session tabs at the bottom, with the view you opened them from selected, so Tab reaches it and pressing it returns to that view; the Settings link is marked as the current page there, and following it again (or Escape) returns to the view you came from. `ConcivInit.id` names a widget: a named widget keeps its history and its browser tab id across a reload of the page (conciv's own mounts are named `conciv`).

  `@conciv/ui-kit-system` exports `buttonClass`, the kit button's look for any element (a router link), and `ConfirmDialog` takes a `cancel` render prop that renders its Cancel as another element.

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.

- [#1580](https://github.com/conciv-dev/conciv/pull/1580) [`9b6e7ef`](https://github.com/conciv-dev/conciv/commit/9b6e7efa8fd43b2b284b9722d566800e5345acf5) Thanks [@omridevk](https://github.com/omridevk)! - Icons are as big as their text: every Lucide icon is `1em` square, and icons no longer carry a pixel size or a size class. The kit `Icon` and the plugin API's `ui.Icon` no longer take `size`.

  Spacing and sizes use fewer numbers: every padding, gap, inset, translate, width and height that sat between two common steps moves to the nearest one, so a few paddings, gaps and popup widths shift by a pixel or a few.

  The launcher's robot sits a little higher in its button, halfway between the whole drawing centred and its head centred; `robotSkin` gains `headFractions`, the head's top and bottom as fractions of the drawing, for that. The launcher's "Unauthorized" label holds its warning icon, which fades in as the label opens, and the corner badge fades where it rests.

- [#1392](https://github.com/conciv-dev/conciv/pull/1392) [`8bf27bf`](https://github.com/conciv-dev/conciv/commit/8bf27bf152459e0381a526be3d0c5316d9240e50) Thanks [@omridevk](https://github.com/omridevk)! - A TextField with no visible label is no longer wrapped in an unnamed group.

- [#1382](https://github.com/conciv-dev/conciv/pull/1382) [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d) Thanks [@omridevk](https://github.com/omridevk)! - `TextArea` autosize measures right on pages whose CSS transitions textarea padding or font size: the hidden measuring copy no longer transitions, so it no longer reports a row height of a few pixels and clamps the field short of its text. A `TextArea` also stops measuring itself, and calling `onHeightChange`, after it unmounts.

- [#1709](https://github.com/conciv-dev/conciv/pull/1709) [`55e381a`](https://github.com/conciv-dev/conciv/commit/55e381aef68c94e1509f2d7114e8609b472ed9d6) Thanks [@omridevk](https://github.com/omridevk)! - The one tooltip stands over the trigger it names. Sweeping the pointer along a row of triggers left the tooltip box parked over a trigger the pointer had already passed while its text named the trigger it pointed at now: each switch registered another continuous placement on the shared positioner, pinned to the trigger it was born on, and every one of them kept writing a position until whichever wrote last won. The tooltip now takes its position only from the state it is in, so one switch leaves one placement behind.

- [#1444](https://github.com/conciv-dev/conciv/pull/1444) [`365a8ae`](https://github.com/conciv-dev/conciv/commit/365a8aee102750c6a446d5bb4b3731064c2f2988) Thanks [@omridevk](https://github.com/omridevk)! - Closing the Session options popover, or any menu or popover behind an icon button, with Escape no longer opens the button's tooltip when focus returns to it, so the next Escape closes the panel instead of a tooltip.

- [#1353](https://github.com/conciv-dev/conciv/pull/1353) [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01) Thanks [@omridevk](https://github.com/omridevk)! - A grouped tooltip leaves its group only after its tooltip has stopped. Removing a row of grouped tooltip buttons while one of them showed its tooltip could freeze the widget in a Solid cleanup error; it no longer does.

- [#1676](https://github.com/conciv-dev/conciv/pull/1676) [`dbb6f80`](https://github.com/conciv-dev/conciv/commit/dbb6f801cc8e3ce631d51a63d47ebfc95fa136b3) Thanks [@omridevk](https://github.com/omridevk)! - Tooltip layer tracking no longer accumulates a key per tooltip for as long as the widget stays mounted: the provider keeps its layer elements in a `ReactiveMap`, which releases a per-mount key once nothing reads it, where the previous store object kept a signal node for every key ever read.

- [#1546](https://github.com/conciv-dev/conciv/pull/1546) [`ce7f05a`](https://github.com/conciv-dev/conciv/commit/ce7f05a18462cad81e1f76c8c0fe9afbde1022c5) Thanks [@omridevk](https://github.com/omridevk)! - The tooltip sizes from its label with CSS and glides between triggers with a measured animation started by the swap, so no observer callback resizes what floating-ui watches.

- [#1445](https://github.com/conciv-dev/conciv/pull/1445) [`e7df27a`](https://github.com/conciv-dev/conciv/commit/e7df27acce96427e5e897659af5da1af4c0b535a) Thanks [@omridevk](https://github.com/omridevk)! - An icon button with a tooltip is one element again: a tooltip trigger no longer wraps its button in a span; the button takes the tooltip trigger's props merged with its own trigger props, and a button that is also a menu, popover or button machine shares one trigger id with it. The tooltip's own focus, blur and pointer handling runs on the button, and it still stays closed when a closing menu or popover hands focus back, so one Escape then closes the panel. The Session options button now looks pressed while its popover is open. A caller's `onClick` on the composer's Add attachment button runs before the file picker opens, which `preventDefault` cancels.

- [#1421](https://github.com/conciv-dev/conciv/pull/1421) [`79bb931`](https://github.com/conciv-dev/conciv/commit/79bb9312f96024d699efa6af3a8b9876134dea2d) Thanks [@omridevk](https://github.com/omridevk)! - Kit polish: relative times use tabular figures; dark danger reads as danger beside the clay accent; faint ink passes 4.5:1 on panels in both skins and schemes; buttons settle their press over 160ms and danger's hover fades; tab triggers give press feedback; text fields show hover and a not-allowed cursor when disabled; the scroll thumb is neutral ink; a collapsible closes faster than it opens; the dialog backdrop fades and its content scales in from the centre; popovers, menus, selects, hover cards and the colour picker scale in from their trigger.

- [#1521](https://github.com/conciv-dev/conciv/pull/1521) [`b7c1d4f`](https://github.com/conciv-dev/conciv/commit/b7c1d4f1e2f7496a1f5abd615d1d3ca6651dc678) Thanks [@omridevk](https://github.com/omridevk)! - The shared UnoCSS preset holds only the design two packages share: the theme sits on Wind4's own keys (`rounded-lg`, `font-mono`, `ease-out`, `shadow-lg`, `text-sm`) and the `*-chat-*` type, radius, font, ease and shadow classes are gone, while styling that one component uses lives in that component. The skins are hand-written CSS variables in `@conciv/ui-kit-system/tokens.css`, switched by `data-theme`, and the generated skin modules and token data exports are removed. In the terminal skin every corner is square and pills stay round. The launcher, edge tab and status group count badges share one round badge. A panel ruler lit by a touch goes dark when the finger lifts.

- [#1382](https://github.com/conciv-dev/conciv/pull/1382) [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d) Thanks [@omridevk](https://github.com/omridevk)! - Escape closes the panel while a tool card, trace or reasoning block is expanded; before, any expanded one kept the panel open. Hand-rolled copies of library code are replaced by the libraries already in use: media queries by `@solid-primitives/media`, resize and font-load listeners by the solid primitives, the online listener by TanStack Query's `onlineManager`, the persist batch by a `@tanstack/pacer` Debouncer, plugin dialog Escape and exit by zag's layer stack and Presence, the page agent's waits by Solid's `observable` and `AbortSignal`, and the engine's port retry, waits and races by Effect. `createLatest` leaves the plugin API (it had no caller; read async data with `useQuery`), and `useSizeHandle` leaves `@conciv/ui-kit-chat` (no caller).

- [#1317](https://github.com/conciv-dev/conciv/pull/1317) [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa) Thanks [@omridevk](https://github.com/omridevk)! - The widget agent's fixes from review: a widget call ends when its tab goes or another session takes it, agent edits
  reach a controlled field's onInput, act arguments are checked per component, a press settles on its button's pending
  and error and carries the agent source, the history leaves out controls kept from agents, an agent submit the composer
  cannot send fails, the session picker searches and opens on an agent's step, "Sent by the agent" is per send and covers
  the starters, `conciv tools` calls are another agent's, and an icon button with a tooltip keeps the caller's type.

- [#1317](https://github.com/conciv-dev/conciv/pull/1317) [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa) Thanks [@omridevk](https://github.com/omridevk)! - The widget's own components join an agent layer ported from ui-sdk: every kit component registers itself, and agents
  read and change the widget through the engine's `agent_snapshot`, `agent_act`, `agent_query` and `agent_history`
  tools. Steps marked `data-agent-confirm` ask the person on the approval card, and a person's changes reach the chat
  agent's next turn.

  The agent sees ui-sdk's component and action names, with `PasswordInput`, `CheckboxGroup` and `TextArea` as ui-sdk's
  components. Change details carry `canceled` and `event`, and commit callbacks get `{reason, source, event?}`. A throw
  from an app's change callback fails the agent's step. A message the agent submits through the composer shows "Sent by
  the agent" on its prompt row, and Stop marks the calls it ended as cancelled in the trace.

- [#1487](https://github.com/conciv-dev/conciv/pull/1487) [`4580612`](https://github.com/conciv-dev/conciv/commit/458061261a87aea92621fff71b01dbfd1b0e994e) Thanks [@omridevk](https://github.com/omridevk)! - Each widget on a page sends its log lines to its own engine. Before, the last widget to mount took every widget's lines, and after it unmounted they reached no engine. A plugin's `ctx.log` and its runtime's `Log` lines go to the widget that runs it. A widget that fails to start, and a kit failure with no callback to take it, is reported to the page console with `reportError`.

  The widget's `logLevel` option is gone from `createConciv`, `mountConciv` and the React, Preact and Solid `ConcivWidget` props, and the bundler plugins no longer pass it to the page: the engine's log level decides which widget lines are kept. A line the widget logs after it unmounts, and a batch the engine never took, is printed to the page console.

  A plugin's `ctx.log` (engine and browser) and `useLog()` are evlog's `Log` and take evlog's call forms: `ctx.log.info({message: 'the sync ran', count})`, `ctx.log.error({message: 'the sync failed', error})`.

- [#1596](https://github.com/conciv-dev/conciv/pull/1596) [`7f2513a`](https://github.com/conciv-dev/conciv/commit/7f2513afc16022659029c7aa4d257ae060ce6a7a) Thanks [@omridevk](https://github.com/omridevk)! - The widget's layout now measures its own box instead of the window. Its breakpoints — the phone layout for the panel tabs, the mobile plugin views, the plugins' `phone` flag and the compact session header, and the sheet threshold the launcher reads — come from the size of the widget's own host element, measured with a `ResizeObserver`, falling back to the window only where the widget really is the window. In a dock the host is its container rather than the window, so those breakpoints now describe the surface the user is looking at; and a page shown at another viewport size by the viewport plugin no longer flips the widget floating above it into its phone layout.

  `@conciv/ui-kit-system` exports `useEnvironmentContext` beside `EnvironmentProvider`, so a consumer reads the root node it provided through the kit rather than reaching into Ark UI itself.

- [#1425](https://github.com/conciv-dev/conciv/pull/1425) [`2efd173`](https://github.com/conciv-dev/conciv/commit/2efd1737ef376d22dce84104af1f23f43fa1e5c1) Thanks [@omridevk](https://github.com/omridevk)! - FormatNumber, RelativeTime and ByteSize format in the browser's locale, the same one plain Intl strings use, without changing the widget's text direction.
- Updated dependencies [[`edd5800`](https://github.com/conciv-dev/conciv/commit/edd580062f540409dc483a5096961955e9399b98), [`47c3964`](https://github.com/conciv-dev/conciv/commit/47c3964949144487b7c222509a89f30fbc4ece33), [`6ae8d11`](https://github.com/conciv-dev/conciv/commit/6ae8d11a2bce507dcfbc06d8ac0571cba28461e0), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`3a502e9`](https://github.com/conciv-dev/conciv/commit/3a502e9c5570f7078e1a992b528fee54ce5fdd18), [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd), [`d61feb6`](https://github.com/conciv-dev/conciv/commit/d61feb60ab55ef7a10b155bbaecdea01ffa84d3f), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`349fd29`](https://github.com/conciv-dev/conciv/commit/349fd294fbc69ecd932cf636cf131444edb88b7f), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`f1aa74c`](https://github.com/conciv-dev/conciv/commit/f1aa74c697d6958481cdd0d69240faa67c54d4f2), [`8475d65`](https://github.com/conciv-dev/conciv/commit/8475d6554abbacd5571d8048214d443238ad49b5), [`36cbeef`](https://github.com/conciv-dev/conciv/commit/36cbeef1464e6893cd8ceb81555529a51c49258b), [`5dcbce8`](https://github.com/conciv-dev/conciv/commit/5dcbce875ed344a62f155c4a5fb05515607f8faa), [`88caf6a`](https://github.com/conciv-dev/conciv/commit/88caf6ac619d270501dfbfbfe1f7b466c4da2016), [`6fbf78d`](https://github.com/conciv-dev/conciv/commit/6fbf78d2fe8c542730edcf989ff50015874d8aef), [`03e1963`](https://github.com/conciv-dev/conciv/commit/03e1963566ae3af39ef11c1078d005aeb48b1d7a), [`74386f8`](https://github.com/conciv-dev/conciv/commit/74386f879bb39a2ebb2ba511314320a53500195b), [`871671a`](https://github.com/conciv-dev/conciv/commit/871671abea56d7d9599d2fcb94381cf18dd7b209), [`88c126a`](https://github.com/conciv-dev/conciv/commit/88c126afc5ad556573f4e5fa05ec37edebb3bca4), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`e189130`](https://github.com/conciv-dev/conciv/commit/e189130cf7634678e953a6404420c46bd8727f16), [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`f796d92`](https://github.com/conciv-dev/conciv/commit/f796d92068c1b0c5d937b85552f2c8b9748cfbf6), [`8b28d21`](https://github.com/conciv-dev/conciv/commit/8b28d2113aadc3c6f58d62f80001de84c038f623), [`bc3d337`](https://github.com/conciv-dev/conciv/commit/bc3d3375ec6d11c715d945ede3ce744cddefeef4), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb), [`abc466f`](https://github.com/conciv-dev/conciv/commit/abc466f7e15b088af2426bb6d45b074570cbaf13), [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb), [`15c851a`](https://github.com/conciv-dev/conciv/commit/15c851add6071aab439073dd36c6d2a5cddc0f41), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`5c7f9f4`](https://github.com/conciv-dev/conciv/commit/5c7f9f40fa091c499eddba5fdcef9bff4ce8d45f), [`d041978`](https://github.com/conciv-dev/conciv/commit/d041978c739497ba6920756bb7be466b6bd07589), [`055b6cf`](https://github.com/conciv-dev/conciv/commit/055b6cfab6709635a3597d2e4aaebfddca650c30), [`968dea8`](https://github.com/conciv-dev/conciv/commit/968dea89cff6c10d43cdc80be38210d404a378ba), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`b0f1e38`](https://github.com/conciv-dev/conciv/commit/b0f1e3836ed92fe8c7c840f9722f63110e09d513), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118), [`2c12a2b`](https://github.com/conciv-dev/conciv/commit/2c12a2bdd69de74e98108b0b585ef9825326437e), [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72), [`90a666f`](https://github.com/conciv-dev/conciv/commit/90a666feee0f0143ffe7fd326a49cde27ac0e576), [`1e78b33`](https://github.com/conciv-dev/conciv/commit/1e78b3371a2445c01dc75e3a0d76f132df3b3150), [`af43ced`](https://github.com/conciv-dev/conciv/commit/af43ced6976ed06b0c3e6397e8b4ce960cd64882), [`3e964a9`](https://github.com/conciv-dev/conciv/commit/3e964a9813785792d7bf006660c841d4c79d6fa0), [`d5a802b`](https://github.com/conciv-dev/conciv/commit/d5a802b6ca463e28aecd19712204def32603e8f5), [`5f39942`](https://github.com/conciv-dev/conciv/commit/5f399427ed22800a698902da103605455f2104f7), [`4c0e4e0`](https://github.com/conciv-dev/conciv/commit/4c0e4e075bd6b7dcb908621d79091159aa022d60), [`aa122fc`](https://github.com/conciv-dev/conciv/commit/aa122fc90e67daac08e0dd61844958368905db09), [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451), [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451), [`fc81af0`](https://github.com/conciv-dev/conciv/commit/fc81af0f015246fbd1c434b088f9181bfd7675d8), [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0), [`ffe229e`](https://github.com/conciv-dev/conciv/commit/ffe229efd8199f143d00246607a13024e1f31cac), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118), [`f7a7b7e`](https://github.com/conciv-dev/conciv/commit/f7a7b7e545dfd83a531552031243b9c53ee85df1), [`ab99762`](https://github.com/conciv-dev/conciv/commit/ab99762b4b51e37cb517c51f3e65a78bb1c25068), [`02e03ac`](https://github.com/conciv-dev/conciv/commit/02e03ace7f819f3456403187a167733c45e718c9), [`d928775`](https://github.com/conciv-dev/conciv/commit/d92877546e3e25417422cfe94b5e8e5a3630acfd), [`e95bf9e`](https://github.com/conciv-dev/conciv/commit/e95bf9e5bd8a0a6d99c90836f0d5f702cebfb004), [`5aa3098`](https://github.com/conciv-dev/conciv/commit/5aa3098491a01099dfd5590b4af23a0b698a03bd), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`573a2f2`](https://github.com/conciv-dev/conciv/commit/573a2f2361f8211c418545235e6516471a83be7d), [`f6ca354`](https://github.com/conciv-dev/conciv/commit/f6ca354dab51ae2d4e1525aebbd1e975e59eae7a), [`1ce9494`](https://github.com/conciv-dev/conciv/commit/1ce9494c225eef16865aab70bc254b404fe6c05f), [`6038be6`](https://github.com/conciv-dev/conciv/commit/6038be64d9bb35a4ce37157396f553472590d232), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33)]:
  - @conciv/types@0.0.26
  - @conciv/errors@0.0.26
  - @conciv/protocol@0.0.26

## 0.0.25

### Patch Changes

- [#1217](https://github.com/conciv-dev/conciv/pull/1217) [`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41) Thanks [@omridevk](https://github.com/omridevk)! - Every library builds with tsdown, as devframe builds its packages; Vite builds only the app bundles (the widget, the
  shell and the plugins' `./plugin-experimental` bundles). A library's `dependencies` and `peerDependencies` stay
  external, so some kits now import packages they used to bundle. `@conciv/unplugin` depends on `@conciv/protocol`.

- [#1210](https://github.com/conciv-dev/conciv/pull/1210) [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243) Thanks [@omridevk](https://github.com/omridevk)! - Every error conciv makes now comes from an evlog error catalog, with a stable code, a plain message and, where
  someone can act on it, a why and a fix. The core catalogs live in one new package, @conciv/errors, so packages
  compare codes without importing each other; each plugin keeps its own catalog, and the app provides @conciv/errors
  to plugins. Plugin.define accepts any Error, so a plugin fails its entry with its own catalog error; a plugin that
  fails to load reports its code, message and fix. Error screens, the run error row, toasts and plugin load errors show
  the fix when the error carries one, and the conciv-try CLI prints a failure as its code and message, then its why and
  fix only when they are set.

  Codes that reach agents and the widget change with it: an outside run without a tab answers `ai.NO_TAB` (was
  `NO_TAB`), a send to a deleted session fails with `session.DELETED` (was `session_deleted`), a code-mode tool error
  reaches the agent as `<code>: message` with its full catalog code, and the widget shows the engine's fix for an rpc
  error. The protocol's `ValueTooLargeError` is gone: an oversized instruction entry fails with
  `instructions.VALUE_TOO_LARGE`.

- [#1212](https://github.com/conciv-dev/conciv/pull/1212) [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d) Thanks [@omridevk](https://github.com/omridevk)! - Every package builds with Vite: one shared library build in `@internal/vite-config` (Vite environments, `rolldown-plugin-dts` for the declarations). tsdown and the separate `tsc` declaration step are gone. Libraries with several entries ship one file per module, so no declaration chunk sits outside `exports`. `experimental()` configures only the `client` environment.

## 0.0.24

No changes in this release.

## 0.0.23

### Patch Changes

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - The hover card's content is a group named after its trigger.

- [#1142](https://github.com/conciv-dev/conciv/pull/1142) [`84ea7e3`](https://github.com/conciv-dev/conciv/commit/84ea7e3fe676a4c875535e2f20ca3bc6ffa84c93) Thanks [@omridevk](https://github.com/omridevk)! - A plugin declares its own icons as SVG documents in `Plugin.define({icons})`, and names them through `ctx.icons` in every SDK icon field and in `ctx.ui.Icon`, as opencode's plugins do: `IconName` is now `AppIconName | PluginIconName`. The app draws every icon name through one `Icon` from `@conciv/ui-kit-chat`, and tool cards show an icon in their header (the TanStack cards and the inspector chip show the TanStack logo).

- [#1112](https://github.com/conciv-dev/conciv/pull/1112) [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c) Thanks [@omridevk](https://github.com/omridevk)! - A pointer press on a tooltip trigger before its tooltip opens now cancels the pending open, and the tooltip stays closed while the button is held, so dragging a whiteboard pin no longer shows its label mid-drag. Whiteboard pins sit under the chat panel, and the chat hides while the pin drift prompt is open.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - A `VirtualList` row keeps its node when a refetch moves it to another place in the list, so a session picker row clicked while the list reorders still opens that session instead of losing the click.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - `isSkinName` accepts only the skins conciv ships. A stored skin or a page `--conciv-skin` of `toString`, `constructor` or another built-in object name falls back to the default skin instead of being taken as a skin.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - Escape pressed while a switch thumb is held cancels only the drag: the switch goes back to how it was and the key no longer also leaves the settings screen.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - A grouped tooltip closes on Escape through the tooltip's own Escape handling only, instead of a second window key listener that did the same.

- [#1096](https://github.com/conciv-dev/conciv/pull/1096) [`3c4c575`](https://github.com/conciv-dev/conciv/commit/3c4c575d23931e2c3714b38fa853d2b9942ddade) Thanks [@omridevk](https://github.com/omridevk)! - A tooltip opened while its panel is still rising into view shows beside its button instead of sticking to the top-left corner.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - A virtual list row redraws when its item's key changes.

- [#1022](https://github.com/conciv-dev/conciv/pull/1022) [`35347d2`](https://github.com/conciv-dev/conciv/commit/35347d2abd0aeb696eaa04e8df49ca7bc1d44fa9) Thanks [@omridevk](https://github.com/omridevk)! - Code in tool cards sits on the same sunken surface as the JSON and console bodies. The preset gains a `rounded-chat-sm` radius token for the small chat corner.

  A file's name is now the header of its code block, set apart from the code by a line. Every code and diff block has a copy button, in the header when the block names a file and at the top right otherwise, and a block cut short by its height limit shows how many lines are hidden and opens to show them all.

  A bash call shows one box: its command is the header row, with copy and the expand control on that same line, and the output below. A long block shows exactly eleven lines (seventeen for logs and files) and its expand control names the true number of hidden lines; the trace row no longer clamps a code block a second time. Search matches, code-run output and a finished code fence in a chat message use the same header. Every icon in a kit button is a block box, so it centres with its label at any line height.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - Buttons and text fields follow one size scale, the same height in every browser. `Button` sizes: `xs` 24px with 11px text, `sm` 28px with 12px text, `md` (the default) 32px and `lg` 36px with 13px text, so no button's text is larger than the panel's body text. Square icon buttons come in `icon-xs` 24px, `icon-sm` 28px, `icon` 32px and `icon-lg` 36px. `TextField` takes `size` `md` (32px) or `lg` (36px), as tall as a `Button` of the same size, so the two line up in a row. Medium buttons and inputs are 32px tall, they were 38px; small buttons are 28px, they were 22px, and the compact ones (session list retry rows, recorder actions) use `xs`. A plugin's `Ui.Button`, `Ui.IconButton` and `Ui.TextInput` map their small, normal and large sizes onto this scale. The rest of the kit's controls follow it too: `TooltipIconButton` defaults to the 32px `icon` size, the `Select` trigger, `ComboboxSelect`, `NumberInput`, `PasswordInput` (its show and copy buttons now 28px), `TagsInput`, the `ColorPicker` swatch and hex input, and the `Tabs` trigger are 32px, and the widget's settings back button, quick terminal header buttons, empty-state starters, conversation retry button and the whiteboard inbox toggle use the scale's sizes instead of 36 and 38px. The settings Views list's pin buttons are 32px too, they were 30px.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - `Dialog` now also exports its parts (`Dialog.Root`, `Dialog.Portal`, `Dialog.Backdrop`, `Dialog.Positioner`, `Dialog.Content`, `Dialog.Header`, `Dialog.Title`, `Dialog.Body`, `Dialog.Footer`, `Dialog.CloseTrigger`, plus Ark's `Dialog.Trigger` and `Dialog.Description`), so you can compose a dialog with a close button or your own layout and still get the kit's look and its shadow-root mounting. The ready-made `Dialog` works and looks exactly as before. `Dialog.Layer` holds one dialog's `Dialog.Backdrop` and `Dialog.Positioner` so dialogs opened one over another stack by document order, `Dialog.Content` marks itself `aria-modal="true"`, and `activeElementIn` and `isShadowRoot` are exported for code that tracks focus across a shadow root.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - With reduced motion on, the `Loader` is drawn as one still ring of even brightness instead of a fixed crescent whose ink sat low, so beside text it no longer reads as off-centre. The moving loader is unchanged.

- [#873](https://github.com/conciv-dev/conciv/pull/873) [`e7ddc30`](https://github.com/conciv-dev/conciv/commit/e7ddc30247704fa779205cbb8aef14505213b981) Thanks [@omridevk](https://github.com/omridevk)! - Keyboard focus works inside a shadow root: menus open on Enter and arrow keys, selects open on arrow keys, tabs move with arrows, Home and End, a number input commits its value when you Tab away, a hover card opens on keyboard focus, and switches, checkboxes and radio items show their focus ring, even when focus arrives from another control in the same shadow root. Before, these only worked when focus came from outside the widget.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - `Loader.Root` takes a `bare` flag that drops its own padding, so a loader can sit inline next to text without an important override.

- [#827](https://github.com/conciv-dev/conciv/pull/827) [`f2d65ca`](https://github.com/conciv-dev/conciv/commit/f2d65ca836ddf7ff5cdd79bcd56a4f7aab86bb00) Thanks [@omridevk](https://github.com/omridevk)! - A long chat session no longer leaks memory through truncated text and icon button tooltips: the shared tooltip group kept one reactive slot for every row that ever mounted, so a tab driven by an outside agent grew by about 50 slots per page call. The chat panel's focus trap now lets go while focus sits on the host page, so Tab on the host page moves through the host page instead of jumping into the panel, and the trap no longer rescans the panel on every chat update while an agent drives the page.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - The menu separator draws only its own line: the hr's reset border no longer adds a bright second line in dark mode.

- [#937](https://github.com/conciv-dev/conciv/pull/937) [`e67cfba`](https://github.com/conciv-dev/conciv/commit/e67cfba64e8f66b708b16d3e5c1fd031f4984511) Thanks [@omridevk](https://github.com/omridevk)! - Menus and popovers fit the space the screen has. On a short screen the composer pill menus, the Notes popover and the model menu no longer run off the top: their heading and first row stay in view and the list scrolls. The kit `Menu` and `Popover` turn on zag's `fitViewport` by default, the kit `Positioner` is a flex column, and the content shrinks inside it, so each menu's own `max-h` stays the upper bound. On a short screen the hovered session's preview fits and its newest entry stays in view. At normal sizes nothing moves.

- [#868](https://github.com/conciv-dev/conciv/pull/868) [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af) Thanks [@omridevk](https://github.com/omridevk)! - Names ending in "Of" are gone from conciv code: every function, type and member is named with a verb first that says what it does, and the `conciv/no-of-suffix` lint rule keeps it that way. Renamed public exports: `@conciv/types/chat-event-types` `approvalAskOf` is now `readApprovalAsk` and `approvalSettledOf` is now `readApprovalSettled`; `@conciv/extension` `ConfigOf` is now `InferConfig` and `SettingsOf` is now `InferSettings`; `@conciv/db` `modelOf` is now `readModel`; `@conciv/ui-kit-chat` `parentToolCallIdOf` is now `readParentToolCallId`, and `rowMarkOf` (`@conciv/ui-kit-chat/tools`) is now `resolveRowMark`; `@conciv/ui-kit-chat-tools` `patchTextOf` is now `readPatchText`. Renamed public members: `@conciv/ai/client` `ChatSession.harnessOf` is now `readHarness`, and the `@conciv/ai/server` `drizzleChatStores` option `harnessOf` is now `readHarness`; `@conciv/mascot-react` `MascotContextValue.claimOf` is now `readClaim`; `@conciv/ui-kit-system` `VirtualListProps` `sizeOf` and `keyOf` are now `readSize` and `readKey`.

- [`8690874`](https://github.com/conciv-dev/conciv/commit/869087424d55eb15e5b623314569e7ecefbf6b5a) Thanks [@omridevk](https://github.com/omridevk)! - The last pieces of the old extension system are gone. The plugin host no longer keeps a list of mounted extension names (it was always empty), so a plugin can register any rpc id. The tool list no longer carries an `extension` field nothing set, and a crashed plugin is logged as a plugin. The ui-kit-system token contract for third-party UI is now the plugin author contract (`docs/plugin-tokens.md`), and the READMEs describe plugins instead of extensions.

- [`0bc80ef`](https://github.com/conciv-dev/conciv/commit/0bc80ef1b0ded255ab9e66a84baf6b5724f2d59f) Thanks [@omridevk](https://github.com/omridevk)! - Leftovers of the old extension system are gone: the Combobox `ModelSelector`, the permission expiry chip, the terminal rail and `inject`, the dialog `layer` prop and `DialogApi`, `StagedGrab`, the `./tokens` subpath and the window React bridge global.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - One reduced-motion signal: ui-kit-system's prefersReducedMotion is reactive (createMediaQuery in one root) and every motion check in ui-kit-chat, the page plugin and the app reads it instead of its own matchMedia.

- [#1095](https://github.com/conciv-dev/conciv/pull/1095) [`0040247`](https://github.com/conciv-dev/conciv/commit/00402478d56e462a750212086ddf5202f7e51316) Thanks [@omridevk](https://github.com/omridevk)! - The chat panel's width separator reports the real floor and ceiling, and a drag or key never stores a width wider than the screen can draw.

- [#1120](https://github.com/conciv-dev/conciv/pull/1120) [`571d456`](https://github.com/conciv-dev/conciv/commit/571d456cd232387f11dd2e119d1971f409a825c6) Thanks [@omridevk](https://github.com/omridevk)! - A tooltip in the picture-in-picture chat window closes when its button is pressed and stays closed while the press is held, as it does in the page.

- [#1033](https://github.com/conciv-dev/conciv/pull/1033) [`3904487`](https://github.com/conciv-dev/conciv/commit/390448709c8d3ed47aa2a82772c76e7ede6e70c5) Thanks [@omridevk](https://github.com/omridevk)! - The composer's slash list shows plugin commands that carry a `slash` name, in plugin order and honouring `slash.after`, chained ones included. The first command in plugin order owns a name, over a later plugin and over a harness command of that name, and the list and typed text run that same command, which gets the typed text only when it declares `arguments`; picking one runs it, and a command that throws is logged under its plugin's id.

  The anchored list behind the composer's slash and mention lists opens above its anchor, flipping below only when there is no room, and scrolls inside the space left on screen so every entry and the highlighted one stay in view.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - Under reduced motion a tooltip opens with no hover delay, and the page plugin's mask leaves at once when the agent's task ends instead of after its 800ms fade.

- [`83c6c31`](https://github.com/conciv-dev/conciv/commit/83c6c31813526758e86b21984b7d224738920fe7) Thanks [@omridevk](https://github.com/omridevk)! - The happy-dom test layer is gone: plugin-testkit no longer exports `./browser` or `./dom-environment`, and the app and ui-kit-system have no happy-dom test project.

- [#1085](https://github.com/conciv-dev/conciv/pull/1085) [`48a2c25`](https://github.com/conciv-dev/conciv/commit/48a2c25d52a8e400f60411ae059c92187337954a) Thanks [@omridevk](https://github.com/omridevk)! - Pins @solid-primitives/timer to 1.4.4 so a fresh install never pulls a version that needs Solid 2 (1.4.5 requires Solid 2).

- [#1112](https://github.com/conciv-dev/conciv/pull/1112) [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c) Thanks [@omridevk](https://github.com/omridevk)! - Typing `@` in the composer lists the engine's skills, then its agents that are neither primary nor hidden, then the session's tools from `meta.tools`, in one list named `Context` for screen readers. The engine answers skills and agents through the new `skill.list` and `agent.list` calls. Each row draws a lucide icon named for its kind (`Skill`, `Agent`) through the new optional `icon` field on a trigger item. The list keeps inside its pane: `AnchoredListbox.Root` takes an optional `boundary` element for its placement, and `RichTextField` passes its `menuBoundary` through, so a list opened near a pane's edge no longer covers the pane beside it.

- [#885](https://github.com/conciv-dev/conciv/pull/885) [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f) Thanks [@omridevk](https://github.com/omridevk)! - A tooltip now opens when keyboard focus moves onto its trigger inside a shadow root, as in the widget, and closes again on Escape or when focus moves on. The trigger's focus handlers were bound through Solid's document-level event delegation, and a focus move between two elements of one shadow root never reaches the document. This also covers a trigger that wraps a focusable child (`asChild` on a span), such as a plugin's `Ui.Tooltip`.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - A virtual list row keeps its node when the rows reorder and redraws when a new key takes its place, so an option picked while the list refetches still opens.

## 0.0.22

### Patch Changes

- [#752](https://github.com/conciv-dev/conciv/pull/752) [`8316848`](https://github.com/conciv-dev/conciv/commit/831684812362cd61d0c32ad5a1dd7523740e3a4e) Thanks [@omridevk](https://github.com/omridevk)! - The chat column reads every type size, line height, letter spacing, mark size and transition duration from tokens instead of hand-picked values: a chat type scale (`text-chat-micro` through `text-chat-body`), `--chat-mark` sizes derived from the trace gutter, and duration tokens (`--chat-duration-fast`, `-normal`, `-slow`) behind the preset's transition shortcuts. A reply that is still running no longer leaves an empty strip for its action bar above "Responding…"; the bar's row appears once when the run ends.

- [#759](https://github.com/conciv-dev/conciv/pull/759) [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127) Thanks [@omridevk](https://github.com/omridevk)! - A copy button learns its first hover, focus or press from the button's own events, so its icon swap still mounts on first engagement without a hand-kept flag.

- [#718](https://github.com/conciv-dev/conciv/pull/718) [`f0daa1a`](https://github.com/conciv-dev/conciv/commit/f0daa1a089aa580314962870470eda2a01c396e4) Thanks [@omridevk](https://github.com/omridevk)! - Dialogs portal into the widget's shadow root, so a dialog opened from a chat row (such as the screen recording player) covers the panel instead of being clipped to the row.

- [#757](https://github.com/conciv-dev/conciv/pull/757) [`123466d`](https://github.com/conciv-dev/conciv/commit/123466d3313ba51a75b8828950c2c96045238abf) Thanks [@omridevk](https://github.com/omridevk)! - Clicking the panel header title, or pressing Enter or Space on it, opens the session menu: the session switcher, context usage and the refresh, pop-out and disconnect rows. Escape or an outside click closes it and returns focus to the title. A pencil next to the title renames the session in place (Enter or blur saves, Escape cancels). The separate options button and the rename control inside the session list are gone. `@conciv/ui-kit-system` gains an `Editable` wrapper over Ark UI Editable.

  Tooltips no longer replay their pop-in animation when the pointer leaves the trigger, so a closing tooltip fades away instead of flickering.

- [#797](https://github.com/conciv-dev/conciv/pull/797) [`da45a1a`](https://github.com/conciv-dev/conciv/commit/da45a1a1f2e660be14090c8c8234cfc3a0479a3e) Thanks [@omridevk](https://github.com/omridevk)! - Inputs size from padding and one line height instead of a fixed minimum, so text, number, password, combobox, hex and select controls line up at the same height.

- [#790](https://github.com/conciv-dev/conciv/pull/790) [`b96e75c`](https://github.com/conciv-dev/conciv/commit/b96e75cb63d8fab22327016f70976629ef549763) Thanks [@omridevk](https://github.com/omridevk)! - Session picker search rows are as tall as their excerpt, so a short excerpt leaves no empty gap under it.

- [#799](https://github.com/conciv-dev/conciv/pull/799) [`6d53b93`](https://github.com/conciv-dev/conciv/commit/6d53b9329faa79d6a9f7f9fec93d0241f07e9c50) Thanks [@omridevk](https://github.com/omridevk)! - Session picker rows stay mounted when the session list refetches the same sessions, so a hovered title keeps its tooltip and a row's "Copied" feedback survives a search refresh. Row titles share one tooltip for the whole list instead of one tooltip per row.

- [#744](https://github.com/conciv-dev/conciv/pull/744) [`57aa7f3`](https://github.com/conciv-dev/conciv/commit/57aa7f37cbb18fe3be0a2b6dc341fd612bdbd62c) Thanks [@omridevk](https://github.com/omridevk)! - Pin lucide-solid to 1.66.x, because lucide-solid 1.70.0 ships icons that Next.js cannot resolve.

- [#782](https://github.com/conciv-dev/conciv/pull/782) [`059da2b`](https://github.com/conciv-dev/conciv/commit/059da2b4f46cccc818223903bbab21f3bd9c99b3) Thanks [@omridevk](https://github.com/omridevk)! - Search matches in the session picker and preview use the shared `chat-accent-20` tint with `chat-text` ink, so matched words read at WCAG AA on every row; the one-off `--chat-highlight` token is gone.

- [#746](https://github.com/conciv-dev/conciv/pull/746) [`2721b7c`](https://github.com/conciv-dev/conciv/commit/2721b7cb943e4bfdedc5ae12024d2ed0f6c60ca2) Thanks [@omridevk](https://github.com/omridevk)! - The session list is paged with a cursor and searchable on the server.

  - `sessions.list` takes `{cursor, limit}` and returns `{sessions, next}`. Each harness reads only the transcripts on the requested page instead of its newest 50. `sessions.get` returns one session.
  - `sessions.search` searches session titles and message text across every harness that has transcript history. The index is an in-memory Orama index held in a worker thread, built in the background after the first list. Nothing is written to disk. `sessions.changes` streams the index version: the current one on subscribe, then each new one; the picker keys its list and search queries on it, so they refetch when indexing lands.
  - Claude sessions are listed through the Claude Agent SDK and follow `CLAUDE_CONFIG_DIR`. Empty and continued sessions are hidden, as in `/resume`. Codex, OpenCode and Pi answer `meta` for a single session. Transcripts are read as streams.
  - Sessions show their transcript size instead of a message count.
  - The session picker is a virtual list that loads more as you scroll and searches as you type. The search input takes pointer clicks and keeps focus while results arrive, and Today and Yesterday split at local midnight.
  - A session whose native transcript is gone no longer appears in the list.

- [#776](https://github.com/conciv-dev/conciv/pull/776) [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c) Thanks [@omridevk](https://github.com/omridevk)! - The session picker previews the highlighted session beside the list: a read-only thread of its transcript, newest messages first with earlier pages loading on scroll, the search words marked, `Alt+ArrowRight` to read it and `Alt+ArrowLeft` back to the search, Escape closing the preview before the picker. Core serves it through the read-only `sessions.preview` procedure. Search marks now come from Ark `Highlight` and zag `highlightWord`, and keyboard hints share one ui-kit-system `Kbd`. `Thread.Messages` takes `readOnly`, which leaves the assistant action bar with Copy only; the preview sets it. With All projects on, another project's hit previews too: `sessions.preview` takes that hit's `cwd`, and the preview header copies its resume command through the same `createResumeCopy` as the row, so both show Copied together. `ClipboardCopyButton` can reflect a shared `ClipboardCopy` instead of its own. Previewing a session from a folder the search index does not cover yet adds that folder to the index in the background. The preview opens after 600 ms, closes when its session leaves the results, and its header copy button keeps its own Copied state with a 44px hit area. Typing in the search closes the preview. `TooltipIconButton` takes `keepOpenOnClick`, and `ClipboardCopyButton` uses it so its Copied tooltip stays visible after the click.

- [#778](https://github.com/conciv-dev/conciv/pull/778) [`8a67d39`](https://github.com/conciv-dev/conciv/commit/8a67d39d925d61aaf881a878bdd3c4dfea0193c4) Thanks [@omridevk](https://github.com/omridevk)! - New generic form controls on Ark UI: a field wrapper (`FieldShell`, on Ark Field and Fieldset, with label, description, error, row or stack layout, disabled, read-only and required), `NumberInput`, `TagsInput`, `ColorPicker`, `PasswordInput`, `Checkbox` and `CheckboxGroup`, `RadioCards`, `ComboboxSelect`, `HotkeyRecorder` and `ConfirmDialog`. `TextField` gains invalid styling, start and end addons and an end action slot; `Select` gains invalid and read-only styling. Every control takes plain props and reads disabled, read-only and invalid from an enclosing Ark field.

- [#780](https://github.com/conciv-dev/conciv/pull/780) [`b2dfd2b`](https://github.com/conciv-dev/conciv/commit/b2dfd2b279d7ad6bab81c3c99d3c24874de5c257) Thanks [@omridevk](https://github.com/omridevk)! - The panel has a settings page: a gear in the session header opens it, a Back to chat button leaves it, and it reopens on the tab you used last. Each tab (General, Views, Shortcuts, Advanced) is its own route, so Back, reload and links land on the same tab. A narrow panel shows the tabs on top; a wider panel shows them as a left rail, and they glide between the two as the panel resizes. General sets color mode, skin, launcher, open on page load and close on outside click; Views shows, hides, pins and reorders (drag or Alt + arrow keys) the views in the tab bar; Shortcuts records new keys for each command and asks before taking keys another command uses; Advanced resets one part or everything. Settings are kept per project; values the project sets in `conciv({...})` show locked with the reason. The kit exports `FieldPrimitive`, `CheckboxPrimitive` and `RadioGroupPrimitive` for building custom controls on Ark.

- [#759](https://github.com/conciv-dev/conciv/pull/759) [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127) Thanks [@omridevk](https://github.com/omridevk)! - Streamed tool runs do less work per chunk: a chunk re-runs only the trace row whose part changed (rows keyed by tool-call id, shared group tree, result pairing that only changes when a result arrives), turns are grouped once per chat, trace clamps measure from their resize observer instead of forcing a layout, tooltips mount their content only while open, and every truncated label in the thread shares one tooltip.

- [#759](https://github.com/conciv-dev/conciv/pull/759) [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127) Thanks [@omridevk](https://github.com/omridevk)! - Tool rows and their result bodies build a fraction of the reactive work they used to. A copy button inside the thread shares the thread's one tooltip and builds its icon swap on first hover or focus, and the row, card and output layers derive each value once.

## 0.0.21

### Patch Changes

- [#626](https://github.com/conciv-dev/conciv/pull/626) [`ad66158`](https://github.com/conciv-dev/conciv/commit/ad66158ab8919dd5a482f30cca45367df5a9566b) Thanks [@omridevk](https://github.com/omridevk)! - Delete the tests that asserted CSS or animation implementation details.

- [#646](https://github.com/conciv-dev/conciv/pull/646) [`71a7483`](https://github.com/conciv-dev/conciv/commit/71a74838dd923c10f8559054495a770f9f8cc0c8) Thanks [@omridevk](https://github.com/omridevk)! - Remove test-only and unused exports from the package surfaces.

- [#650](https://github.com/conciv-dev/conciv/pull/650) [`0208423`](https://github.com/conciv-dev/conciv/commit/02084232ad633479dcbb7d6949700a31df1173ee) Thanks [@omridevk](https://github.com/omridevk)! - `Slider` and `SegmentGroup` join the kit, and status dots gain a `warn` tone.

- [#651](https://github.com/conciv-dev/conciv/pull/651) [`19bd8e7`](https://github.com/conciv-dev/conciv/commit/19bd8e7423d375af888579a5bffff335a3e4c7a3) Thanks [@omridevk](https://github.com/omridevk)! - Warm tooltips: `Tooltip.Group` turns a toolbar's tooltips into one label that pops in on the first trigger, then glides and resizes to the next while the text swaps, with an optional lean and fuse. Ungrouped tooltips get the same pop. `TooltipIconButton` accepts a `shortcut` rendered as a keycap. The chat action bar, composer, terminal actions and whiteboard thread header share one warm tooltip.

  Switch: the thumb travels on a spring, squishes with its velocity, swells on hover and can be dragged; reduced motion jumps.

- [#675](https://github.com/conciv-dev/conciv/pull/675) [`f31c74a`](https://github.com/conciv-dev/conciv/commit/f31c74ad91e9ed4ee2def6b062a6f616dbef6ec1) Thanks [@omridevk](https://github.com/omridevk)! - Tool result images open in a viewer: click the thumbnail for a fit-to-window dialog, click the image for actual size. Image attachments in the composer and on sent messages open the same viewer.

## 0.0.20

### Patch Changes

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - One clipboard primitive behind every copy button. `createClipboardCopy` owns the copied/failed state, the reset window and the announcement text; `ClipboardCopyButton` is the opinionated presentation on top of it (tooltip icon button, copy-to-check swap, live region). Copy actions in the trace output block, the message action bar, the try-it connect pane, the terminal actions and the composer now share it, so a refused clipboard write is reported as a failure everywhere instead of being announced as a success. Trace output block actions moved out of the hover overlay into the block's own chrome row, so they are visible and reachable without a pointer and no longer sit on top of the output.

- [#553](https://github.com/conciv-dev/conciv/pull/553) [`9549d4a`](https://github.com/conciv-dev/conciv/commit/9549d4a6b484da8e40135eb8abd676ade23ba1b2) Thanks [@omridevk](https://github.com/omridevk)! - Collapsible open/close (tool cards, chain-of-thought groups) now animates `grid-template-rows` via CSS keyframes instead of the box-model `height`. `@zag-js/collapsible` determines whether an exit animation exists by reading the content element's computed `animationName`, and waits for `animationend` before letting the state settle; a CSS `transition` on `height` never fires that event, so the earlier attempt to swap in a `transition`-based approach snapped instantly instead of animating. The content element is a CSS grid with a single `1fr`/`0fr` row track; its child wrapper carries `overflow: hidden` and `min-height: 0` so the collapsed track visually and structurally clips to zero. `prefers-reduced-motion` is honored on both variants. Measured in the live-widget rig: toggle-window p99 dropped to 9.3ms versus 16-17.5ms for the prior height-based animation; the worst-case catastrophic frames were independent of which toggle animation was in flight.

  `usePauseFollowOnToggle` previously waited on `animationend` for every toggle, including under `prefers-reduced-motion`, where `motion-reduce:animate-none` means no animation ever starts and no `animationend` ever fires. Thread auto-follow stayed paused for the full 1000ms ceiling on every toggle for reduced-motion readers. The hook now checks the toggled element's computed `animationName` synchronously after the toggle: when it is `none` (no animation running), follow releases immediately instead of waiting on an event that will never arrive.

- [#570](https://github.com/conciv-dev/conciv/pull/570) [`e1a0c8b`](https://github.com/conciv-dev/conciv/commit/e1a0c8b982297279cc8ac4cab0c2d8d26a139dd1) Thanks [@omridevk](https://github.com/omridevk)! - The widget now adapts to the host page's color scheme instead of always rendering dark. It resolves
  the scheme at mount, before first paint, from a computed `color-scheme` on the host root, then a
  `.light`/`.dark` class or `data-theme` attribute, then `prefers-color-scheme`, and re-resolves live
  when the host page toggles its theme. Every color token is declared once as a `light-dark()` pair,
  so a scheme is a single `color-scheme` flip: scrollbars, native controls, Shiki code blocks, the
  diffs component, popped-out windows, and the terminal pane all follow. UnoCSS `dark:`/`light:`
  variants key off the widget's own scheme classes. Extension `chat-accent` / `chat-hue` overrides keep
  working in both schemes.

- [#593](https://github.com/conciv-dev/conciv/pull/593) [`6699828`](https://github.com/conciv-dev/conciv/commit/669982843b265d397771ca9bfd607aa5976a8ff3) Thanks [@omridevk](https://github.com/omridevk)! - Skin axis: named looks over a 37-anchor token contract, selected with `--conciv-skin`.

  A host page picks the widget's look by declaring one CSS custom property on `html` or `body`:

  ```css
  html {
    --conciv-skin: terminal;
  }
  ```

  Two skins ship in-repo: `conciv` (the default) and `terminal`. Each is a typed object in
  `@conciv/ui-kit-system` that sets only the anchors — surfaces, ink, overlays, accent, status, type,
  radii, shadows, easing and a density unit — as `{light, dark}` pairs or single values, so a skin is
  complete for both colour schemes by construction and omitting anything is a compile error. Every
  other `--chat-*` custom property stays internal and is derived once from the anchors, so hand-tuned
  semantics stay consistent across skins.

  The resolved skin is stamped on every render root the widget owns, including the shadow host (so
  Ark portals follow), the body-level effects overlay and popped-out windows, which now carry both the
  scheme and the skin. An unknown value falls back to `conciv` with one console warning. The skin's
  `--chat-space` scales the spacing base of the thread and composer only; frame geometry does not
  follow it.

  Two contract documents are generated from the same typed source and committed, with a CI drift
  check: `docs/skin-anchors.md` (what a skin may write) and `docs/extension-tokens.md` (what an
  extension may read). Every skin's colour pairs are checked for WCAG contrast in CI.

  BREAKING: the per-extension theme map is removed. `defineExtension({theme})`, the `ThemeTokens` type,
  the runtime theme applier and its injected `style[data-conciv-theme]` element, the catalog's theme
  validation and `overridable` token flag, and the `theme` scaffold kind are all gone. Extensions style
  exclusively through the public `--chat-*` tokens and utilities; derive a bespoke colour locally with
  `color-mix` over a public token instead.

- [#569](https://github.com/conciv-dev/conciv/pull/569) [`478c83b`](https://github.com/conciv-dev/conciv/commit/478c83bdee4d5d7c5e7a27c3586d030907ccf80c) Thanks [@omridevk](https://github.com/omridevk)! - Merge the `--pw-*` design-token namespace into `--chat-*`, leaving one custom-property family. CSS
  custom properties, the ui-kit-system token module and its generated sheet, UnoCSS color/radius/font/
  easing keys, shadow shortcuts, keyframe names and the xterm computed-style reads all move to the
  `chat` prefix. The 25 colliding chrome/thread roles are unified or expressed as derived variants
  rather than sibling literals.

  Breaking for extension authors: theme override keys are renamed, `theme: {'pw-accent': …}` becomes
  `theme: {'chat-accent': …}`.

  Also removes the unused `chat-hue` theme key (no code ever read `var(--chat-hue)`): breaking for any
  extension setting `theme: {'chat-hue': …}` or `'pw-hue': …`, which is now a no-op.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Clipped text now reveals its full content in a tooltip. A new `TruncatedText` primitive measures its own
  box when the tooltip is asked to open, so only text that is actually cut off grows a reveal; text that
  fits stays quiet. Adopted across the trace rows, tool card headlines, value chips, page-session steps,
  the panel title, the status bar view labels, and the session selector, whose bar variant also no longer
  lets a long session title escape the popover.

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Render tool-result JSON through a virtualized tree so opening a large branch paints in one frame instead of mounting every row up front.

## 0.0.19

### Patch Changes

- [#461](https://github.com/conciv-dev/conciv/pull/461) [`6ce79cf`](https://github.com/conciv-dev/conciv/commit/6ce79cf66cb0629ba965af4d4d06b242c673b017) Thanks [@omridevk](https://github.com/omridevk)! - New `Loader` compound (`Loader.Root/Indicator/Text/Label/Description`) built on Ark's indeterminate Progress: a conic-gradient orb whose arcs animate registered `@property` angles rather than rotating a rasterized texture, drawn entirely in `currentColor` so it inherits any surface. Sizes ride a `--pw-loader-size` variable through `data-size`, and `Loader.Indicator` renders whatever children it is given, so a different visual replaces one part instead of the component. Styled entirely through the shared `@conciv/uno-preset` (keyframes, a `data-size` rule and shortcuts), like every other component in the package — no separate stylesheet to `@import`.

## 0.0.18

## 0.0.17

## 0.0.16

## 0.0.15

## 0.0.14

## 0.0.13

## 0.0.12

## 0.0.11

## 0.0.10

## 0.0.9

## 0.0.8

## 0.0.7

## 0.0.6

## 0.0.5

### Patch Changes

- [`8cb9336`](https://github.com/conciv-dev/conciv/commit/8cb9336039f829d66166a2bb0635d97b84454139) Thanks [@omridevk](https://github.com/omridevk)! - new version with fixed deps

## 0.0.4

## 0.0.3

## 0.0.2

## 0.0.1
