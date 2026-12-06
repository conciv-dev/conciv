import type {EngineStaleness} from '@conciv/protocol'
import {CodeModeCatalog, CodeModeInstructions} from '../../backend-defaults.js'
import {DISCOVER_DESCRIPTION} from '../../ai.js'

const EXECUTE_DESCRIPTION =
  'Run TypeScript in a secure sandbox wired to this project. Every capability is an async external_* function; call discover_tools first for their typed signatures. Return a value to pass results back; console.log output is captured.'

const STALE_PREFIX =
  'WARNING: this engine is running outdated code. The server code on disk is newer than the running engine (rebuilt since it booted: '

const STALE_SUFFIX =
  "). Restart the dev server; until then the capabilities listed here can differ from the project's current code.\n\n"

const SANDBOX_RULES = `Rules of the sandbox:
- A capability's declared error code arrives as a "CODE: message" prefix on the thrown error's message (typed error objects do not survive the isolate boundary).
- Each execution is isolated: no state, imports, network, or file system carry over between calls.
- Oversized results are truncated to an envelope carrying the reason and a head sample; return less data instead of retrying.`

const DESCRIPTION_BUDGET_CHARS = 4096

const NAME_SEPARATOR = ', '

const LISTED_CHARACTERS_PER_TOKEN = 5

export const DISCOVER_TOOLS_DESCRIPTION = `${DISCOVER_DESCRIPTION} Pass an empty toolNames to list every capability by name, grouped by namespace, with its one-line summary and no signature; then ask for the ones you need by name.`

export const TAB_DESCRIPTION =
  'The tab to act in, an id list_tabs listed; leave it out to act in your own session, or from the hub outside any tab.'

export const LIST_TABS_DESCRIPTION =
  'List the open conciv tabs: live web pages running the conciv widget. When the user refers to a conciv tab, session or page in words, call list_tabs and match their words against project, branch, root, href, pageTitle and sessionTitle. If exactly one tab matches, use it and tell the user which one you picked (project, branch, URL). If more than one matches, do not guess: ask the user which one, naming the field that differs. Prefer a tab whose state is visible only when the user says "this one" or "the one I have open". If none match, say so and list what is open. The instructions of a row are the rules of its project for that tab: follow them on every call into it. Then pass the id of that tab as tab on every execute_typescript, discover_tools and wait_jobs call, and check with discover_tools on that tab that it has the capabilities you need. When a session has more than one browser tab (browserTabs lists each with its href and state), calls go to the first listed (a visible tab first, the one the user focused last among them; else the tab focused last); tell the user which one (href). A call into a tab waits until the user approves it in that tab, and answers with a running job to read with wait_jobs when the approval takes long; if it says the user denied you access, stop and tell the user, do not retry. If a call says the tab is not open, call list_tabs again. A page whose widget is not authorized on its dev server yet is listed with state unauthorized, its href and pageTitle, and authorize, what to ask the user to do; nothing can act in it until the user does, so tell the user that instead of saying no tab is open. Pass tab to list only that tab; its state is closed when its page closed, and wait_jobs with that tab still returns the jobs you started there.'

export function executeDescription(inventory: CodeModeCatalog.Inventory, staleness: EngineStaleness): string {
  const rest = `${EXECUTE_DESCRIPTION}\n\n${SANDBOX_RULES}\n\n`
  const floor = CodeModeCatalog.summarize(inventory, {budget: 0})
  const floorText = CodeModeInstructions.render(floor)
  const head = `${stalenessNotice(staleness, DESCRIPTION_BUDGET_CHARS - rest.length - floorText.length)}${rest}`
  const spare = Math.floor((DESCRIPTION_BUDGET_CHARS - head.length - floorText.length) / LISTED_CHARACTERS_PER_TOKEN)
  const budget = chargedCost(floor) + Math.max(spare, 0)
  return `${head}${CodeModeInstructions.render(CodeModeCatalog.summarize(inventory, {budget}))}`
}

function stalenessNotice(staleness: EngineStaleness, room: number): string {
  if (!staleness.stale) return ''
  const changed = fittedList(staleness.changed, room - STALE_PREFIX.length - STALE_SUFFIX.length)
  return `${STALE_PREFIX}${changed}${STALE_SUFFIX}`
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

function fittedList(items: readonly string[], room: number): string {
  const pieces = items.map((item, index) => (index === 0 ? item : `${NAME_SEPARATOR}${item}`))
  const all = pieces.join('')
  if (all.length <= room) return all
  const listed = fittingCount(pieces, room - overflowTail(1, items.length).length)
  return `${pieces.slice(0, listed).join('')}${overflowTail(listed, items.length - listed)}`
}

function overflowTail(listed: number, hidden: number): string {
  return `${listed === 0 ? '' : NAME_SEPARATOR}and ${hidden} more`
}

function fittingCount(pieces: string[], room: number): number {
  return pieces.reduce(
    (fit, piece) =>
      fit.full || fit.length + piece.length > room
        ? {...fit, full: true}
        : {length: fit.length + piece.length, count: fit.count + 1, full: false},
    {length: 0, count: 0, full: false},
  ).count
}
