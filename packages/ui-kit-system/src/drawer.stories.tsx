import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {For} from 'solid-js'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {Button} from './button.js'
import {Drawer} from './drawer.js'

const meta: Meta = {title: 'ui-kit-system/Drawer'}
export default meta
type Story = StoryObj

const FIELDS = [
  ['Name', 'POST /api/orders'],
  ['Status', '201'],
  ['Duration', '910 ms'],
  ['Session', 'ses_01HZX4'],
]

function RequestDetails() {
  return (
    <Drawer.Root>
      <Drawer.Trigger asChild={(triggerProps) => <Button {...triggerProps()}>Show request details</Button>} />
      <Drawer.Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content>
            <Drawer.Header>
              <Drawer.Title>Request details</Drawer.Title>
              <Drawer.CloseTrigger />
            </Drawer.Header>
            <dl class="mb-0 mt-3 gap-x-4 gap-y-1 grid grid-cols-[auto_1fr]">
              <For each={FIELDS}>
                {([name, value]) => (
                  <>
                    <dt class="text-chat-text-2">{name}</dt>
                    <dd class="m-0">{value}</dd>
                  </>
                )}
              </For>
            </dl>
          </Drawer.Content>
        </Drawer.Positioner>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

export const Bottom: Story = {
  render: () => <RequestDetails />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole('button', {name: 'Show request details'})

    await userEvent.click(trigger)
    const drawer = await page.findByRole('dialog', {name: 'Request details'})
    await expect(drawer).toBeVisible()
    await expect(within(drawer).getByRole('button', {name: 'Close'})).toBeVisible()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Request details'})).toBeNull())
    await expect(trigger).toHaveFocus()
  },
}
