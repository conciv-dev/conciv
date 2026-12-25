import {For, Show, createMemo, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {TreeView, createTreeCollection, createVirtualTreeRows, useTreeView} from './tree-view.js'

type Layer = {
  value: string
  label: string
  kind: 'frame' | 'group' | 'text' | 'image'
  children?: Layer[]
}

const meta: Meta = {
  title: 'ui-kit-system/TreeView',
}
export default meta
type Story = StoryObj

const SHELL = 'max-h-56 w-sm bg-sunken border border-base rounded-sm overflow-auto p-1.5 text-xs color-muted'
const KIND = 'shrink-0 color-faint'
const LEAF_KINDS = ['text', 'image', 'group'] as const

function leaves(parent: string, label: string, count: number): Layer[] {
  return Array.from({length: count}, (_, index) => ({
    value: `${parent}/${index}`,
    label: `${label} child ${index + 1}`,
    kind: LEAF_KINDS[index % LEAF_KINDS.length] ?? 'group',
  }))
}

function scene(): Layer[] {
  return Array.from({length: 4}, (_, index) => {
    const value = `frame-${index + 1}`
    const label = `Frame ${index + 1}`
    return {
      value,
      label,
      kind: 'frame',
      children: [
        ...leaves(value, label, 20),
        {
          value: `${value}/nested`,
          label: `${label} nested group`,
          kind: 'group',
          children: leaves(`${value}/nested`, `${label} nested`, 20),
        },
      ],
    }
  })
}

function LayerRow(props: {layer: Layer}): JSX.Element {
  return (
    <span class="flex gap-1 min-w-0 items-center">
      <span class={KIND}>{props.layer.kind}</span>
      <span class="truncate">{props.layer.label}</span>
    </span>
  )
}

function Layers(): JSX.Element {
  let scrollToRow: ((index: number) => void) | undefined
  const collection = createTreeCollection<Layer>({
    rootNode: {value: 'scene', label: 'Scene', kind: 'frame', children: scene()},
  })
  const tree = useTreeView(() => ({
    collection,
    defaultExpandedValue: ['frame-1'],
    translations: {treeLabel: 'Layers'},
    scrollToIndexFn: (details: {index: number}) => scrollToRow?.(details.index),
  }))
  const visibleNodes = createMemo(() => tree().getVisibleNodes())
  const virtual = createVirtualTreeRows(() => visibleNodes().length)
  scrollToRow = virtual.scrollToIndex

  return (
    <TreeView.RootProvider value={tree}>
      <TreeView.Tree ref={virtual.setScroller} class={SHELL}>
        <div role="presentation" style={{position: 'relative', 'min-block-size': `${virtual.totalSize()}px`}}>
          <For each={virtual.rows()}>
            {(item) => (
              <Show when={visibleNodes()[item.index]}>
                {(visible) => (
                  <div role="presentation" style={item.style}>
                    <TreeView.NodeProvider node={visible().node} indexPath={visible().indexPath}>
                      <TreeView.NodeContext>
                        {(state) => (
                          <Show
                            when={state().isBranch}
                            fallback={
                              <TreeView.Item>
                                <TreeView.ItemText>
                                  <LayerRow layer={visible().node} />
                                </TreeView.ItemText>
                              </TreeView.Item>
                            }
                          >
                            <TreeView.Branch>
                              <TreeView.BranchControl>
                                <TreeView.BranchIndicator>
                                  <ChevronRight aria-hidden="true" />
                                </TreeView.BranchIndicator>
                                <TreeView.BranchText>
                                  <LayerRow layer={visible().node} />
                                </TreeView.BranchText>
                              </TreeView.BranchControl>
                            </TreeView.Branch>
                          </Show>
                        )}
                      </TreeView.NodeContext>
                    </TreeView.NodeProvider>
                  </div>
                )}
              </Show>
            )}
          </For>
        </div>
      </TreeView.Tree>
    </TreeView.RootProvider>
  )
}

export const LayerTree: Story = {
  render: () => <Layers />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('tree', {name: 'Layers'})).toBeVisible()
    await expect(canvas.getByRole('treeitem', {name: 'text Frame 1 child 1'})).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'frame Frame 1'}))
    await waitFor(() => expect(canvas.getByRole('button', {name: 'frame Frame 2'})).toBeVisible())
    await userEvent.click(canvas.getByRole('button', {name: 'frame Frame 2'}))
    await waitFor(() => expect(canvas.getByRole('treeitem', {name: 'text Frame 2 child 1'})).toBeVisible())
  },
}
