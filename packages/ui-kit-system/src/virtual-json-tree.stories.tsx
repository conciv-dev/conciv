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

const JSON_TREE_PARTS =
  'flex flex-col [&_[data-part=branch]]:h-full [&_:is([data-part=branch-control],[data-part=item])]:flex [&_:is([data-part=branch-control],[data-part=item])]:items-center [&_:is([data-part=branch-control],[data-part=item])]:gap-[0.25rem] [&_:is([data-part=branch-control],[data-part=item])]:box-border [&_:is([data-part=branch-control],[data-part=item])]:h-full [&_:is([data-part=branch-control],[data-part=item])]:leading-[1rem] [&_:is([data-part=branch-control],[data-part=item])]:py-[0.125rem] [&_:is([data-part=branch-control],[data-part=item])]:pe-[0.25rem] [&_:is([data-part=branch-control],[data-part=item])]:ps-[calc((var(--depth)-1)*0.75rem)] [&_[data-part=branch-control]]:cursor-pointer [&_:is([data-part=branch-control],[data-part=item]):hover]:bg-hover [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:[outline:0.125rem_solid_var(--chat-accent)] [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:[outline-offset:-2px] [&_:is([data-part=branch-text],[data-part=item-text])]:flex-1 [&_:is([data-part=branch-text],[data-part=item-text])]:min-w-0 [&_:is([data-part=branch-text],[data-part=item-text])]:overflow-hidden [&_:is([data-part=branch-text],[data-part=item-text])]:text-ellipsis [&_:is([data-part=branch-text],[data-part=item-text])]:whitespace-nowrap [&_:is([data-part=branch-text],[data-part=item-text])]:[text-box:trim-both_cap_alphabetic] [&_:is([data-part=branch-text],[data-part=item-text])]:min-h-[1lh] [@supports(text-box:cap_alphabetic)]:[&_:is([data-part=branch-text],[data-part=item-text])]:py-[calc((1lh-1cap)/2)] [&_[data-part=branch-indicator]]:inline-flex [&_[data-part=branch-indicator]]:items-center [&_[data-part=branch-indicator]]:justify-center [&_[data-part=branch-indicator]]:shrink-0 [&_[data-part=branch-indicator]]:[transition:rotate_150ms_var(--chat-ease)] [&_[data-part=branch-indicator][data-state=open]]:rotate-90 [&_:is([data-kind=key],[data-kind=colon],[data-kind=preview-text])]:color-faint [&_[data-type=string]]:color-primary [&_:is([data-type=number],[data-type=boolean])]:color-success svg:size-[0.75rem] svg:shrink-0'

const SHELL = `font-mono text-xs max-h-[13.75rem] w-full bg-sunken border border-base rounded-sm overflow-auto p-1.5 color-muted ${JSON_TREE_PARTS}`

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
