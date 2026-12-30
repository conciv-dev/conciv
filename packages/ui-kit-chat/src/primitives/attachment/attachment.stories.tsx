import {createSignal, For, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {Attachment, AttachmentProvider} from './attachment.js'
import type {CompleteAttachment} from './attachment-adapter.js'
import {ComposerProvider} from '../composer/composer-context.js'
import {expect, userEvent, waitFor, within} from 'storybook/test'

const meta: Meta = {title: 'ui-kit-chat/primitives/Attachment'}
export default meta
type Story = StoryObj

const SEED: CompleteAttachment[] = [
  {
    id: 'a',
    type: 'image',
    name: 'diagram.png',
    content: [{type: 'image', source: {type: 'data', value: '', mimeType: 'image/png'}}],
    status: {type: 'complete'},
  },
  {
    id: 'b',
    type: 'document',
    name: 'notes.pdf',
    content: [{type: 'document', source: {type: 'data', value: '', mimeType: 'application/pdf'}}],
    status: {type: 'complete'},
  },
]

function Harness(): JSX.Element {
  const [attachments, setAttachments] = createSignal<CompleteAttachment[]>(SEED)
  return (
    <ComposerProvider
      value={{
        attachments,
        attachmentAdapter: () => undefined,
        addAttachment: async () => null,
        addFiles: async () => {},
        hasAttachment: () => false,
        replaceAttachment: async () => null,
        removeAttachment: async (id) => {
          setAttachments((prev) => prev.filter((attachment) => attachment.id !== id))
        },
        sendingAttachments: () => false,
        snapshotDraft: () => ({draft: '', attachments: [], quote: null, items: []}),
        restoreDraft: () => {},
        clearDraft: () => {},
        quote: () => null,
        setQuote: () => {},
        items: () => [],
        staged: () => attachments().length,
        addItem: () => {},
        removeItem: () => {},
        updateItem: () => {},
        editing: () => false,
        setEditing: () => {},
        dictating: () => false,
        setDictating: () => {},
        element: () => undefined,
        submit: () => Promise.resolve(),
      }}
    >
      <div class="flex gap-2">
        <For each={attachments()}>
          {(draft) => (
            <AttachmentProvider value={draft}>
              <Attachment.Root class="px-2 py-1 border border-base rounded-md flex gap-1 items-center">
                <Attachment.Thumb class="text-[0.625rem] color-faint" />
                <Attachment.Name class="text-[0.75rem] color-muted" />
                <Attachment.Remove class="color-faint" aria-label={`Remove ${draft.name}`}>
                  ×
                </Attachment.Remove>
              </Attachment.Root>
            </AttachmentProvider>
          )}
        </For>
      </div>
    </ComposerProvider>
  )
}

export const Chips: Story = {
  render: () => <Harness />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('diagram.png')).toBeVisible()
    await expect(c.getByText('PNG')).toBeVisible()
    await userEvent.click(c.getByRole('button', {name: 'Remove diagram.png'}))
    await waitFor(() => expect(c.queryByText('diagram.png')).toBeNull())
    await expect(c.getByText('notes.pdf')).toBeVisible()
  },
}
