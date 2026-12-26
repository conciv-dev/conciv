import {For, Show, createMemo, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {Dynamic} from 'solid-js/web'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import Frame from 'lucide-solid/icons/frame'
import Group from 'lucide-solid/icons/group'
import ImageIcon from 'lucide-solid/icons/image'
import Type from 'lucide-solid/icons/type'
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

const SHELL = 'max-h-56 w-sm bg-sunken border border-base rounded-sm overflow-auto p-1.5 text-xs color-base'
const KIND = 'shrink-0 color-faint'
const KIND_ICON = {frame: Frame, group: Group, image: ImageIcon, text: Type}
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

function KindIcon(props: {layer: Layer}): JSX.Element {
  return (
    <Dynamic
      component={KIND_ICON[props.layer.kind]}
      class={KIND}
      role="img"
      aria-label={props.layer.kind}
      stroke-width={1.5}
    />
  )
}

function Layers(): JSX.Element {
  let scrollToRow: ((index: number) => void) | undefined
  const collection = createTreeCollection<Layer>({
    rootNode: {value: 'scene', label: 'Scene', kind: 'frame', children: scene()},
  })
  const tree = useTreeView<Layer>({
    collection,
    defaultExpandedValue: ['frame-1'],
    translations: {treeLabel: 'Layers'},
    scrollToIndexFn: (details) => scrollToRow?.(details.index),
  })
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
                  <div role="presentation" ref={item.measure} style={item.style}>
                    <TreeView.NodeProvider node={visible().node} indexPath={visible().indexPath}>
                      <TreeView.NodeContext>
                        {(state) => (
                          <Show
                            when={state().isBranch}
                            fallback={
                              <TreeView.Item>
                                <KindIcon layer={visible().node} />
                                <TreeView.ItemText>{visible().node.label}</TreeView.ItemText>
                              </TreeView.Item>
                            }
                          >
                            <TreeView.Branch>
                              <TreeView.BranchControl>
                                <TreeView.BranchIndicator>
                                  <ChevronRight aria-hidden="true" />
                                </TreeView.BranchIndicator>
                                <KindIcon layer={visible().node} />
                                <TreeView.BranchText>{visible().node.label}</TreeView.BranchText>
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
