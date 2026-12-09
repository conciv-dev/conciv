import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {HoverCard, HoverCardGroup} from './hover-card.js'

const meta: Meta<typeof HoverCard> = {title: 'ui-kit-system/HoverCard', component: HoverCard}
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

const GROUP_CARDS: Record<string, string> = {
  tests: 'Tests pass',
  record: 'Recording the page. Stop it from the toolbar when you are done.',
  inspect: 'The agent can inspect conciv',
}

export const Group: Story = {
  render: () => (
    <HoverCardGroup.Root label="Status">
      <div class="flex gap-2">
        <HoverCardGroup.Trigger value="tests" class="px-2 py-1 rounded-chat-sm hover:bg-chat-fill-strong">
          Tests
        </HoverCardGroup.Trigger>
        <HoverCardGroup.Trigger value="record" class="px-2 py-1 rounded-chat-sm hover:bg-chat-fill-strong">
          Recording
        </HoverCardGroup.Trigger>
        <HoverCardGroup.Trigger value="inspect" class="px-2 py-1 rounded-chat-sm hover:bg-chat-fill-strong">
          Inspect
        </HoverCardGroup.Trigger>
      </div>
      <HoverCardGroup.Content class="p-3 max-w-64">{(value) => <p>{GROUP_CARDS[value]}</p>}</HoverCardGroup.Content>
    </HoverCardGroup.Root>
  ),
}
