import {storyErrors} from '@conciv/errors'
import {Button} from '@conciv/ui-kit-system'
import {createSignal, For, Show} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {
  RichTextField,
  type RichTextFieldHandle,
  type RichTextFieldSelection,
  type RichTextFieldTriggerCategory,
  type RichTextFieldTriggerItem,
  type RichTextFieldTriggerSource,
} from './rich-text-field.js'

const COMMANDS: RichTextFieldTriggerItem[] = [
  {id: 'clear', label: '/clear', group: 'Commands', description: 'Clear the transcript'},
  {id: 'compact', label: '/compact', group: 'Commands', description: 'Compact the conversation'},
  {
    id: 'help',
    label: '/help',
    group: 'MCP',
    description:
      'List every command, tool and extension the agent can reach right now, including the ones contributed by connected MCP servers',
  },
]
const PEOPLE: RichTextFieldTriggerItem[] = [
  {id: 'ai:opus', label: '@Opus'},
  {id: 'ai:sonnet', label: '@Sonnet'},
  {id: 'ai:haiku', label: '@Haiku'},
]

const CATEGORIES: RichTextFieldTriggerCategory[] = [
  {id: 'session', label: 'Session', description: 'Commands that reshape this session'},
  {id: 'context', label: 'Context', description: 'Commands about the context window'},
]
const CATEGORY_COMMANDS: RichTextFieldTriggerItem[] = [
  {id: 'clear', label: '/clear', categoryId: 'session', description: 'Clear the transcript'},
  {id: 'compact', label: '/compact', categoryId: 'session', description: 'Compact the conversation'},
  {id: 'usage', label: '/usage', categoryId: 'context', description: 'Show token usage'},
  {id: 'help', label: '/help', categoryId: 'context', description: 'List the available commands'},
]

const LONG_COMMANDS: RichTextFieldTriggerItem[] = Array.from({length: 40}, (_unused, position) => {
  const name = `command-${String(position).padStart(2, '0')}`
  return {id: name, label: `/${name}`}
})

const SCROLL_TOPICS: readonly string[] = [
  'triage',
  'deploy-staging',
  'deploy-production',
  'rollback-release',
  'snapshot-workspace',
  'restore-workspace',
  'sync-branches',
  'rebase-branch',
  'archive-thread',
  'export-transcript',
  'audit-log',
  'notify-oncall',
  'schedule-standup',
  'rotate-secrets',
  'backfill-metrics',
  'reindex-search',
  'validate-schema',
  'publish-release',
  'retry-queue',
  'purge-cache',
  'import-fixtures',
  'seed-database',
  'lint-changed',
  'format-diff',
  'summarize-thread',
  'tag-release',
  'draft-changelog',
  'close-stale',
  'assign-reviewer',
  'merge-queue',
]

const SCROLL_LONG_DESCRIPTIONS: readonly string[] = [
  'Walks through every open item assigned to you, flags anything blocked for more than two days, and drafts a short status update you can paste straight into standup notes.',
  'Captures the current state of the workspace (branches, running processes, and pending migrations) so you can restore exactly this moment later if something goes wrong.',
  'Cross-references the audit log against the active roster to highlight actions taken by accounts that no longer hold a seat, then queues a summary for the security channel.',
  'Replays the last failed queue run against a scratch environment first, compares the output against the previous successful run, and only promotes it once the diff is clean.',
  'Collects every commit merged since the last tagged release, groups them by the conventional-commit type, and drafts a changelog entry ready for a maintainer to review.',
]

function scrollItemDescription(position: number, topic: string): string {
  if (position % 4 === 0) {
    const longIndex = (position / 4) % SCROLL_LONG_DESCRIPTIONS.length
    return SCROLL_LONG_DESCRIPTIONS[longIndex] ?? topic
  }
  return `Run the ${topic.replace(/-/g, ' ')} routine for the active session`
}

const SCROLL_COMMANDS: RichTextFieldTriggerItem[] = Array.from({length: 60}, (_unused, position) => {
  const topic = SCROLL_TOPICS[position % SCROLL_TOPICS.length] ?? 'task'
  return {
    id: `scroll-${position}`,
    label: `/${topic}-${position}`,
    group: position < 30 ? 'Workspace' : 'Automation',
    description: scrollItemDescription(position, topic),
  }
})

type Mode = 'sync' | 'delayed' | 'empty' | 'error' | 'manual' | 'long' | 'categories' | 'scroll'
type PendingFetch = {query: string; resolve: (items: RichTextFieldTriggerItem[]) => void}
type ModeItems = (
  pool: RichTextFieldTriggerItem[],
  query: string,
  enqueue: (entry: PendingFetch) => void,
) => RichTextFieldTriggerItem[] | Promise<RichTextFieldTriggerItem[]>

const filterItems = (pool: RichTextFieldTriggerItem[], query: string): RichTextFieldTriggerItem[] =>
  pool.filter((item) => item.id.toLowerCase().includes(query.toLowerCase()))

const resolveAfter = (items: RichTextFieldTriggerItem[], delay: number): Promise<RichTextFieldTriggerItem[]> =>
  new Promise((resolve) => setTimeout(() => resolve(items), delay))

const sourceModes: Record<Mode, ModeItems> = {
  sync: (pool, query) => filterItems(pool, query),
  delayed: (pool, query) => resolveAfter(filterItems(pool, query), 400),
  empty: () => [],
  error: () => Promise.reject(storyErrors.SAMPLE_FAILURE({detail: 'source failed'})),
  manual: (pool, query, enqueue) => new Promise((resolve) => enqueue({query, resolve})),
  long: (_pool, query) => filterItems(LONG_COMMANDS, query),
  categories: (_pool, query) => filterItems(CATEGORY_COMMANDS, query),
  scroll: (_pool, query) => filterItems(SCROLL_COMMANDS, query),
}

function triggerSource(
  mode: () => Mode,
  label: string,
  pool: RichTextFieldTriggerItem[],
  enqueue: (entry: PendingFetch) => void,
): RichTextFieldTriggerSource {
  return {
    label,
    get categories() {
      return mode() === 'categories' ? CATEGORIES : undefined
    },
    items: (query) => sourceModes[mode()](pool, query, enqueue),
  }
}

const PENDING_DIRECT_LIMIT = 2
const pendingCountFormatter = new Intl.PluralRules('en-US')

function resolveLabel(entry: PendingFetch): string {
  return `Resolve ${entry.query === '' ? 'root' : entry.query}`
}

function collapsedPendingLabel(count: number): string {
  const noun = pendingCountFormatter.select(count) === 'one' ? 'request' : 'requests'
  return `${count} earlier pending ${noun}`
}

function TriggerHarness(props: {mode?: Mode}) {
  const [value, setValue] = createSignal('')
  const [submitted, setSubmitted] = createSignal('')
  const [pending, setPending] = createSignal<PendingFetch[]>([])
  const [pendingExpanded, setPendingExpanded] = createSignal(false)
  const [handle, setHandle] = createSignal<RichTextFieldHandle | null>(null)
  const [selection, setSelection] = createSignal<RichTextFieldSelection>({start: 0, end: 0})
  const mode = () => props.mode ?? 'sync'
  const enqueue = (entry: PendingFetch) => setPending((list) => [...list, entry])
  const settle = (entry: PendingFetch) => {
    entry.resolve(filterItems(COMMANDS, entry.query))
    setPending((list) => list.filter((candidate) => candidate !== entry))
  }
  const collapsedPending = () => pending().slice(0, Math.max(pending().length - PENDING_DIRECT_LIMIT, 0))
  const directPending = () => pending().slice(-PENDING_DIRECT_LIMIT)
  return (
    <div class="p-4 flex flex-col gap-3 max-w-sm">
      <RichTextField
        class="text-[0.8125rem] color-base outline-offset-2 border border-control rounded-lg border-solid bg-sunken focus-within:outline-focus [&[data-disabled]]:opacity-60"
        value={value()}
        onValueChange={setValue}
        onSubmit={() => {
          setSubmitted(value())
          setValue('')
        }}
        label="Message"
        onSelectionChange={setSelection}
        slashTrigger={triggerSource(mode, 'Slash commands', COMMANDS, enqueue)}
        mentionTrigger={triggerSource(mode, 'Mention a participant', PEOPLE, enqueue)}
        onReady={setHandle}
      />
      <output aria-label="Current value">{JSON.stringify(value())}</output>
      <output aria-label="Submitted">{JSON.stringify(submitted())}</output>
      <output aria-label="Selection">{`${selection().start}:${selection().end}`}</output>
      <Show when={handle()}>
        {(api) => (
          <div class="flex flex-wrap gap-2">
            <Button onClick={() => setValue('@ai:opus')}>Replace with directive</Button>
            <Button onClick={() => api().insertText(' inserted')}>Insert text</Button>
            <Button onClick={() => api().focus({end: true})}>Focus end</Button>
          </div>
        )}
      </Show>
      <div class="flex flex-wrap gap-2 items-center">
        <Show when={collapsedPending().length > 0}>
          <Button aria-expanded={pendingExpanded()} onClick={() => setPendingExpanded((expanded) => !expanded)}>
            {collapsedPendingLabel(collapsedPending().length)}
          </Button>
        </Show>
        <Show when={pendingExpanded() && collapsedPending().length > 0}>
          <For each={collapsedPending()}>
            {(entry) => <Button onClick={() => settle(entry)}>{resolveLabel(entry)}</Button>}
          </For>
        </Show>
        <For each={directPending()}>
          {(entry) => <Button onClick={() => settle(entry)}>{resolveLabel(entry)}</Button>}
        </For>
      </div>
    </div>
  )
}

const meta: Meta<typeof TriggerHarness> = {title: 'ui-kit-tap/RichTextFieldTriggers', component: TriggerHarness}
export default meta
type Story = StoryObj<typeof TriggerHarness>

type Canvas = ReturnType<typeof within>

const valueOutput = (canvas: Canvas) => canvas.getByRole('status', {name: 'Current value'})
const textbox = (canvas: Canvas) => canvas.getByRole('textbox', {name: 'Message'})
const undoModifier = () => (navigator.platform.includes('Mac') ? 'Meta' : 'Control')
const settleHistoryGroup = () => new Promise((resolve) => setTimeout(resolve, 600))

const expectValue = (canvas: Canvas, expected: string) =>
  waitFor(() => expect(valueOutput(canvas).textContent).toBe(expected))
const expectSubmitted = (canvas: Canvas, expected: string) =>
  waitFor(() => expect(canvas.getByRole('status', {name: 'Submitted'}).textContent).toBe(expected))
const expectSelection = (canvas: Canvas, expected: string) =>
  waitFor(() => expect(canvas.getByRole('status', {name: 'Selection'}).textContent).toBe(expected))
const expectActiveOption = (canvas: Canvas, page: Canvas, name: string) =>
  waitFor(() => expect(textbox(canvas).getAttribute('aria-activedescendant')).toBe(page.getByRole('option', {name}).id))

async function openEditor(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)
  const page = within(canvasElement.ownerDocument.body)
  const editor = await waitFor(() => textbox(canvas))
  await userEvent.click(editor)
  return {canvas, page, editor}
}

function modifySelection(
  editor: HTMLElement,
  alter: 'move' | 'extend',
  direction: 'backward' | 'forward',
  steps: {granularity: 'character' | 'lineboundary'; count?: number},
) {
  const selection = editor.ownerDocument.getSelection()
  for (let step = 0; step < (steps.count ?? 1); step += 1) selection?.modify(alter, direction, steps.granularity)
}

async function selectFirstSlashItem(canvas: Canvas, page: Canvas, expectedValue: string) {
  await userEvent.keyboard('/')
  await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
  await userEvent.keyboard('{Enter}')
  await expectValue(canvas, expectedValue)
}

export const SlashSelectInsertsChipAndSpace: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByRole('listbox', {name: 'Slash commands'})).toBeVisible())
    await expect(page.getAllByRole('option')).toHaveLength(3)
    await userEvent.keyboard('cl')
    await waitFor(() => expect(page.queryByRole('option', {name: '/help'})).not.toBeInTheDocument())
    await expect(page.getByRole('option', {name: '/clear'})).toBeVisible()
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"/clear "')
    await expect(page.queryByRole('listbox')).not.toBeInTheDocument()
    await expect(within(editor).getByText('/clear')).toBeVisible()
    await userEvent.keyboard('hi')
    await expectValue(canvas, '"/clear hi"')
  },
}

export const GroupHeadersAndDescriptions: Story = {
  play: async ({canvasElement}) => {
    const {page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByRole('listbox', {name: 'Slash commands'})).toBeVisible())
    const groups = page.getAllByRole('group')
    await expect(groups[0]).toHaveAccessibleName('Commands')
    await expect(groups[1]).toHaveAccessibleName('MCP')
    await expect(page.getByRole('option', {name: '/clear'})).toHaveAccessibleDescription('Clear the transcript')
    await expect(page.getByRole('option', {name: '/help'})).toHaveAccessibleDescription(/connected MCP servers/)
    await expect(page.getByText('Compact the conversation')).toBeVisible()
  },
}

export const MentionArrowSelect: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await userEvent.keyboard('@')
    await waitFor(() => expect(page.getByRole('listbox', {name: 'Mention a participant'})).toBeVisible())
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"@ai:sonnet "')
    await expect(within(editor).getByText('@Sonnet')).toBeVisible()
  },
}

export const ArrowNavigationWraps: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await expectActiveOption(canvas, page, '/clear')
    await userEvent.keyboard('{ArrowUp}')
    await expectActiveOption(canvas, page, '/help')
    await userEvent.keyboard('{ArrowDown}')
    await expectActiveOption(canvas, page, '/clear')
  },
}

export const PointerSelectionInsertsChip: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByRole('option', {name: '/compact'})).toBeVisible())
    await userEvent.click(page.getByRole('option', {name: '/compact'}))
    await expectValue(canvas, '"/compact "')
    await expect(within(editor).getByText('/compact')).toBeVisible()
    await waitFor(() => expect(textbox(canvas)).toHaveFocus())
    await userEvent.keyboard('ok')
    await expectValue(canvas, '"/compact ok"')
  },
}

export const CategoriesDrillAndBack: Story = {
  args: {mode: 'categories'},
  play: async ({canvasElement}) => {
    const {page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByRole('option', {name: 'Session'})).toBeVisible())
    await expect(page.getByRole('option', {name: 'Context'})).toBeVisible()
    await expect(page.queryByRole('option', {name: '/clear'})).not.toBeInTheDocument()
    await userEvent.click(page.getByRole('option', {name: 'Session'}))
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await expect(page.getByRole('option', {name: '/compact'})).toBeVisible()
    await expect(page.queryByRole('option', {name: '/usage'})).not.toBeInTheDocument()
    await expect(page.getByRole('button', {name: 'Session'})).toBeVisible()
    await userEvent.click(page.getByRole('button', {name: 'Session'}))
    await waitFor(() => expect(page.getByRole('option', {name: 'Context'})).toBeVisible())
    await expect(page.queryByRole('button', {name: 'Session'})).not.toBeInTheDocument()
  },
}

export const CategoryKeyboardDrillAndBackspaceReturns: Story = {
  args: {mode: 'categories'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await expectActiveOption(canvas, page, 'Session')
    await userEvent.keyboard('{ArrowDown}')
    await expectActiveOption(canvas, page, 'Context')
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(page.getByRole('option', {name: '/usage'})).toBeVisible())
    await expect(page.getByRole('button', {name: 'Context'})).toBeVisible()
    await expectValue(canvas, '"/"')
    await userEvent.keyboard('{Backspace}')
    await waitFor(() => expect(page.getByRole('option', {name: 'Session'})).toBeVisible())
    await expectValue(canvas, '"/"')
  },
}

export const BackAffordanceSurvivesAQueryInsideACategory: Story = {
  args: {mode: 'categories'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByRole('option', {name: 'Session'})).toBeVisible())
    await userEvent.click(page.getByRole('option', {name: 'Session'}))
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await waitFor(() => expect(textbox(canvas)).toHaveFocus())
    await userEvent.keyboard('cle')
    await waitFor(() => expect(page.queryByRole('option', {name: '/compact'})).not.toBeInTheDocument())
    await expect(page.getByRole('option', {name: '/clear'})).toBeVisible()
    await expect(page.getByRole('button', {name: 'Session'})).toBeVisible()
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"/clear "')
  },
}

export const TypedQueryAtRootSearchesFlat: Story = {
  args: {mode: 'categories'},
  play: async ({canvasElement}) => {
    const {page} = await openEditor(canvasElement)
    await userEvent.keyboard('/usa')
    await waitFor(() => expect(page.getByRole('option', {name: '/usage'})).toBeVisible())
    await expect(page.queryByRole('option', {name: 'Session'})).not.toBeInTheDocument()
    await expect(page.queryByRole('button', {name: 'Session'})).not.toBeInTheDocument()
  },
}

export const ChipAtomicBackspace: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await selectFirstSlashItem(canvas, page, '"/clear "')
    await userEvent.keyboard('{Backspace}')
    await expectValue(canvas, '"/clear"')
    await userEvent.keyboard('{Backspace}')
    await expectValue(canvas, '""')
    await expect(within(editor).queryByText('/clear')).not.toBeInTheDocument()
  },
}

export const ChipAtomicForwardDelete: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await selectFirstSlashItem(canvas, page, '"/clear "')
    await userEvent.keyboard('x')
    await expectValue(canvas, '"/clear x"')
    await expectSelection(canvas, '8:8')
    modifySelection(editor, 'move', 'backward', {granularity: 'lineboundary'})
    await expectSelection(canvas, '0:0')
    await userEvent.keyboard('{Delete}')
    await expectValue(canvas, '" x"')
    await expect(within(editor).queryByText('/clear')).not.toBeInTheDocument()
  },
}

export const RangeCutAcrossChips: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await userEvent.keyboard('hi ')
    await selectFirstSlashItem(canvas, page, '"hi /clear "')
    await userEvent.keyboard('yo')
    await expectValue(canvas, '"hi /clear yo"')
    await expectSelection(canvas, '12:12')
    modifySelection(editor, 'extend', 'backward', {granularity: 'character', count: 4})
    await expectSelection(canvas, '3:12')
    await userEvent.keyboard('{Backspace}')
    await expectValue(canvas, '"hi "')
    await expect(within(editor).queryByText('/clear')).not.toBeInTheDocument()
  },
}

export const UndoRedoChipInsert: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    const modifier = undoModifier()
    await userEvent.keyboard('/cl')
    await expectValue(canvas, '"/cl"')
    await settleHistoryGroup()
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"/clear "')
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`)
    await expectValue(canvas, '"/cl"')
    await userEvent.keyboard(`{${modifier}>}{Shift>}z{/Shift}{/${modifier}}`)
    await expectValue(canvas, '"/clear "')
    await expect(within(editor).getByText('/clear')).toBeVisible()
  },
}

export const UndoRestoresDeletedChip: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    const modifier = undoModifier()
    await selectFirstSlashItem(canvas, page, '"/clear "')
    await settleHistoryGroup()
    await userEvent.keyboard('{Backspace}')
    await expectValue(canvas, '"/clear"')
    await settleHistoryGroup()
    await userEvent.keyboard('{Backspace}')
    await expectValue(canvas, '""')
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`)
    await expectValue(canvas, '"/clear"')
    await expect(within(editor).getByText('/clear')).toBeVisible()
  },
}

export const ExternalReplaceFlattensChips: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    const modifier = undoModifier()
    await selectFirstSlashItem(canvas, page, '"/clear "')
    await userEvent.click(canvas.getByRole('button', {name: 'Replace with directive'}))
    await expectValue(canvas, '"@ai:opus"')
    await expect(within(editor).getByText('@ai:opus')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'Focus end'}))
    await waitFor(() => expect(textbox(canvas)).toHaveFocus())
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`)
    await expectValue(canvas, '"@ai:opus"')
    await userEvent.keyboard('{Backspace}')
    await expectValue(canvas, '"@ai:opu"')
  },
}

export const InsertTextPreservesChips: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    const modifier = undoModifier()
    await selectFirstSlashItem(canvas, page, '"/clear "')
    await settleHistoryGroup()
    await userEvent.click(canvas.getByRole('button', {name: 'Insert text'}))
    await expectValue(canvas, '"/clear  inserted"')
    await expect(within(editor).getByText('/clear')).toBeVisible()
    await waitFor(() => expect(textbox(canvas)).toHaveFocus())
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`)
    await expectValue(canvas, '"/clear "')
    await expect(within(editor).getByText('/clear')).toBeVisible()
  },
}

export const EscapeDismissKeepsTypedText: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/cl')
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox')).not.toBeInTheDocument())
    await expect(textbox(canvas)).not.toHaveAttribute('aria-controls')
    await expect(textbox(canvas)).not.toHaveAttribute('aria-activedescendant')
    await expectValue(canvas, '"/cl"')
    await userEvent.keyboard('x')
    await expectValue(canvas, '"/clx"')
    await expect(page.queryByRole('listbox')).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await expectSubmitted(canvas, '"/clx"')
  },
}

export const DismissedMenuReleasesTheKeyboard: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('hi /cl')
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox')).not.toBeInTheDocument())
    await expect(textbox(canvas)).not.toHaveAttribute('aria-controls')
    await userEvent.keyboard('{ArrowUp}{ArrowDown}')
    await expect(page.queryByRole('listbox')).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await expectSubmitted(canvas, '"hi /cl"')
  },
}

export const AsyncLoadingThenReady: Story = {
  args: {mode: 'delayed'},
  play: async ({canvasElement}) => {
    const {page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByText('Loading suggestions…')).toBeVisible())
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await expect(page.queryByText('Loading suggestions…')).not.toBeInTheDocument()
  },
}

export const AsyncEmpty: Story = {
  args: {mode: 'empty'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByText('No matches')).toBeVisible())
    await expect(page.queryByRole('option')).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await expectSubmitted(canvas, '"/"')
  },
}

export const EmptyListSwallowsNothingButStaysOpen: Story = {
  args: {mode: 'empty'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/xy')
    await waitFor(() => expect(page.getByText('No matches')).toBeVisible())
    await expect(textbox(canvas)).not.toHaveAttribute('aria-activedescendant')
    await userEvent.keyboard('{ArrowDown}{ArrowUp}')
    await expect(page.getByText('No matches')).toBeVisible()
    await expectValue(canvas, '"/xy"')
    await userEvent.keyboard('{Backspace}')
    await expectValue(canvas, '"/x"')
    await expect(page.getByText('No matches')).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox')).not.toBeInTheDocument())
    await expectValue(canvas, '"/x"')
  },
}

export const AsyncError: Story = {
  args: {mode: 'error'},
  play: async ({canvasElement}) => {
    const {page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByText('Suggestions failed to load')).toBeVisible())
    await expect(page.queryByRole('option')).not.toBeInTheDocument()
  },
}

export const StaleResultAfterCloseDiscarded: Story = {
  args: {mode: 'manual'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve root'})).toBeVisible())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox')).not.toBeInTheDocument())
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve root'}))
    await waitFor(() => expect(canvas.queryByRole('button', {name: 'Resolve root'})).not.toBeInTheDocument())
    await expect(page.queryByRole('listbox')).not.toBeInTheDocument()
    await expect(page.queryByRole('option')).not.toBeInTheDocument()
  },
}

export const StaleResultAfterQueryMovesDiscarded: Story = {
  args: {mode: 'manual'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve root'})).toBeVisible())
    await userEvent.keyboard('c')
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve c'})).toBeVisible())
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve root'}))
    await waitFor(() => expect(canvas.queryByRole('button', {name: 'Resolve root'})).not.toBeInTheDocument())
    await expect(page.queryByRole('option')).not.toBeInTheDocument()
    await expect(page.getByText('Loading suggestions…')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve c'}))
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await expect(page.getByRole('option', {name: '/compact'})).toBeVisible()
  },
}

export const LoadingKeepsCarriedItemsInert: Story = {
  args: {mode: 'manual'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve root'})).toBeVisible())
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve root'}))
    await expectActiveOption(canvas, page, '/clear')
    await userEvent.click(canvas.getByRole('button', {name: 'Focus end'}))
    await waitFor(() => expect(textbox(canvas)).toHaveFocus())
    await userEvent.keyboard('c')
    await expectValue(canvas, '"/c"')
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve c'})).toBeVisible())
    await expect(page.getByRole('option', {name: '/clear'})).toBeVisible()
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"/c"')
    await expectSubmitted(canvas, '""')
    await userEvent.keyboard('{ArrowDown}')
    await expect(page.getByText('Loading suggestions…')).toBeVisible()
    await userEvent.click(page.getByRole('option', {name: '/clear'}))
    await expectValue(canvas, '"/c"')
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve c'}))
    await waitFor(() => expect(page.getByRole('option', {name: '/compact'})).toBeVisible())
    await expect(page.queryByText('Loading suggestions…')).not.toBeInTheDocument()
    await userEvent.click(page.getByRole('option', {name: '/clear'}))
    await expectValue(canvas, '"/clear "')
  },
}

export const LoadingKeepsTheHighlightOnCarriedItems: Story = {
  args: {mode: 'manual'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/c')
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve c'})).toBeVisible())
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve c'}))
    await expectActiveOption(canvas, page, '/clear')
    await userEvent.click(canvas.getByRole('button', {name: 'Focus end'}))
    await waitFor(() => expect(textbox(canvas)).toHaveFocus())
    await userEvent.keyboard('{ArrowDown}')
    await expectActiveOption(canvas, page, '/compact')
    await userEvent.keyboard('o')
    await expectValue(canvas, '"/co"')
    await waitFor(() => expect(page.getByText('Loading suggestions…')).toBeVisible())
    await expect(page.getByRole('option', {name: '/compact'})).toBeVisible()
    await expectActiveOption(canvas, page, '/compact')
  },
}

export const EnterDuringInitialLoadingDoesNotSubmit: Story = {
  args: {mode: 'manual'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByText('Loading suggestions…')).toBeVisible())
    await expect(page.queryByRole('option')).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"/"')
    await expectSubmitted(canvas, '""')
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve root'}))
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await userEvent.click(page.getByRole('option', {name: '/clear'}))
    await expectValue(canvas, '"/clear "')
  },
}

export const ShiftEnterBreaksLineWhileTypeaheadIsOpen: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('hi /cl')
    await waitFor(() => expect(page.getByRole('option', {name: '/clear'})).toBeVisible())
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}')
    await expectValue(canvas, '"hi /cl\\n"')
    await expectSubmitted(canvas, '""')
    await userEvent.keyboard('more')
    await expectValue(canvas, '"hi /cl\\nmore"')
  },
}

export const ActiveOptionScrollsIntoView: Story = {
  args: {mode: 'long'},
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByRole('option', {name: '/command-00'})).toBeVisible())
    for (let step = 0; step < 20; step += 1) await userEvent.keyboard('{ArrowDown}')
    await expectActiveOption(canvas, page, '/command-20')
    await expect(page.getByRole('option', {name: '/command-20'})).toBeVisible()
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"/command-20 "')
  },
}

const SUGGESTION_LIST_DRIVEN_BY_THE_INPUT = {a11y: {context: {exclude: ['[role="listbox"]']}}}
const scrollFirstLabel = SCROLL_COMMANDS[0]?.label ?? ''
const scrollLastLabel = SCROLL_COMMANDS.at(-1)?.label ?? ''
const scrollMidItem = SCROLL_COMMANDS[36]
const scrollMidLabel = scrollMidItem?.label ?? ''
const scrollMidDescription = scrollMidItem?.description ?? ''

export const LongSuggestionListKeepsHighlightVisibleWhileScrolling: Story = {
  args: {mode: 'scroll'},
  parameters: SUGGESTION_LIST_DRIVEN_BY_THE_INPUT,
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await waitFor(() => expect(page.getByRole('option', {name: scrollFirstLabel})).toBeVisible())
    for (let step = 0; step < 36; step += 1) await userEvent.keyboard('{ArrowDown}')
    await expectActiveOption(canvas, page, scrollMidLabel)
    await expect(page.getByRole('option', {name: scrollMidLabel})).toBeVisible()
    await expect(page.getByRole('option', {name: scrollMidLabel})).toHaveAccessibleDescription(scrollMidDescription)
    const groups = page.getAllByRole('group')
    await expect(groups[0]).toHaveAccessibleName('Workspace')
    await expect(groups[1]).toHaveAccessibleName('Automation')
    await expect(page.getByRole('group', {name: 'Automation'})).toBeVisible()
  },
}

export const LongSuggestionListWrapsFromLastToFirst: Story = {
  args: {mode: 'scroll'},
  parameters: SUGGESTION_LIST_DRIVEN_BY_THE_INPUT,
  play: async ({canvasElement}) => {
    const {canvas, page} = await openEditor(canvasElement)
    await userEvent.keyboard('/')
    await expectActiveOption(canvas, page, scrollFirstLabel)
    await userEvent.keyboard('{ArrowUp}')
    await expectActiveOption(canvas, page, scrollLastLabel)
    await expect(page.getByRole('option', {name: scrollLastLabel})).toBeVisible()
    await userEvent.keyboard('{ArrowDown}')
    await expectActiveOption(canvas, page, scrollFirstLabel)
    await expect(page.getByRole('option', {name: scrollFirstLabel})).toBeVisible()
  },
}

export const ManualModeCollapsesStalePendingBehindASummary: Story = {
  args: {mode: 'manual'},
  play: async ({canvasElement}) => {
    const {canvas} = await openEditor(canvasElement)
    await userEvent.keyboard('/test')
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve test'})).toBeVisible())
    await expect(canvas.getByRole('button', {name: 'Resolve tes'})).toBeVisible()
    await expect(canvas.queryByRole('button', {name: 'Resolve root'})).not.toBeInTheDocument()
    await expect(canvas.queryByRole('button', {name: 'Resolve t'})).not.toBeInTheDocument()
    await expect(canvas.queryByRole('button', {name: 'Resolve te'})).not.toBeInTheDocument()
    const summary = canvas.getByRole('button', {name: '3 earlier pending requests'})
    await expect(summary).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(summary)
    await waitFor(() => expect(canvas.getByRole('button', {name: 'Resolve root'})).toBeVisible())
    await userEvent.click(canvas.getByRole('button', {name: 'Resolve root'}))
    await waitFor(() => expect(canvas.queryByRole('button', {name: 'Resolve root'})).not.toBeInTheDocument())
    await expect(canvas.getByRole('button', {name: 'Resolve test'})).toBeVisible()
  },
}

export const ScreenReaderSurface: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await expect(editor).not.toHaveAttribute('aria-controls')
    await userEvent.keyboard('/')
    const listbox = await waitFor(() => page.getByRole('listbox', {name: 'Slash commands'}))
    await expect(editor).toHaveAttribute('aria-autocomplete', 'list')
    await expect(editor).toHaveAttribute('aria-haspopup', 'listbox')
    await expect(editor.getAttribute('aria-controls')).toBe(listbox.id)
    await expectActiveOption(canvas, page, '/clear')
    await userEvent.keyboard('{ArrowDown}')
    await expectActiveOption(canvas, page, '/compact')
    await expect(page.getByRole('option', {name: '/compact'})).toHaveAccessibleName('/compact')
  },
}

export const TrailingSpaceNotDuplicated: Story = {
  play: async ({canvasElement}) => {
    const {canvas, page, editor} = await openEditor(canvasElement)
    await userEvent.keyboard(' b')
    await expectValue(canvas, '" b"')
    await expectSelection(canvas, '2:2')
    modifySelection(editor, 'move', 'backward', {granularity: 'lineboundary'})
    await expectSelection(canvas, '0:0')
    await userEvent.keyboard('@')
    await waitFor(() => expect(page.getByRole('option', {name: '@Opus'})).toBeVisible())
    await userEvent.keyboard('{Enter}')
    await expectValue(canvas, '"@ai:opus b"')
  },
}
