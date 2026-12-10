import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within} from 'storybook/test'
import Inbox from 'lucide-solid/icons/inbox'
import Search from 'lucide-solid/icons/search'
import Sparkles from 'lucide-solid/icons/sparkles'
import {Button} from './button.js'
import {Empty} from './empty.js'

const meta: Meta = {title: 'ui-kit-system/Empty', tags: ['visual']}
export default meta
type Story = StoryObj

export const IconWithActions: Story = {
  render: () => (
    <div class="flex flex-col h-80 w-120">
      <Empty.Root>
        <Empty.Header>
          <Empty.Media variant="icon">
            <Search />
          </Empty.Media>
          <Empty.Title>No logs match these filters</Empty.Title>
          <Empty.Description>Try a wider time range or fewer levels.</Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button variant="outline" size="sm">
            Clear filters
          </Button>
          <Button variant="ghost" size="sm">
            Show last 7 days
          </Button>
        </Empty.Content>
      </Empty.Root>
    </div>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('No logs match these filters')).toBeVisible()
    await expect(canvas.getByText('Try a wider time range or fewer levels.')).toBeVisible()
    await expect(canvas.getByRole('button', {name: 'Clear filters'})).toBeVisible()
    await expect(canvas.getByRole('button', {name: 'Show last 7 days'})).toBeVisible()
  },
}

export const DefaultMedia: Story = {
  render: () => (
    <div class="flex flex-col h-80 w-120">
      <Empty.Root>
        <Empty.Header>
          <Empty.Media variant="default">
            <Inbox class="text-chat-text-3 size-12" />
          </Empty.Media>
          <Empty.Title>Your inbox is empty</Empty.Title>
          <Empty.Description>Comments the agent leaves on the page land here.</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    </div>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Your inbox is empty')).toBeVisible()
    await expect(canvas.getByText('Comments the agent leaves on the page land here.')).toBeVisible()
  },
}

export const InChartFrame: Story = {
  render: () => (
    <div class="mx-auto max-w-120 w-full">
      <Empty.Root class="border border-chat-line rounded-chat-surface-md border-dashed h-40">
        <Empty.Header>
          <Empty.Media variant="icon">
            <Sparkles />
          </Empty.Media>
          <Empty.Title>No cost yet</Empty.Title>
          <Empty.Description>Nothing ran in the last 24 hours.</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    </div>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('No cost yet')).toBeVisible()
    await expect(canvas.getByText('Nothing ran in the last 24 hours.')).toBeVisible()
  },
}
