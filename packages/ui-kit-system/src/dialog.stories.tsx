import {createSignal} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {Button} from './button.js'
import {Dialog} from './dialog.js'

const meta: Meta = {title: 'ui-kit-system/Dialog'}
export default meta
type Story = StoryObj

export const Default: Story = {
  render: () => {
    const [open, setOpen] = createSignal(false)
    return (
      <div>
        <Button onClick={() => setOpen(true)}>Open dialog</Button>
        <Dialog
          title="Discard draft?"
          open={open()}
          onOpenChange={setOpen}
          dismissable
          footer={
            <div class="flex gap-2 justify-end">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Keep editing
              </Button>
              <Button variant="danger" onClick={() => setOpen(false)}>
                Discard
              </Button>
            </div>
          }
        >
          <p class="text-[0.8125rem] text-chat-text-2 m-0">The unsent message and its attachments will be removed.</p>
        </Dialog>
      </div>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button', {name: 'Open dialog'}))
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() => expect(page.getByRole('dialog', {name: 'Discard draft?'})).toBeVisible())
    await userEvent.click(page.getByRole('button', {name: 'Keep editing'}))
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Discard draft?'})).toBeNull())
  },
}
