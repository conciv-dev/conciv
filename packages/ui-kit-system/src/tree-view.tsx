import {createMemo, splitProps, type Accessor, type ComponentProps, type JSX} from 'solid-js'
import {TreeView as Ark} from '@ark-ui/solid/tree-view'
import {createVirtualizer} from '@tanstack/solid-virtual'
import {nativeFocusPart} from './native-focus.js'
import {cn} from './utils/cn.js'

const ROW_HEIGHT = 20
const OVERSCAN = 10

const TREE = 'flex flex-col svg:shrink-0'
const BRANCH = 'h-full'
const ROW =
  'flex items-center gap-1 box-border h-full leading-4 py-0.5 pe-1 ps-[calc((var(--depth)-1)*.75rem)] hover:bg-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary focus-visible:-outline-offset-2'
const BRANCH_CONTROL = `${ROW} cursor-pointer`
const TEXT = 'flex-1 min-w-0 truncate text-cap-box'
const INDICATOR =
  'inline-flex items-center justify-center shrink-0 [transition:rotate_150ms_var(--ease-out)] data-open:rotate-90'

const NativeItem = nativeFocusPart(Ark.Item, 'div')
const NativeBranchControl = nativeFocusPart(Ark.BranchControl, 'div')

function Tree(props: ComponentProps<typeof Ark.Tree>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Tree {...rest} class={cn(TREE, local.class)} />
}

function Branch(props: ComponentProps<typeof Ark.Branch>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Branch {...rest} class={cn(BRANCH, local.class)} />
}

function BranchControl(props: ComponentProps<typeof NativeBranchControl>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeBranchControl {...rest} class={cn(BRANCH_CONTROL, local.class)} />
}

function BranchIndicator(props: ComponentProps<typeof Ark.BranchIndicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.BranchIndicator {...rest} class={cn(INDICATOR, local.class)} />
}

function BranchText(props: ComponentProps<typeof Ark.BranchText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.BranchText {...rest} class={cn(TEXT, local.class)} />
}

function Item(props: ComponentProps<typeof NativeItem>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeItem {...rest} class={cn(ROW, local.class)} />
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={cn(TEXT, local.class)} />
}

export const TreeView = {...Ark, Tree, Branch, BranchControl, BranchIndicator, BranchText, Item, ItemText}

export {createTreeCollection, useTreeView} from '@ark-ui/solid/tree-view'

export type VirtualTreeRow = {
  readonly index: number
  readonly style: JSX.CSSProperties
}

export type VirtualTreeRows = {
  readonly rows: Accessor<readonly VirtualTreeRow[]>
  readonly totalSize: Accessor<number>
  readonly setScroller: (element: HTMLElement) => void
  readonly scrollToIndex: (index: number) => void
}

export function createVirtualTreeRows(
  count: Accessor<number>,
  rowSize: Accessor<number | undefined> = () => undefined,
): VirtualTreeRows {
  let scroller: HTMLElement | undefined
  const virtualizer = createVirtualizer({
    get count() {
      return count()
    },
    getScrollElement: () => scroller ?? null,
    estimateSize: () => rowSize() ?? ROW_HEIGHT,
    overscan: OVERSCAN,
  })
  const rows = createMemo<readonly VirtualTreeRow[]>(() =>
    virtualizer.getVirtualItems().map((row) => ({
      index: row.index,
      style: {
        position: 'absolute',
        'inset-block-start': '0',
        'inset-inline-start': '0',
        'inline-size': '100%',
        'block-size': `${row.size}px`,
        transform: `translateY(${row.start}px)`,
      },
    })),
  )
  return {
    rows,
    totalSize: () => virtualizer.getTotalSize(),
    setScroller: (element) => {
      scroller = element
    },
    scrollToIndex: (index) => virtualizer.scrollToIndex(index, {align: 'auto'}),
  }
}
