import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {Progress} from './progress.js'

const meta: Meta<typeof Progress.Root> = {title: 'ui-kit-system/Progress', component: Progress.Root}
export default meta
type Story = StoryObj<typeof Progress.Root>

export const Circle: Story = {
  render: () => (
    <Progress.Root value={25} class="block progress-circle-md" aria-label="Working">
      <Progress.Circle class="origin-center anim-compact">
        <Progress.CircleTrack class="[stroke:var(--chat-border-strong)]" />
        <Progress.CircleRange class="stroke-primary stroke-cap-round" />
      </Progress.Circle>
    </Progress.Root>
  ),
}

export const Bar: Story = {
  render: () => (
    <Progress.Root value={60} class="flex flex-col gap-1 w-64">
      <Progress.Label class="text-sm color-muted">Uploading</Progress.Label>
      <Progress.Track class="rounded-pill bg-hover h-2 overflow-hidden">
        <Progress.Range class="bg-primary h-full" />
      </Progress.Track>
    </Progress.Root>
  ),
}
