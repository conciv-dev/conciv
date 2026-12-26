import {createMemo, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {OpaqueUi} from '../frontend-app-api.js'
import {ui} from './ui'

type Layer = {readonly id: string; readonly label: string; readonly kind: string}

const SHELL = 'max-h-56 w-sm bg-sunken border border-base rounded-sm p-1.5 text-xs color-muted'

const LEAF_KINDS = ['text', 'image', 'group'] as const

const FRAMES = 4

const LEAVES = 20

function leaves(parent: string, label: string): Layer[] {
  return Array.from({length: LEAVES}, (_, index) => ({
    id: `${parent}/${index}`,
    label: `${label} child ${index + 1}`,
    kind: LEAF_KINDS[index % LEAF_KINDS.length] ?? 'group',
  }))
}

function frames(): Layer[] {
  return Array.from({length: FRAMES}, (_, index) => ({
    id: `frame-${index + 1}`,
    label: `Frame ${index + 1}`,
    kind: 'frame',
  }))
}

function readKin(row: Layer): Layer[] {
  return row.kind === 'frame' ? leaves(row.id, row.label) : []
}

function line(row: Layer): JSX.Element {
  return (
    <span class="flex gap-1 min-w-0 w-full items-center">
      <span class="shrink-0 color-faint">{row.kind}</span>
      <span class="truncate">{row.label}</span>
    </span>
  )
}

function Layers(): JSX.Element {
  const internal = OpaqueUi.toInternal(ui)
  const rows = createMemo(frames)
  const [store, setStore] = createStore({hovered: '', expanded: [] as string[]})
  const selected = createMemo(() => (store.hovered === '' ? [] : [store.hovered]))

  return (
    <internal.TreeView
      label="Layers"
      class={SHELL}
      rows={rows()}
      readKey={(row) => row.id}
      readChildren={readKin}
      readText={(row) => row.label}
      expandedValue={store.expanded}
      onExpandedChange={(value) => setStore('expanded', value)}
      selectedValue={selected()}
      onRowEnter={(row) => setStore('hovered', row.id)}
      onRowLeave={() => setStore('hovered', '')}
    >
      {line}
    </internal.TreeView>
  )
}

function Selected(): JSX.Element {
  const internal = OpaqueUi.toInternal(ui)
  const rows = createMemo(frames)
  const [store, setStore] = createStore({selected: [] as string[]})
  const deep = 'frame-4/19'

  return (
    <div class="flex flex-col items-start gap-2">
      <ui.Button variant="neutral" onClick={() => setStore('selected', [deep])}>
        Select the last layer
      </ui.Button>
      <internal.TreeView
        label="Layers"
        class={SHELL}
        rows={rows()}
        readKey={(row) => row.id}
        readChildren={readKin}
        readText={(row) => row.label}
        expandedValue={rows().map((row) => row.id)}
        selectedValue={store.selected}
        onSelectionChange={(value) => setStore('selected', value)}
      >
        {line}
      </internal.TreeView>
    </div>
  )
}

export default {
  title: 'App/TreeView',
  id: 'app-tree-view',
}

export const Layered = {
  render: () => <Layers />,
  play: async ({canvasElement}: {canvasElement: HTMLElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('tree', {name: 'Layers'})).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'frame Frame 1'}))
    await waitFor(() => expect(canvas.getByRole('treeitem', {name: 'text Frame 1 child 1'})).toBeVisible())
  },
}

export const SelectedFromTheHost = {
  render: () => <Selected />,
  play: async ({canvasElement}: {canvasElement: HTMLElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('tree', {name: 'Layers'})).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'Select the last layer'}))
    await waitFor(() => expect(canvas.getByRole('treeitem', {name: 'image Frame 4 child 20'})).toBeVisible())
  },
}
