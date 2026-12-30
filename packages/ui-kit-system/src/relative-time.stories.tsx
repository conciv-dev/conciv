import {RelativeTime} from './relative-time.js'
import {expect, waitFor, within} from 'storybook/test'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'

const meta: Meta<typeof RelativeTime> = {
  title: 'ui-kit-system/RelativeTime',
  component: RelativeTime,
  args: {value: new Date()},
}
export default meta
type Story = StoryObj<typeof RelativeTime>

const ago = (ms: number): Date => new Date(Date.now() - ms)

export const HoursAgo: Story = {
  render: () => <RelativeTime value={ago(2 * 60 * 60 * 1000)} />,
  play: async ({canvasElement}) => {
    await waitFor(() => expect(within(canvasElement).getByText(/ago|hr|hour/i)).toBeInTheDocument())
  },
}

export const JustNow: Story = {
  render: () => <RelativeTime value={ago(-500)} />,
  play: async ({canvasElement}) => {
    await waitFor(() => expect(within(canvasElement).getByText(/now/i)).toBeInTheDocument())
    expect(within(canvasElement).queryByText(/\bin\b/)).toBeNull()
  },
}
