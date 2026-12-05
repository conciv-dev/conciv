import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {Splitter} from '@conciv/ui-kit-system'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {type ElementCapture} from '@conciv/protocol/page'
import {type ToolCaptureView} from './element-capture-types.js'
import type {GroupNodeGroup} from '@conciv/ui-kit-chat'
import {PAGE_SESSION_GROUP_KEY} from './page-session.js'
import {SessionCard} from './session-card.js'
import {
  ELEMENT_CAPTURE_FIXTURE_CSS,
  ELEMENT_CAPTURE_FIXTURE_FULL,
  SESSION_STAGE_CLASS,
  SESSION_STAGE_PANEL_CLASS,
  SESSION_STAGE_RESIZE_INDICATOR_CLASS,
  SESSION_STAGE_RESIZE_TRIGGER_CLASS,
  SESSION_STAGE_ROOT_CLASS,
  storyCaptures,
  storyPart,
  storyResult,
} from './story.fixtures.js'
import {CaptureContext} from './captures.js'

function sessionNode(parts: readonly ToolCallPart[]): GroupNodeGroup {
  return {
    type: 'group',
    key: PAGE_SESSION_GROUP_KEY,
    nodeKey: '',
    idKey: undefined,
    indices: parts.map((_, index) => index),
    children: [],
  }
}

function readSplit(parameters: Record<string, unknown>): number[] {
  const value = parameters.cardSplit
  if (Array.isArray(value) && value.every((item) => typeof item === 'number')) return value
  return [100, 0]
}

const meta: Meta = {
  title: 'Plugins/Page/tool/SessionCard',
  decorators: [
    (Story, context) => (
      <div class={SESSION_STAGE_CLASS}>
        <Splitter.Root
          panels={[
            {id: 'card', minSize: 40},
            {id: 'space', minSize: 0},
          ]}
          defaultSize={readSplit(context.parameters)}
          keyboardResizeBy={64}
          class={SESSION_STAGE_ROOT_CLASS}
        >
          <Splitter.Panel id="card" class={SESSION_STAGE_PANEL_CLASS}>
            <Story />
          </Splitter.Panel>
          <Splitter.ResizeTrigger id="card:space" aria-label="Resize card" class={SESSION_STAGE_RESIZE_TRIGGER_CLASS}>
            <Splitter.ResizeTriggerIndicator class={SESSION_STAGE_RESIZE_INDICATOR_CLASS} />
          </Splitter.ResizeTrigger>
          <Splitter.Panel id="space" />
        </Splitter.Root>
      </div>
    ),
  ],
}
export default meta
type Story = StoryObj

function fieldCapture(role: string, nameBefore: string, nameAfter = nameBefore): ToolCaptureView {
  const base: ElementCapture = ELEMENT_CAPTURE_FIXTURE_FULL
  const descriptor = (accessibleName: string) => ({...base.descriptor, role, accessibleName, value: undefined})
  return {
    before: {kind: 'before', ts: base.ts, descriptor: descriptor(nameBefore)},
    after: {...base, descriptor: descriptor(nameAfter)},
    css: ELEMENT_CAPTURE_FIXTURE_CSS,
  }
}

const DONE_CAPTURES: Record<string, ToolCaptureView> = {
  c1: fieldCapture('textbox', 'Full name'),
  c3: fieldCapture('textbox', 'Email'),
  c4: fieldCapture('combobox', 'Role'),
}

const SESSION_CAPTURES: Record<string, ToolCaptureView> = {
  ...DONE_CAPTURES,
  c5: fieldCapture('checkbox', 'Accept the terms of service'),
}

const ROUTE_RESULT = {pathname: '/form', search: '', href: 'http://localhost:3000/form'}

function sessionParts(lastCall: ToolCallPart): ToolCallPart[] {
  return [
    storyPart('page_fill', {selector: '#fullname', value: 'Ada Lovelace'}, 'complete', 'c1'),
    storyPart('page_route', {}, 'complete', 'c2'),
    storyPart('page_fill', {selector: '#email', value: 'ada@example.com'}, 'complete', 'c3'),
    storyPart('page_select', {selector: '#role', value: 'Full Stack'}, 'complete', 'c4'),
    lastCall,
  ]
}

function settledResults(lastResult: ToolResultPart): Record<string, ToolResultPart> {
  return {
    c1: storyResult({ok: true, value: 'Ada Lovelace'}, 'complete', 'c1'),
    c2: storyResult(ROUTE_RESULT, 'complete', 'c2'),
    c3: storyResult({ok: true, value: 'ada@example.com'}, 'complete', 'c3'),
    c4: storyResult({ok: true, value: 'Full Stack'}, 'complete', 'c4'),
    c5: lastResult,
  }
}

function sessionFrame(
  parts: ToolCallPart[],
  results: Record<string, ToolResultPart>,
  captures: Record<string, ToolCaptureView>,
  streaming: boolean,
) {
  return (
    <CaptureContext.Provider value={storyCaptures(captures)}>
      <SessionCard
        node={sessionNode(parts)}
        parts={() => parts}
        resultFor={(id) => results[id]}
        streaming={streaming}
      />
    </CaptureContext.Provider>
  )
}

export const Streaming: Story = {
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'input-streaming', 'c5')),
      {
        c1: storyResult({ok: true, value: 'Ada Lovelace'}, 'complete', 'c1'),
        c2: storyResult(ROUTE_RESULT, 'complete', 'c2'),
        c3: storyResult({ok: true, value: 'ada@example.com'}, 'complete', 'c3'),
        c4: storyResult({ok: true, value: 'Full Stack'}, 'complete', 'c4'),
      },
      DONE_CAPTURES,
      true,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Editing the page')).toBeVisible()
    await expect(canvas.getByText('acting')).toBeVisible()
    await expect(canvas.getByText('localhost:3000/form')).toBeVisible()
    await expect(canvas.getByText('textbox “Full name”')).toBeVisible()
    await expect(canvas.getByText('Checking #terms…')).toBeVisible()
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4)
  },
}

export const Settled: Story = {
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'complete', 'c5')),
      settledResults(storyResult({ok: true}, 'complete', 'c5')),
      SESSION_CAPTURES,
      false,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Edited the page')).toBeVisible()
    await expect(canvas.getByText('4 actions')).toBeVisible()
    await expect(canvas.getByText('textbox “Full name”')).toBeVisible()
    await expect(canvas.getByText('localhost:3000/form')).toBeVisible()
    const header = canvas.getByRole('button', {name: /Edited the page/})
    await expect(header).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(header)
    await waitFor(() => expect(header).toHaveAttribute('aria-expanded', 'false'))
    await userEvent.click(canvas.getByRole('separator', {name: 'Resize card'}))
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}')
    await waitFor(() => expect(canvas.queryByText('localhost:3000/form')).not.toBeVisible())
  },
}

export const BornOpen: Story = {
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'complete', 'c5')),
      settledResults(storyResult({ok: true}, 'complete', 'c5')),
      SESSION_CAPTURES,
      false,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', {name: /Edited the page/})).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getByText('localhost:3000/form')).toBeVisible()
    const [name, email, role, terms] = canvas.getAllByRole('listitem')
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4)
    await expect(canvas.getAllByText('Typed into')).toHaveLength(2)
    await expect(canvas.getByText('textbox “Email”')).toBeVisible()
    await expect(canvas.getByText('combobox “Role”')).toBeVisible()
    await expect(canvas.getByText('checkbox “Accept the terms of service”')).toBeVisible()
    await expect(canvas.getByText('“Ada Lovelace”')).toBeVisible()
    await expect(name).toHaveTextContent(/Typed into\s*textbox “Full name”\s*“Ada Lovelace”/)
    await expect(email).toHaveTextContent(/Typed into\s*textbox “Email”\s*“ada@example\.com”/)
    await expect(role).toHaveTextContent(/Selected\s*combobox “Role”\s*“Full Stack”/)
    await expect(terms).toHaveTextContent(/Checked\s*checkbox “Accept the terms of service”/)
  },
}

export const Aborted: Story = {
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'complete', 'c5')),
      {
        c1: storyResult({ok: true, value: 'Ada Lovelace'}, 'complete', 'c1'),
        c2: storyResult(ROUTE_RESULT, 'complete', 'c2'),
        c3: storyResult({ok: true, value: 'ada@example.com'}, 'complete', 'c3'),
        c4: storyResult({ok: true, value: 'Full Stack'}, 'complete', 'c4'),
      },
      DONE_CAPTURES,
      false,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', {name: /Edited the page/})).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getByText('#terms')).toBeVisible()
    await expect(canvas.queryByRole('img', {name: 'running'})).not.toBeInTheDocument()
    await expect(canvas.queryByText('Checking #terms…')).not.toBeInTheDocument()
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4)
  },
}

export const WithError: Story = {
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'complete', 'c5')),
      settledResults({
        type: 'tool-result',
        toolCallId: 'c5',
        content: JSON.stringify({message: 'element not found: #terms'}),
        state: 'error',
        error: 'element not found: #terms',
      }),
      SESSION_CAPTURES,
      false,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', {name: /Edited the page/})).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getByText('element not found: #terms')).toBeVisible()
    await expect(canvas.getAllByRole('img', {name: 'error'}).length).toBeGreaterThanOrEqual(1)
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4)
  },
}

const SCRIPT_STEPS: ToolCallPart[] = [
  storyPart('page_eval', {code: "const rows = document.querySelectorAll('tr')\nreturn rows.length"}, 'complete', 's1'),
  storyPart(
    'page_css',
    {text: '.cta, .cta-secondary, .cta-ghost { color: var(--brand); border-radius: 10px }'},
    'complete',
    's2',
  ),
  storyPart('page_eval', {code: 'window.scrollTo({top: 0, behavior: "smooth"})'}, 'complete', 's3'),
]

const SCRIPT_RESULTS: Record<string, ToolResultPart> = {
  s1: storyResult({result: 42}, 'complete', 's1'),
  s2: storyResult({ok: true}, 'complete', 's2'),
  s3: storyResult({result: null}, 'complete', 's3'),
}

export const Scripted: Story = {
  render: () => sessionFrame(SCRIPT_STEPS, SCRIPT_RESULTS, {}, false),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', {name: /Ran script on the page/})).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getByText("const rows = document.querySelectorAll('tr')")).toBeVisible()
    await expect(canvas.getByText(/\.cta, \.cta-secondary/)).toBeVisible()
    await expect(canvas.queryByText('script')).toBeNull()
  },
}

const SCRIPT_ROW_STEPS = [
  storyPart('execute_typescript', {typescriptCode: "await page.click('#count')"}, 'complete', 'x1'),
  storyPart('page_click', {selector: '#count'}, 'complete', 'c1'),
]

const SCRIPT_ROW_RESULTS: Record<string, ToolResultPart> = {
  x1: storyResult({ok: true}, 'complete', 'x1'),
  c1: storyResult({ok: true}, 'complete', 'c1'),
}

export const OneActionWithScript: Story = {
  render: () =>
    sessionFrame(SCRIPT_ROW_STEPS, SCRIPT_ROW_RESULTS, {c1: fieldCapture('button', 'Count is 0', 'Count is 1')}, false),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', {name: /Edited the page/})).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getByText('1 action')).toBeVisible()
    await expect(canvas.getByText('Clicked')).toBeVisible()
    await expect(canvas.getByText('button “Count is 0”')).toBeVisible()
    await expect(canvas.getByRole('listitem')).toHaveTextContent(/Clicked\s*button “Count is 0”/)
    await expect(canvas.queryByText(/Count is 1/)).toBeNull()
    await expect(await canvas.findByRole('button', {name: 'session.ts'})).toHaveAttribute('aria-expanded', 'false')
  },
}

const STOPPED_STEPS = [
  storyPart(
    'execute_typescript',
    {typescriptCode: "return await external_page_eval({code: 'return document.title'})"},
    'complete',
    'x1',
  ),
  storyPart('page_eval', {code: 'return document.title'}, 'complete', 'e1'),
]

const STOPPED_RESULTS: Record<string, ToolResultPart> = {
  x1: {...storyResult({error: 'stopped'}, 'error', 'x1'), outcome: 'cancelled'},
  e1: {...storyResult({error: 'stopped'}, 'error', 'e1'), outcome: 'cancelled'},
}

const PARTLY_STOPPED_STEPS = [
  storyPart(
    'execute_typescript',
    {
      typescriptCode:
        "await external_page_click({selector: '#save'})\nreturn await external_page_eval({code: 'return 1'})",
    },
    'complete',
    'x2',
  ),
  storyPart('page_click', {selector: '#save'}, 'complete', 'c2'),
  storyPart('page_eval', {code: 'return 1'}, 'complete', 'e2'),
]

const PARTLY_STOPPED_RESULTS: Record<string, ToolResultPart> = {
  x2: {...storyResult({error: 'stopped'}, 'error', 'x2'), outcome: 'cancelled'},
  c2: storyResult({ok: true}, 'complete', 'c2'),
  e2: {...storyResult({error: 'stopped'}, 'error', 'e2'), outcome: 'cancelled'},
}

export const StoppedScript: Story = {
  render: () => (
    <div class="flex flex-col gap-3">
      <section aria-label="Stopped before any step">{sessionFrame(STOPPED_STEPS, STOPPED_RESULTS, {}, false)}</section>
      <section aria-label="Stopped after a step">
        {sessionFrame(PARTLY_STOPPED_STEPS, PARTLY_STOPPED_RESULTS, {c2: fieldCapture('button', 'Save')}, false)}
      </section>
    </div>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const none = within(canvas.getByRole('region', {name: 'Stopped before any step'}))
    await expect(none.getByRole('button', {name: /Page script cancelled/})).toHaveAttribute('aria-expanded', 'true')
    await expect(none.queryByText('Ran script on the page')).toBeNull()
    await expect(none.getAllByRole('img', {name: 'cancelled'})).toHaveLength(2)
    await expect(none.getByText('Cancelled')).toBeVisible()
    await expect(none.queryByText('Running a script')).toBeNull()
    const partly = within(canvas.getByRole('region', {name: 'Stopped after a step'}))
    await expect(partly.getByRole('button', {name: /Edited the page/})).toHaveAttribute('aria-expanded', 'true')
    await expect(partly.queryByText(/Page edit cancelled/)).toBeNull()
    await expect(partly.getByText('Clicked')).toBeVisible()
    await expect(partly.getByText('button “Save”')).toBeVisible()
    await expect(partly.getAllByRole('img', {name: 'cancelled'})).toHaveLength(2)
    await expect(partly.getByText('Cancelled')).toBeVisible()
  },
}

export const ScriptedNarrow: Story = {
  parameters: {cardSplit: [68, 32]},
  render: () => sessionFrame(SCRIPT_STEPS, SCRIPT_RESULTS, {}, false),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', {name: /Ran script on the page/})).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getByText("const rows = document.querySelectorAll('tr')")).toBeVisible()
    await expect(canvas.queryByText('script')).toBeNull()
  },
}

export const Narrow: Story = {
  parameters: {cardSplit: [46, 54]},
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'input-streaming', 'c5')),
      {
        c1: storyResult({ok: true, value: 'Ada Lovelace'}, 'complete', 'c1'),
        c2: storyResult(ROUTE_RESULT, 'complete', 'c2'),
        c3: storyResult({ok: true, value: 'ada@example.com'}, 'complete', 'c3'),
        c4: storyResult({ok: true, value: 'Full Stack'}, 'complete', 'c4'),
      },
      DONE_CAPTURES,
      true,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Editing the page')).toBeVisible()
    await waitFor(() => expect(canvas.queryByText('localhost:3000/form')).not.toBeVisible())
    await expect(canvas.queryByText('4 actions')).not.toBeVisible()
    await expect(canvas.queryByText('“Ada Lovelace”')).not.toBeVisible()
    await expect(canvas.getByText('textbox “Full name”')).toBeVisible()
  },
}

export const HeaderSummary: Story = {
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'complete', 'c5')),
      settledResults(storyResult({ok: true}, 'complete', 'c5')),
      SESSION_CAPTURES,
      false,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await userEvent.tab()
    const page = within(canvasElement.ownerDocument.body)
    await expect(canvas.getByRole('button', {name: /Edited the page/})).toHaveFocus()
    await waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent('the AI drove the live page'), {
      timeout: 2000,
    })
  },
}

const LONG_ROUTE_RESULT = {
  pathname: '/settings/billing/invoices/2026/november',
  search: '?tab=details&sort=desc',
  href: 'http://localhost:3000/settings/billing/invoices/2026/november?tab=details&sort=desc',
}

export const LongUrl: Story = {
  render: () =>
    sessionFrame(
      sessionParts(storyPart('page_check', {selector: '#terms'}, 'complete', 'c5')),
      {
        ...settledResults(storyResult({ok: true}, 'complete', 'c5')),
        c2: storyResult(LONG_ROUTE_RESULT, 'complete', 'c2'),
      },
      SESSION_CAPTURES,
      false,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Edited the page')).toBeVisible()
    await expect(canvas.getByText('localhost:3000/settings/billing/invoices/2026/november')).toBeInTheDocument()
  },
}
