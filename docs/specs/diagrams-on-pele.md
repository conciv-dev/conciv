# Diagrams on pele, drawn while they stream

## Goal

Every mermaid fence conciv shows is drawn by [pele](https://pele.run) (`pele@1.8.0`, MIT, no runtime dependencies), and a diagram in a streaming chat reply draws while it streams. Mermaid leaves the chat and the site.

Where diagrams appear:

1. The chat: `packages/ui-kit-chat/src/styled/markdown-renderer.tsx` (`MermaidDiagram`, `fenceFallback`). This covers the widget, every host, and the site's demos, which run the inline widget.
2. The site's docs pages: `apps/site/src/components/mermaid.tsx` and `mermaid-content.tsx`, reached from MDX through `remarkMdxMermaid` in `apps/site/source.config.ts` and `Mermaid` in `apps/site/src/components/mdx.tsx`.

Out of scope: the whiteboard plugin keeps `@excalidraw/mermaid-to-excalidraw` (it already depends on pele underneath). Do not touch it.

## Library facts (read, verified)

- `render(source, options?)` is synchronous and returns `{svg, width, height, type, mermaidType, links}`. It throws `PeleError` (`code`: `unsupported-diagram` | `syntax` | `semantic` | `limit`; `message`, `line`, `column`, `snippet`).
- `pele/lazy`: `renderAsync(source)`, `load(type)`, `mountAsync`. Each diagram type loads on first use. The full `pele` entry is about 700 KB raw / 260 KB gzip, so the chat uses `pele/lazy` and never the full entry.
- `parse(source)` once and `render(model, {maxWidth})` at several widths.
- `idPrefix` must be unique per diagram on a page (letters, digits, `-`, `_`).
- Theme is CSS only: `--pele-bg`, `--pele-fg`, `--pele-muted`, `--pele-line`, `--pele-surface`, `--pele-surface-alt`, `--pele-border`, `--pele-accent`, `--pele-font`, `--pele-font-mono`, `--pele-radius`, `--pele-error`, charts `--pele-series-1..8`, on `.pele` or a parent. Colours follow theme changes without a re-render.
- Security: pele escapes text, filters links and styles, ignores `click` callbacks, blocks `javascript:`/`data:`/`vbscript:`. The app must show error text with `textContent`, never let diagram authors set `options`/`options.config`, and must not pass an `icons` or `math` hook. Model replies are untrusted: keep pele's default link and image filtering, add `linkRel: 'noopener nofollow'`.
- Docs: https://pele.run/api, https://pele.run/security, https://pele.run/theming. Fumadocs' own guide: https://www.fumadocs.dev/docs/markdown/mermaid (the Pele section).

## 1. The chat (ui-kit-chat)

- `mermaid` leaves `packages/ui-kit-chat/package.json`; `pele` joins it through the catalog (`pnpm-workspace.yaml` catalog entry `pele: ^1.8.0`). `mermaid` stays in the catalog only while the site or another package still lists it; remove the catalog entry when nothing does.
- `MermaidDiagram` is rewritten on `pele/lazy`: load the fence's diagram type, then render. No mermaid initialize step, no `DIAGRAM_TOKENS`, no `resolvedColor` probe, no `diagramStyle`, no `diagrams` bounded cache (pele renders in milliseconds; the cache existed for mermaid's cost). Delete all of it.
- Streaming: the fence view gets a reactive `props.code` that grows while the reply streams (`@conciv/solid-streamdown` keys the view by fence path). `fenceFallback` returns the pele view while streaming too (today it returns `undefined` while streaming).
  - Every code change re-renders. A render that throws while streaming keeps the last drawn SVG on screen, with no error shown: incomplete source is expected mid-stream.
  - Before the first successful render, the source shows as plain `<pre><code>` with `aria-busy="true"`.
  - When the reply has finished and the final source still throws, the fence shows its source as a plain code block (as today: the diagram journey asserts "a diagram that fails to draw as its source in plain text").
  - The view never flickers between source and diagram once a diagram has drawn.
- Width: the diagram is laid out for the chat column. Use pele's `maxWidth` from the container width, or `mount()` from `pele/lazy` (`mountAsync`) if it gives this with less code: `mount` reads fonts from CSS, follows container resizes, and `update()` redraws. If you use `mount`, pass `onError` so mid-stream errors do not paint pele's error overlay, and call `destroy()` in `onCleanup`.
- Theme: the existing `.prose-chat .chat-diagram` rule in `packages/ui-kit-chat/src/theme/tokens.css` maps every `--pele-*` variable to an existing `--chat-*` token (look at the token names `DIAGRAM_TOKENS` uses today, and take them from there). No new tokens, no new CSS file. Light and dark work with no re-render.
- `packages/unplugin/src/core/vite.ts`: the `@conciv/ui-kit-chat > mermaid > ...` pre-bundle entries go. Add `pele` entries only if the dev server needs them (it has no dependencies, so most likely it needs none, or only the lazy entry); prove it by running the dev host.
- `packages/frontend-defaults/test/utils/warm-lazy-chunks.tsx`: keep it warming the diagram path, now pele.
- Solid rules: no raw `createSignal`/`createEffect` in new code (`createMemo`, `createResource`, `@solid-primitives/*`). No module-level state. No comments.

## 2. The site docs (apps/site)

Follow the Pele section of the Fumadocs guide, adapted to this site's code style:

- `apps/site/src/components/mermaid.tsx` + `mermaid-content.tsx` become one `Mermaid` component that calls pele's synchronous `render` (so it renders on the server too, no client-only lazy wrapper, no react-query, no `useSyncExternalStore` theme watcher), with the guide's wide + narrow (`maxWidth: 320`) pair switched by a container query, and the guide's fallback (source in the site's own `CodeBlock` when `render` throws). Use `parse` once and render the model twice. The chart string's `\n` handling that `mermaid-content.tsx` does today (`chart.replaceAll('\\n', '\n')`) stays if `remarkMdxMermaid` still passes escaped newlines; check.
- Theme: the guide's `.pele { --pele-*: var(--color-fd-*) }` mapping goes in the site's existing global stylesheet.
- The hand-drawn look (Excalifont, `look: 'handDrawn'`) goes away; pele has its own style. That is accepted.
- React rule for the site: no `useEffect`/`useLayoutEffect`.
- `mermaid` leaves `apps/site/package.json`.

## Tests

- The existing diagram journey, `packages/frontend-defaults/test/e2e/pane.e2e.test.tsx` "a reply with a diagram", must pass unchanged in meaning.
- Add to that same journey (no new test file, no new `describe` unless the flow is different): while the reply is still streaming, the user sees the diagram drawn (an `img`/graphics role or the drawn node text, whatever pele's SVG exposes accessibly; query by role or text, never by class), and it stays drawn when the stream ends.
- Run only the test files you touch. Headless browsers only.

## Done

- No `mermaid` import left in `packages/ui-kit-chat` or `apps/site`; `git grep -n "'mermaid'" packages/ui-kit-chat apps/site` is empty.
- A changeset naming `@conciv/ui-kit-chat` and `@conciv/app` (patch).
- `pnpm exec fallow audit --format json --quiet --explain --gate-marker agent` passes before each commit.
- Screenshots (headless Playwright) saved under the agent's scratch folder, and their paths reported: a chat reply with a diagram mid-stream, the same reply finished, light and dark; a site docs page with a diagram (`apps/site/content/docs/usage/whiteboard.mdx` has one), light and dark, wide and phone width.
