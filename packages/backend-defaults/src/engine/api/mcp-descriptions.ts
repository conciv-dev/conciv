import {CodeModeCatalog, CodeModeInstructions} from '../../index.js'
import {DISCOVER_DESCRIPTION} from '../../ai.js'

const EXECUTE_DESCRIPTION =
  'Run TypeScript in a secure sandbox wired to this project. Every capability is an async external_* function; call discover_tools first for their typed signatures. Return a value to pass results back; console.log output is captured.'

const SANDBOX_RULES = `Rules of the sandbox:
- A capability's declared error code arrives as a "CODE: message" prefix on the thrown error's message (typed error objects do not survive the isolate boundary).
- Each execution is isolated: no state, imports, network, or file system carry over between calls.
- Oversized results are truncated to an envelope carrying the reason and a head sample; return less data instead of retrying.`

const DESCRIPTION_BUDGET_CHARS = 4096

const LISTED_CHARACTERS_PER_TOKEN = 5

export const DISCOVER_TOOLS_DESCRIPTION = `${DISCOVER_DESCRIPTION} Pass an empty toolNames to list every capability by name, grouped by namespace, with its one-line summary and no signature; then ask for the ones you need by name.`

export const TAB_DESCRIPTION =
  'The browser tab (a page) to act on, a tab id (tab_...) list_tabs listed; page tools run in that page whatever chat it shows. Leave it out to act on no page.'

export const SESSION_DESCRIPTION =
  'The conciv session to run in, a session id (ses_...) list_tabs listed; leave it out to run in your own session. A session is a chat, not a page: pass tab to name the page.'

export const LIST_TABS_DESCRIPTION =
  'List the open conciv tabs: live web pages running the conciv widget, and the sessions (chats) they show. When the user refers to a conciv tab, session or page in words, call list_tabs and match their words against project, branch, root, href, pageTitle and sessionTitle. If exactly one matches, use it and tell the user which one you picked (project, branch, URL). If more than one matches, do not guess: ask the user which one, naming the field that differs. Prefer a page whose state is visible only when the user says "this one" or "the one I have open". If none match, say so and list what is open. The instructions of a row are the rules of its project: follow them on every call into it. A page row carries tab, the id of the page (a page whose panel never opened shows no chat and still has one); a session row carries session, the id of the chat, and browserTabs, the pages that show it, each with its tab id. To act on a page, pass its tab id as tab on every execute_typescript, discover_tools and direct tool call: you act in your own session unless you also pass session, and check with discover_tools on that tab that it has the capabilities you need. A call that names a tab or a session waits until the user approves it, and answers with a running job to read with wait_jobs when the approval takes long; pass wait_jobs the session the reply names. If it says the user denied you access, stop and tell the user, do not retry. If a call says the tab is not open, call list_tabs again. A page whose widget is not authorized on its dev server yet is listed with state unauthorized, its href and pageTitle, and authorize, what to ask the user to do, and no id; nothing can act in it until the user does, so tell the user that instead of saying no tab is open. Pass tab or session to list only that page or that session.'

export function executeDescription(inventory: CodeModeCatalog.Inventory): string {
  const floor = CodeModeCatalog.summarize(inventory, {budget: 0})
  const floorText = CodeModeInstructions.render(floor)
  const head = `${EXECUTE_DESCRIPTION}\n\n${SANDBOX_RULES}\n\n`
  const spare = Math.floor((DESCRIPTION_BUDGET_CHARS - head.length - floorText.length) / LISTED_CHARACTERS_PER_TOKEN)
  const budget = chargedCost(floor) + Math.max(spare, 0)
  return `${head}${CodeModeInstructions.render(CodeModeCatalog.summarize(inventory, {budget}))}`
}

function chargedCost(floor: CodeModeCatalog.Summary): number {
  return floor.namespaces.reduce(
    (total, namespace) =>
      total +
      CodeModeCatalog.cost(CodeModeCatalog.namespaceLine({...namespace, entries: []})) +
      namespace.entries.reduce((sum, entry) => sum + CodeModeCatalog.cost(entry.line), 0),
    0,
  )
}
