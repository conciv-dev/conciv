import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import * as TokenBlocks from './token-blocks.js'

const meta: Meta = {title: 'Foundations/Token blocks'}
export default meta
type Story = StoryObj

export const Colors: Story = {render: () => <TokenBlocks.Colors />}
export const Radius: Story = {render: () => <TokenBlocks.Radius />}
export const Shadows: Story = {render: () => <TokenBlocks.Shadows />}
export const Fonts: Story = {render: () => <TokenBlocks.Fonts />}
export const FontSizes: Story = {render: () => <TokenBlocks.FontSizes />}
export const Easing: Story = {render: () => <TokenBlocks.Easing />}
export const Durations: Story = {render: () => <TokenBlocks.Durations />}
