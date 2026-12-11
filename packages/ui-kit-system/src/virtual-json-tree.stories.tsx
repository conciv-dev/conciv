import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {VirtualJsonTree} from './virtual-json-tree.js'

const meta: Meta<typeof VirtualJsonTree> = {
  title: 'ui-kit-system/VirtualJsonTree',
  component: VirtualJsonTree,
}
export default meta
type Story = StoryObj<typeof VirtualJsonTree>

const SHELL =
  'font-mono text-xs max-h-[13.75rem] w-full bg-sunken border border-base rounded-sm overflow-auto p-1.5 color-muted flex flex-col [&_:is([data-part=branch-control],[data-part=item])]:flex [&_:is([data-part=branch-control],[data-part=item])]:items-center [&_:is([data-part=branch-control],[data-part=item])]:gap-1 [&_:is([data-part=branch-control],[data-part=item])]:ps-[calc((var(--depth)-1)*0.75rem)] [&_[data-part=branch-indicator][data-state=open]]:rotate-90 svg:size-3'

const ROLES = ['button', 'link', 'textbox', 'heading', 'listitem']

function snapshot(): unknown {
  return {
    url: 'https://conciv.dev/pricing',
    title: 'Pricing',
    nodes: Array.from({length: 96}, (_, index) => ({
      ref: `e${index + 1}`,
      role: ROLES[index % ROLES.length],
      name: `Interactive element number ${index + 1} on the pricing page`,
      rect: {x: index * 7, y: index * 13, width: 240, height: 32},
      visible: index % 3 !== 0,
    })),
    warnings: [],
  }
}

function Demo() {
  return (
    <div class="w-100">
      <VirtualJsonTree
        data={snapshot()}
        defaultExpandedDepth={1}
        collapseStringsAfterLength={60}
        maxPreviewItems={5}
        groupArraysAfterLength={20}
        class={SHELL}
        arrow={<ChevronRight size={12} aria-hidden="true" />}
      />
    </div>
  )
}

export const PageSnapshot: Story = {
  render: () => <Demo />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const nodes = canvas.getByRole('button', {name: /^nodes:/})
    await expect(nodes).toBeVisible()
    await userEvent.click(nodes)
    await waitFor(() => expect(canvas.getByRole('button', {name: /^0: Object/})).toBeVisible())
  },
}
