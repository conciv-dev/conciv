export const CONCIV_BIN = '.conciv/bin/conciv'

export const CONCIV_RANKING_SENTENCE = `This project runs conciv with its dev server. conciv works inside the app's live page: it reads the page's components, state, console and DOM, and acts in it. For anything about the running app, check it and drive it with conciv, through the \`conciv\` MCP tools or the \`${CONCIV_BIN}\` CLI: both do every job below, one call or one command each.`

export const CONCIV_COMMAND_GUIDE = [
  '### Get a page',
  '',
  `1. Call \`list_tabs\` (CLI: \`${CONCIV_BIN} tools tabs\`). A listed tab is the user's own page: use it, and pass its id as \`tab\` (CLI: \`--tab <id>\`) on every call.`,
  '2. With no tab listed, the answer has a sign-in link. Open it as the page URL in any browser tool you have that stays open (a Playwright MCP server, playwright-cli), then call `list_tabs` again and use the new tab. A tab in state `unauthorized` says in `authorize` how to sign it in.',
  "3. From then on, do everything in that page with conciv, the app's own login included: read the page, type, click, and check the result. Your browser tool only opens the page.",
  '',
  '### One call per job',
  '',
  `A capability \`<group>_<name>\` is \`external_<group>_<name>({...})\` in a script you run with \`execute_typescript\` and \`tab\` (\`discover_tools\` gives its signature; a script still running comes back as a job to read with \`wait_jobs\`), and \`${CONCIV_BIN} tools <group> <name>\` in the CLI (\`--help\` gives its flags; every command prints JSON). For example \`return await external_page_snapshot({})\`, or \`${CONCIV_BIN} tools page snapshot\`.`,
  '',
  '- What is on the page, with refs and selectors to act on: `page_snapshot`',
  '- Log in or fill a form: `page_fill_form` (several fields at once) or `page_fill`, then `page_click` or `page_press`, then `page_wait` for what should appear',
  '- Check the result: `page_text`, `page_value`, `page_exists`, `page_route` (the current URL), `page_screenshot`',
  "- An element's box and styles: `page_query`",
  '- Which component rendered an element, with its source file and line: `page_locate`',
  '- Props, state, hooks and context of a live component, stale or cached data included: `page_inspect` (by `selector` or `name`); every mounted instance: `page_find`',
  "- Console errors and warnings, each with the app's own call site: `page_console`",
  '- Unexpected re-renders or a memo that never updates: `page_track` with `action` `start`, reproduce, then `report`, then `stop`',
  '- Reload: `page_reload`; after editing a file, `page_hmr` waits for the hot update',
  '- Module graph and transformed source: `server_graph`, `server_transform`',
  '- Matching a page to Figma frames, when the design plugin is installed: `design_get`, then edit, then `design_check` after each round of edits until it says done',
  `- Dev server and app logs: \`${CONCIV_BIN} logs query 'level == "error"'\``,
  '',
  '`page_eval` runs code in the page. It is the last resort, for a job no capability above does: read styles with `page_query` and component state, stores and caches with `page_inspect`, never with eval.',
].join('\n')
