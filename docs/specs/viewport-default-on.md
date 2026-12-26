# Viewport emulation, on by default

## The question

The viewport plugin is opt-in: a project adds `@conciv/plugin-viewport` to its config. The feature is only
worth having if people find it, and nobody configures a plugin they have not heard of. So: should the defaults
ship it, and what does that cost when nobody uses it?

## What it costs when it is off

Measured on `main` at `abc466f7e1`:

| what ships                                  | raw    | gzip      |
| ------------------------------------------- | ------ | --------- |
| `plugin-experimental.cjs`, the browser part | 112 KB | **30 KB** |
| `runtime-entry.js`, the page runtime        | 147 KB | **31 KB** |

About 61 KB gzip, unconditional. The runtime is a classic script injected into the host page through the
bundler's virtual module, so it is fetched and evaluated whether or not anyone emulates anything.

Nothing else happens while it is off. `install()` patches no accessor, rewrites no stylesheet and records
nothing in the ledger until a size is set. The "a bug in it could hit someone who never used it" worry does
not apply to the patching, only to the 61 KB and the idle script.

What does show for everyone is the panel: the plugin registers its tab with `pinned: true`, so a **Viewport
tab appears in every widget**, used or not. That is a product cost, not a technical one — a slot in the strip
spent on a feature most sessions will not touch.

## The panel, off until used

`PanelTab` has `pinned`, `hidden` and `transient`, and only one of them does what is wanted here.

`drawn()` (`frontend-app-api/src/plugin/panels.tsx:150`) filters `hidden` tabs out of the rendered strip while
they stay listed and selectable — that is a tab that exists but is not shown, not a tab that is absent.
`transient` only stops a tab staying active on phone (`panels.tsx:127`), and `layout.open()` stores nothing for
a transient tab.

Dropping `pinned` does not help either, and this is the part worth being exact about. The strip is
`pinned` tabs plus `stored()` ones (`panels.tsx:112-120`), and in the defaults `stored()` is
`createPluginTabs.all()` (`frontend-defaults/src/shell/plugin-surfaces.tsx:39-44`):

```ts
all: () => {
  const key = routed()
  return key ? [key] : []
}
```

Only the view the route is on. There is no persisted list of opened plugin tabs, so an unpinned tab is listed
only while the user is inside it and vanishes the moment they leave. That is worse than always-on, not better.

**The decision: the plugin lists its tab conditionally.** `Panel.list` is called inside a `createMemo`
(`panels.tsx:58-66`) and already receives this plugin's open tab ids:

```ts
list(input: {session: MountedSession; screen: SessionScreen; open: readonly string[]}): readonly PanelTab[]
```

So, in `plugin-experimental.tsx`, in place of the constant `list: () => [tab]`:

```ts
list: (input) => (emulating() || input.open.includes('viewport') ? [tab] : [])
```

No tab while idle. A tab the moment a size is set. Turning emulation off while standing in the tab keeps it —
`open` still holds it — and it goes once the user leaves. Reading a signal inside `list` costs nothing and
`setup` gains no work.

One consequence to accept: the kept size is a `scope: 'project'` store, and non-global stores resolve after the
engine connects. On a reload with emulation on, the tab appears a beat after the widget, not with it.

## Screenshots: nothing to build

This was going to be a feature. It is not.

Measured on the live app: with emulation at 390x844, `page_screenshot` already returns a 390x844 image, and
the page genuinely reflows rather than scaling. snapdom's `clip: 'viewport'` reads
`documentElement.clientWidth || innerWidth`, and the viewport plugin overwrites both
(`viewport/src/surfaces.ts:151-152, 170-178`).

The widget and the device chrome are already excluded. `screenshot.ts` excludes `CONCIV_UI_SELECTOR` unless the
page is `inspectable`, and the canvas, frame and toolbar all render inside `[data-conciv-root]`. Captured
without that exclusion the image is ruined — the widget's full-screen layer paints over everything and the
result is near-blank — so the exclusion is what makes the capture work at all, and it needs no change for
emulation.

So there is no viewport screenshot tool, no new page operation, no tool-hook plumbing. An agent sets a size and
takes a screenshot with the tools that already exist.

## Automation is not our problem to solve

A page driven by Playwright, Puppeteer or an MCP browser already has true device emulation through its own
driver: real metrics, user agent, touch points, device pixel ratio, and a true-pixel capture. That is strictly
better than CSS emulation and we should not reimplement it.

Two measured cautions against trying to be clever here. CDP is available only to the process driving the
browser; Playwright launches Chromium over `--remote-debugging-pipe`, so nothing listens on a port and the
engine — which is never the driver in production — cannot attach. And `navigator.webdriver` is not a reliable
signal: it was `true` under a direct `chromium.launch()` and `false` in a `playwright-cli` session, so
behaviour must not branch on it.

Where our emulation still wins in a driven browser: it reflows the page while leaving the widget at full size,
which a driver's resize cannot do, because the driver shrinks the whole viewport and our UI lives inside it.

## What is open

**Whether the defaults ship it at all.** The root `AGENTS.md` says "the defaults ship no plugin", and that rule
keeps the plugin API honest: if the defaults ship plugins, the API drifts into whatever the built-ins need.
Shipping viewport by default means deciding that rule has an exception, deliberately, and saying so in
`AGENTS.md` rather than quietly.

**Whether 61 KB gzip is worth it.** Every page pays it so that the feature is discoverable. The alternatives
that cost nothing: ship it enabled in the project templates, so new projects have it and the widget defaults
stay empty; or leave it opt-in and have the page skill mention it when the plugin is installed, so the agent
offers it.

If the answer is yes, the conditional `list` lands first, since always-on with a permanent tab is the version
nobody asked for.
