import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {Progress} from './progress.js'
import {STORY_NOTE} from './story.fixtures.js'

const meta: Meta<typeof Progress.Root> = {title: 'ui-kit-system/Progress', component: Progress.Root}
export default meta
type Story = StoryObj<typeof Progress.Root>

export const Circle: Story = {
  render: () => (
    <Progress.Root value={25} class="block [--size:1.375rem] [--thickness:0.15625rem]" aria-label="Working">
      <Progress.Circle class="origin-center animate-spin animate-duration-850 motion-reduce:animate-none">
        <Progress.CircleTrack class="[stroke:var(--chat-border-strong)]" />
        <Progress.CircleRange class="stroke-primary stroke-cap-round" />
      </Progress.Circle>
    </Progress.Root>
  ),
}

export const Bar: Story = {
  render: () => (
    <Progress.Root value={60} class="flex flex-col gap-1 w-64">
      <Progress.Label class={STORY_NOTE}>Uploading</Progress.Label>
      <Progress.Track class="rounded-pill bg-hover h-2 overflow-hidden">
        <Progress.Range class="bg-primary h-full" />
      </Progress.Track>
    </Progress.Root>
  ),
}
