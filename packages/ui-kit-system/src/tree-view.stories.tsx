import {For, Show, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {Dynamic} from 'solid-js/web'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import Frame from 'lucide-solid/icons/frame'
import Group from 'lucide-solid/icons/group'
import ImageIcon from 'lucide-solid/icons/image'
import Type from 'lucide-solid/icons/type'
import {TreeView, createTreeCollection, useTreeView} from './tree-view.js'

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

const SHELL = 'max-h-56 w-sm bg-sunken border border-base rounded-sm overflow-auto p-1.5 text-sm color-base'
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

function Nodes(props: {layers: Layer[]; path: number[]}): JSX.Element {
  return (
    <For each={props.layers}>
      {(layer, index) => (
        <TreeView.NodeProvider node={layer} indexPath={[...props.path, index()]}>
          <Show
            when={layer.children}
            fallback={
              <TreeView.Item>
                <KindIcon layer={layer} />
                <TreeView.ItemText>{layer.label}</TreeView.ItemText>
              </TreeView.Item>
            }
          >
            {(children) => (
              <TreeView.Branch>
                <TreeView.BranchControl>
                  <TreeView.BranchIndicator>
                    <ChevronRight aria-hidden="true" />
                  </TreeView.BranchIndicator>
                  <KindIcon layer={layer} />
                  <TreeView.BranchText>{layer.label}</TreeView.BranchText>
                </TreeView.BranchControl>
                <TreeView.BranchContent>
                  <Nodes layers={children()} path={[...props.path, index()]} />
                </TreeView.BranchContent>
              </TreeView.Branch>
            )}
          </Show>
        </TreeView.NodeProvider>
      )}
    </For>
  )
}

function Layers(): JSX.Element {
  const layers = scene()
  const collection = createTreeCollection<Layer>({
    rootNode: {value: 'scene', label: 'Scene', kind: 'frame', children: layers},
  })
  const tree = useTreeView<Layer>({
    collection,
    defaultExpandedValue: ['frame-1'],
    translations: {treeLabel: 'Layers'},
  })

  return (
    <TreeView.RootProvider value={tree}>
      <TreeView.Tree class={SHELL}>
        <Nodes layers={layers} path={[]} />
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
