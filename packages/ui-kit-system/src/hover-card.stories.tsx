import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {HoverCard} from './hover-card.js'

const meta: Meta<typeof HoverCard> = {title: 'ui-kit-system/HoverCard', tags: ['visual'], component: HoverCard}
export default meta
type Story = StoryObj<typeof HoverCard>

export const Default: Story = {
  render: () => (
    <HoverCard
      label="Context usage"
      trigger={<span class="text-chat-accent-link underline cursor-pointer">Hover me</span>}
    >
      <div class="p-3">
        <div class="text-chat-text-hi font-medium">Context usage</div>
        <div class="mt-1 text-chat-text-2">42% of the window used this turn.</div>
      </div>
    </HoverCard>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const trigger = c.getByText('Hover me')
    await expect(trigger).toBeVisible()
    await userEvent.hover(trigger)
    await waitFor(() => expect(c.getByText(/42% of the window/)).toBeVisible())
  },
}
