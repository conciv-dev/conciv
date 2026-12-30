# Typing and setValue on the composer: what each leaves behind

Measured on 2026-12-29 against a live widget (design-playground host, port 3055, this branch), by
importing the product's own `createWidgetDom` into the running page over `/@fs` and calling it exactly
as `drive.ts` does, and by driving the agent route through the engine's `agent_act` tool.

## What the brief got wrong

- The widget panel's composer is not `ui-kit-chat`'s `Composer.Input` (a `TextArea` on the `input`
  machine). It is `RichTextField`, a tiptap editor, mounted by `ComposerInputAdapter`
  (`packages/frontend-defaults/src/pane/composer-input-adapter.tsx:119`,
  `packages/ui-kit-tap/src/rich-text-field.tsx`). Its agent registration is the `editor` machine with
  `actions: ['setValue', 'clear', 'submit']` (`packages/ui-kit-tap/src/machines/editor/editor.agent.ts:19`).
  The `editable` primitive the brief cites is not in this path.
- Neither route reaches a host page. `drive` builds its dom over the widget's own root node
  (`packages/frontend-defaults/src/drive/drive.ts:45`), which is the widget's shadow root, so `ui.type`
  is as widget-scoped as `act` is. The real bound is narrower: inside the widget, `ui.type` reaches any
  visible editable element, registered or not, while `act` reaches only components built on
  `useMachine`.

## The keystroke path, measured

`ui.type` with a target, against an `input` on the host page (the native-value branch):

- focus did not move: another host field stayed `document.activeElement` across the call;
- the value was written through the prototype setter, caret left at the end;
- exactly one event: a synthetic `input` with `inputType: 'insertText'`. No `keydown`, no `beforeinput`.

`ui.type` with a target, against the widget composer (the contenteditable branch):

- the text landed, and the editor machine's own value followed it (`agent_query` read
  `{ref: c29, component: 'editor', value: 'typed by drive'}`);
- the Send button lost its `disabled`, so `canSend` is true and send-on-Enter would fire;
- after a full page reload the composer still held `typed by drive`: the draft persisted;
- exactly one event reached a document-level capture listener: a trusted `input` with
  `inputType: 'insertText'`. ProseMirror consumes `beforeinput` before any later listener.
- **focus did move.** With a host-page `input` focused, the call left `document.activeElement` on the
  widget's shadow host and `shadowRoot.activeElement` on the composer. Splitting the two halves of
  `widget-dom.type` attributes it to `caretAtEnd`: placing a selection inside the contenteditable
  focuses it on its own, before `execCommand` runs.

## The agent route, measured

- The composer is registered and reachable: `{ref: 'c29', component: 'editor', actions: ['setValue',
  'clear', 'submit'], label: 'Message the conciv agent', confirm: 'Sends this message as you'}`. The
  Send button carries the same `confirm`.
- `act` with `setValue` or `clear` on it does not run. It raises a Permission card in the panel —
  "Sends this message as you", Allow once / Deny — and waits. When the caller went away the engine
  cancelled it and nothing changed: the widget logged `an agent act failed … cause: "clear on c29 was
  cancelled."`, and the composer kept its text.
- From the code, not measured: a caller with no attendant is answered `Needs a person` without any ask
  (`packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:199`, `needsPerson` at `:156`), and an
  unanswered ask fails after five minutes (`ASK_TIMEOUT`, `:25`).
- **Not measured: the state an approved `setValue` leaves.** Clicking Allow on a card raised by this
  session's own agent action was refused as undermining oversight, correctly. Reading the code, the
  write goes `VALUE.SET` → `writeEditor` → `editor.commands.setContent`, whose `emitUpdate` defaults to
  true in tiptap 3.32.1, so `onUpdate` fires, `props.onValueChange` runs `composer.setText`, and the
  same chat draft store and the same persistence effect are written as by typing. Expected to match on
  value, draft and `canSend`; unverified.

## What this says

- For the widget's own composer the two are not interchangeable today, whatever the end state is: the
  agent route is gated on a person and refuses an unattended caller outright, which is precisely the
  driver case. A keystroke path is needed for that case.
- But the reason given for the target parameter — that it stops taking the reader's keyboard away —
  does not hold for this composer. Typing into a contenteditable target still moves focus into the
  widget, because `caretAtEnd` moves the caret first. If that benefit is the point, `caretAtEnd` is
  where to fix it, and that is a separate change.
