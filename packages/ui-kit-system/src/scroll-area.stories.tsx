import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {For} from 'solid-js'
import {ScrollArea} from './scroll-area.js'

const meta: Meta<typeof ScrollArea.Root> = {title: 'ui-kit-system/ScrollArea', component: ScrollArea.Root}
export default meta
type Story = StoryObj<typeof ScrollArea.Root>

export const Default: Story = {
  render: () => (
    <ScrollArea.Root class="border border-chat-line rounded-chat-surface-md bg-chat-sunken h-40 w-64">
      <ScrollArea.Viewport
        class="p-3 h-full w-full focus-visible:outline-focus focus-visible:-outline-offset-2"
        role="region"
        aria-label="Lines"
        tabIndex={0}
      >
        <ScrollArea.Content>
          <For each={Array.from({length: 40}, (_, i) => i + 1)}>
            {(n) => <div class="text-[0.75rem] text-chat-text-2 font-chat-mono py-0.5">Line {n}</div>}
          </For>
        </ScrollArea.Content>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar>
        <ScrollArea.Thumb />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  ),
}
