import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, waitFor, within} from 'storybook/test'
import {RelativeTime} from './relative-time.js'

const meta: Meta<typeof RelativeTime> = {title: 'ui-kit-system/RelativeTime', tags: ['visual'], component: RelativeTime}
export default meta
type Story = StoryObj<typeof RelativeTime>

const ago = (ms: number): Date => new Date(Date.now() - ms)

export const HoursAgo: Story = {
  args: {value: ago(2 * 60 * 60 * 1000)},
  play: async ({canvasElement}) => {
    await waitFor(() => expect(within(canvasElement).getByText(/ago|hr|hour/i)).toBeInTheDocument())
  },
}

export const JustNow: Story = {
  tags: ['!visual'],
  args: {value: ago(-500)},
  play: async ({canvasElement}) => {
    await waitFor(() => expect(within(canvasElement).getByText(/now/i)).toBeInTheDocument())
    expect(within(canvasElement).queryByText(/\bin\b/)).toBeNull()
  },
}
