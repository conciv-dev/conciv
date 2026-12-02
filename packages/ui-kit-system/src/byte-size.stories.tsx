import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within} from 'storybook/test'
import {ByteSize} from './byte-size.js'

const meta: Meta<typeof ByteSize> = {title: 'ui-kit-system/ByteSize', component: ByteSize}
export default meta
type Story = StoryObj<typeof ByteSize>

export const Kilobytes: Story = {
  args: {value: 1500},
  play: async ({canvasElement}) => {
    await expect(within(canvasElement).getByText(/^1\.5\s?kB$/)).toBeVisible()
  },
}
