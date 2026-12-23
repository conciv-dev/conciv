---
name: conciv-see-the-widget
description: Use when you need to SEE conciv's own panel while working on it — any task touching the widget's UI (title bar, address bar, thread, composer, settings, launcher, ui-kit-system, ui-kit-chat, frontend-defaults). The conciv page tools hide the widget from the agent by default, so `page_screenshot` silently returns the host page without the panel. This skill gets you a real screenshot of the panel through `conciv auth link` plus Playwright. Not for screenshotting the user's own app, which `page_screenshot` already does.
---

# Seeing conciv's own widget

## Why you need this

`page_screenshot` cannot show you the conciv panel.

`packages/plugins/page/src/conciv-ui.ts` defines `CONCIV_UI_SELECTOR`, and the page tools pass it as an
exclusion into `screenshot.ts`, `snapshot.ts`, `capture.ts` and `highlight.tsx` whenever
`ctx.app.inspectable()` is false. It is false by default.

The failure is silent. You get a valid image of the host page with the widget missing, which looks
exactly like a page whose panel is closed. If you do not know about this you will conclude the panel
is closed, start reasoning about the UI from `getBoundingClientRect` numbers instead of looking at it,
and ship blind guesses to the user's screen. That has happened.

With `inspectable` on, `page_screenshot` does show the panel. It did not until #1617: the panel
animates itself in from zero opacity, a capture clones the page into a fresh tree where that entry
style applies again and nothing ever transitions, so the panel came out invisible and every capture
looked byte-identical to the last. If you are on a branch older than that merge, rebase before
concluding the tool is broken.

It can still time out at 5s under load (CONCIV-121). When it does, or when you need the panel at a
size or state the live one is not in, drive the browser yourself.

## The path that works

Drive a real browser yourself. It bypasses the exclusion entirely, because it is not going through the
page tools.

### 1. Get a login link

A fresh browser is not a trusted browser, and an untrusted widget renders only `Unauthorized`. The CLI
mints a one-time link:

```bash
cd apps/examples/tanstack-start
node ../../../packages/cli/dist/bin.js auth link http://localhost:3001/
# {"ok":true,"data":{"link":"http://localhost:3001/#conciv_otp=651627","expiresAt":...}}
```

The link expires in about five minutes, so mint a fresh one per run rather than reusing one.

`auth link` needs the page URL as a positional argument; without it you get
`url: missing; pass the page URL to log in`.

### 2. Open the panel and screenshot it

Write the script at the repo root (not in `/tmp`, or Node will not resolve `playwright`):

```js
import {chromium} from 'playwright'

const [, , url, out] = process.argv
const browser = await chromium.launch()
const page = await browser.newPage({viewport: {width: 1200, height: 900}})
await page.goto(url, {waitUntil: 'networkidle'})
await page.waitForTimeout(4500)

// the launcher lives in a shadow root; click the first button in it
await page.evaluate(() => {
  const hosts = [...document.querySelectorAll('*')].filter((e) => e.shadowRoot)
  for (const h of hosts) {
    const b = h.shadowRoot.querySelector('button')
    if (b) {
      b.click()
      return
    }
  }
})
await page.waitForTimeout(4000)
await page.screenshot({path: out})
await browser.close()
```

Run it with a freshly minted link:

```bash
LINK=$(cd apps/examples/tanstack-start && node ../../../packages/cli/dist/bin.js auth link http://localhost:3001/ \
  | python3 -c "import json,sys; print(json.load(sys.stdin)['data']['link'])")
node ./shoot.mjs "$LINK" /tmp/panel.png
```

Then read `/tmp/panel.png` with the Read tool. Delete the script when you are done; it does not belong
in the repo.

### 3. Reach inside the panel

Everything is in a shadow root, so `page.locator` on the document will not find it. Get the root first:

```js
const root = [...document.querySelectorAll('*')]
  .filter((e) => e.shadowRoot)
  .map((e) => e.shadowRoot)
  .find((r) => r.querySelector('[data-thread-viewport]'))
```

Useful anchors inside it: `[aria-label="Connection"]` (its `.closest('header')` is the title bar),
`[data-thread-viewport]`, `[role="tablist"]` (settings rail), `[aria-label="Settings"]`.

## Turning the exclusion off instead

`Settings → Advanced → Agent → "Let the agent inspect conciv"` sets `preferences.inspectable`.

Two things to know before relying on it:

- It is stored per project in `<project>/.conciv/settings/conciv.json`, and `.conciv/` is gitignored.
  A new worktree therefore starts with it off, every time. The "All projects" scope in the settings
  header writes the global file instead, which is the one that survives new worktrees.
- Even with it on, `page_screenshot` has timed out and returned stale frames. Playwright is the
  reliable path; treat `inspectable` as a convenience, not the fix.

## What you still cannot see

Native scrollbars. macOS uses overlay scrollbars, so headless Chromium and headless Firefox both report
`offsetWidth - clientWidth === 0` for a scrolling element, and no track is painted. The
`ui.useOverlayScrollbars` Firefox pref does not override it in this setup.

If the task is about a scrollbar's position or size, you cannot verify it from a screenshot here. Measure
it numerically, say plainly that you could not see it, and ask the user to look. Do not guess twice.

## Rules

- Never conclude "the panel is closed" from an empty screenshot. Confirm with `agent_snapshot`
  (`floating-panel` and its `open` field) or by measuring an element's rect through `page_eval`.
- `page_reload` invalidates the tab id and `list_tabs` stops listing the page (CONCIV-208). Reopen with
  `open <url>` from the shell, then `list_tabs` for the new id. A Playwright run sidesteps this.
- A conciv tooling failure gets a Linear issue in team CONCIV. Never work around one silently.
