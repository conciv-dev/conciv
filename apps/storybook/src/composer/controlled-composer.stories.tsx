import {createSignal, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {
  ChatProvider,
  ComposerPrimitive,
  Suggestion,
  SuggestionProvider,
  useComposer,
  useComposerContext,
  type Chat,
  type ComposerDraft,
} from '@conciv/ui-kit-chat'
import {Button} from '@conciv/ui-kit-system'
import {RichTextField} from '@conciv/ui-kit-tap'

const meta: Meta = {title: 'ui-kit-chat/Composer/Controlled'}
export default meta
type Story = StoryObj

const EMPTY_DRAFT: ComposerDraft = {draft: '', attachments: [], quote: null, items: []}

const EXPLAIN = {title: 'Explain', label: 'Explain this code', prompt: 'Explain this code'}

function createIdleChat(): Chat {
  return {
    messages: () => [],
    error: () => undefined,
    queue: () => [],
    cancelQueued: () => undefined,
    sendMessage: () => Promise.resolve(),
    stop: () => undefined,
    reload: () => Promise.resolve(),
    status: () => 'ready',
    sessionGenerating: () => false,
  }
}

function DraftField(): JSX.Element {
  const composer = useComposer()
  return (
    <RichTextField
      class="text-[0.8125rem] color-base border border-control rounded-lg border-solid bg-sunken flex-1"
      label="Message"
      value={composer.text()}
      onValueChange={composer.setText}
    />
  )
}

function QuoteLine(): JSX.Element {
  const composer = useComposerContext()
  return <Button onClick={() => composer.setQuote('line 3')}>Quote line 3</Button>
}

function ControlledComposer(): JSX.Element {
  const [draft, setDraft] = createSignal<ComposerDraft>(EMPTY_DRAFT)
  const keepEditorFocus = (event: MouseEvent) => event.preventDefault()
  return (
    <ChatProvider chat={createIdleChat()} draft={draft()} onDraftChange={setDraft}>
      <div class="p-4 flex flex-col gap-3 max-w-100">
        <ComposerPrimitive.Root class="flex gap-2 items-end">
          <DraftField />
          <QuoteLine />
          <ComposerPrimitive.QuoteDismiss />
        </ComposerPrimitive.Root>
        <div class="flex gap-2">
          <Button
            onMouseDown={keepEditorFocus}
            onClick={() => setDraft((current) => ({...current, draft: `${current.draft}\nreturned`}))}
          >
            Append from outside
          </Button>
          <Button onMouseDown={keepEditorFocus} onClick={() => setDraft({...EMPTY_DRAFT, draft: 'replaced'})}>
            Replace from outside
          </Button>
          <SuggestionProvider value={() => EXPLAIN}>
            <Suggestion.Trigger>{EXPLAIN.label}</Suggestion.Trigger>
          </SuggestionProvider>
        </div>
        <output aria-label="Draft">{JSON.stringify(draft().draft)}</output>
        <output aria-label="Quote">{JSON.stringify(draft().quote)}</output>
      </div>
    </ChatProvider>
  )
}

const undoModifier = () => (navigator.platform.includes('Mac') ? 'Meta' : 'Control')

export const ParentOwnsTheDraft: Story = {
  render: () => <ControlledComposer />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const editor = await waitFor(() => canvas.getByRole('textbox', {name: 'Message'}))
    const draftText = () => canvas.getByRole('status', {name: 'Draft'}).textContent
    const quoteText = () => canvas.getByRole('status', {name: 'Quote'}).textContent
    const undo = `{${undoModifier()}>}z{/${undoModifier()}}`
    await userEvent.type(editor, 'hello wor')
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}X')
    await waitFor(() => expect(draftText()).toBe('"hello Xwor"'))
    await userEvent.click(canvas.getByRole('button', {name: 'Append from outside'}))
    await waitFor(() => expect(draftText()).toBe('"hello Xwor\\nreturned"'))
    await expect(editor).toHaveFocus()
    await userEvent.keyboard('!')
    await waitFor(() => expect(draftText()).toBe('"hello X!wor\\nreturned"'))
    await userEvent.keyboard(undo)
    await waitFor(() => expect(draftText()).toBe('"hello Xwor\\nreturned"'))
    await userEvent.click(canvas.getByRole('button', {name: 'Quote line 3'}))
    await waitFor(() => expect(quoteText()).toBe('"line 3"'))
    await expect(draftText()).toBe('"hello Xwor\\nreturned"')
    await userEvent.click(canvas.getByRole('button', {name: 'Dismiss quote'}))
    await waitFor(() => expect(quoteText()).toBe('null'))
    await expect(draftText()).toBe('"hello Xwor\\nreturned"')
    await userEvent.click(canvas.getByRole('button', {name: 'Explain this code'}))
    await waitFor(() => expect(draftText()).toBe('"Explain this code"'))
    await expect(within(editor).getByText('Explain this code')).toBeVisible()
  },
}
