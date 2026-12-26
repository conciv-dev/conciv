import {createMemo, onMount, splitProps, type Accessor, type ComponentProps, type JSX} from 'solid-js'
import {
  TreeView as Ark,
  useTreeViewContext,
  useTreeViewNodeContext,
  type TreeNode,
  type TreeViewExpandedChangeDetails,
  type TreeViewRootProps,
  type TreeViewSelectionChangeDetails,
  type UseTreeViewProps,
  type UseTreeViewReturn,
} from '@ark-ui/solid/tree-view'
import * as treeView from '@zag-js/tree-view'
import {createVirtualizer} from '@tanstack/solid-virtual'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {cn} from './utils/cn.js'

const AGENT = {actions: ['expand', 'collapse', 'select', 'deselect'], closed: true} as const

const ESTIMATED_ROW_HEIGHT = 24
const OVERSCAN = 10

const RAIL_SPINE =
  'before:content-empty before:absolute before:top-0 before:bottom-[calc(-1*var(--spacing))] before:start-[calc((var(--depth)_-_1)*var(--optical-inset)_+_var(--optical-inset)/2)] before:w-px before:[background-color:var(--chat-border-strong)] before:pointer-events-none [&[data-depth="1"]]:before:hidden'
const RAIL_ELBOW =
  'data-[rail-end]:before:bottom-auto data-[rail-end]:before:h-[var(--rail-at)] data-[rail-end]:before:w-[calc(var(--optical-inset)/2)] data-[rail-end]:before:bg-transparent data-[rail-end]:before:border-solid data-[rail-end]:before:border-s data-[rail-end]:before:border-b data-[rail-end]:before:[border-color:var(--chat-border-strong)] data-[rail-end]:before:rounded-es-xs'
const RAIL_TICK =
  'after:content-empty after:absolute after:top-1/2 after:start-[calc((var(--depth)_-_1)*var(--optical-inset)_+_var(--optical-inset)/2_+_1px)] after:w-[calc(var(--optical-inset)/2_-_1px)] after:h-px after:[background-color:var(--chat-border-strong)] after:pointer-events-none [&[data-depth="1"]]:after:hidden'

const ROW_STATES =
  'trans-bg motion-reduce:transition-none hover:bg-hover data-selected:bg-primary-soft data-selected:color-base data-selected:hover:bg-primary-soft active:bg-active data-selected:active:bg-active focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary focus-visible:-outline-offset-2'

const TREE = 'flex flex-col gap-1 optical-inset-4 [--rail-at:calc((1lh_+_1em)/2_+_1px)] svg:shrink-0'
const BRANCH = `relative flex flex-col gap-1 ${RAIL_SPINE} ${RAIL_ELBOW}`
const BRANCH_CONTENT =
  'grid grid-rows-1 data-closed:grid-rows-[0fr] [&:not([data-state=closed])]:anim-collapse-open data-closed:anim-collapse-closed data-closed:invisible data-closed:motion-safe:[transition:visibility_0s_linear_150ms]'
const LINE = `relative flex items-center box-border pad-optical-2 data-[depth]:ps-[calc(var(--depth)*var(--optical-inset))] ${RAIL_TICK} ${ROW_STATES}`
const ROW = `${LINE} ${RAIL_SPINE} ${RAIL_ELBOW}`
const BRANCH_CONTROL = `${LINE} cursor-pointer`
const TEXT = 'flex-1 min-w-0 truncate min-h-[1lh]'
const INDICATOR =
  'inline-flex items-center justify-center shrink-0 transition-transform duration-150 ease-out motion-reduce:transition-none data-open:rotate-90'

const NativeItem = nativeFocusPart(Ark.Item, 'div')
const NativeBranchControl = nativeFocusPart(Ark.BranchControl, 'div')

function useRailEnd(): Accessor<string | undefined> {
  const tree = useTreeViewContext()
  const node = useTreeViewNodeContext()
  return createMemo(() => (tree().collection.getNextSibling(node().indexPath) === undefined ? '' : undefined))
}

function Tree(props: ComponentProps<typeof Ark.Tree>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Tree {...rest} class={cn(TREE, local.class)} />
}

function Branch(props: ComponentProps<typeof Ark.Branch>) {
  const [local, rest] = splitProps(props, ['class'])
  const railEnd = useRailEnd()
  return <Ark.Branch {...rest} data-rail-end={railEnd()} class={cn(BRANCH, local.class)} />
}

function BranchControl(props: ComponentProps<typeof NativeBranchControl>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeBranchControl {...rest} class={cn(BRANCH_CONTROL, local.class)} />
}

function BranchContent(props: ComponentProps<typeof Ark.BranchContent>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.BranchContent {...rest} class={cn(BRANCH_CONTENT, local.class)}>
      <div class="flex flex-col gap-1 min-h-0 overflow-hidden">{local.children}</div>
    </Ark.BranchContent>
  )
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
  const railEnd = useRailEnd()
  return <NativeItem {...rest} data-rail-end={railEnd()} class={cn(ROW, local.class)} />
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={cn(TEXT, local.class)} />
}

export type TreeViewProps<Node extends TreeNode> = Omit<
  UseTreeViewProps<Node>,
  'onExpandedChange' | 'onSelectionChange'
> & {
  onExpandedChange?: (details: TreeViewExpandedChangeDetails<Node>, change: ChangeDetails) => void
  onSelectionChange?: (details: TreeViewSelectionChangeDetails<Node>, change: ChangeDetails) => void
}

export function useTreeView<Node extends TreeNode>(props: TreeViewProps<Node>): UseTreeViewReturn<Node> {
  const service = useMachine({machine: treeView, props, agent: AGENT})
  return createMemo(() => treeView.connect(service, service.normalize))
}

type RootProps<Node extends TreeNode> = Omit<TreeViewRootProps<Node>, 'onExpandedChange' | 'onSelectionChange'> &
  Pick<TreeViewProps<Node>, 'onExpandedChange' | 'onSelectionChange'>

function Root<Node extends TreeNode>(props: RootProps<Node> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, treeView.props)
  const api = useTreeView<Node>(machine)
  return <Ark.RootProvider value={api} {...rest} />
}

export const TreeView = {
  ...Ark,
  Root,
  Tree,
  Branch,
  BranchContent,
  BranchControl,
  BranchIndicator,
  BranchText,
  Item,
  ItemText,
}

export {createTreeCollection} from '@ark-ui/solid/tree-view'

export type VirtualTreeRow = {
  readonly index: number
  readonly style: JSX.CSSProperties
  readonly measure: (element: HTMLElement) => void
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
    estimateSize: () => rowSize() ?? ESTIMATED_ROW_HEIGHT,
    measureElement: (element: Element) => element.getBoundingClientRect().height,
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
        transform: `translateY(${row.start}px)`,
      },
      measure: (element: HTMLElement) => {
        element.dataset.index = String(row.index)
        onMount(() => virtualizer.measureElement(element))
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
