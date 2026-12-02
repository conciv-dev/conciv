import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within} from 'storybook/test'
import {DateTime} from './date-time.js'

const meta: Meta<typeof DateTime> = {title: 'ui-kit-system/DateTime', component: DateTime}
export default meta
type Story = StoryObj<typeof DateTime>

const VALUE = new Date(2026, 11, 2, 14, 5, 9, 123)

export const Precision: Story = {
  render: () => (
    <div class="flex flex-col gap-1">
      <DateTime value={VALUE} />
      <DateTime value={VALUE} milliseconds />
    </div>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText(/^Dec 2, 2026, 14:05:09$/)).toBeVisible()
    await expect(canvas.getByText(/^Dec 2, 2026, 14:05:09\.123$/)).toBeVisible()
  },
}
