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

const RAIL_AT = 'var(--rail-x)'
const ANCESTOR_SPINES =
  '[background-image:repeating-linear-gradient(to_right,var(--chat-border)_0_1px,transparent_1px_var(--optical-inset))] [background-size:calc(max(0px,(var(--depth)-2)*var(--optical-inset)))_100%] [background-repeat:no-repeat] [background-position:var(--optical-px)_0] rtl:[background-position:right_var(--optical-px)_top_0]'
const RAIL_SPINE = `before:content-empty before:absolute before:inset-block-0 before:start-[${RAIL_AT}] before:w-px before:[background-color:var(--chat-border)] before:pointer-events-none`
const RAIL_ELBOW =
  'data-[rail-end]:before:bottom-auto data-[rail-end]:before:h-[calc(50%+1px)] data-[rail-end]:before:w-[calc(var(--optical-inset)/2)] data-[rail-end]:before:bg-transparent data-[rail-end]:before:border-solid data-[rail-end]:before:border-s data-[rail-end]:before:border-b data-[rail-end]:before:border-base data-[rail-end]:before:rounded-es-xs'
const RAIL_ARM = `after:content-empty after:absolute after:top-1/2 after:start-[calc(${RAIL_AT}+1px)] after:w-[calc(var(--optical-inset)-1px)] after:h-px after:[background-color:var(--chat-border)] after:pointer-events-none`
const RAIL = `data-[depth]:[--rail-x:calc(var(--optical-px)+(var(--depth)-2)*var(--optical-inset))] [&[data-depth="1"]]:before:hidden [&[data-depth="1"]]:after:hidden ${ANCESTOR_SPINES} ${RAIL_SPINE} ${RAIL_ELBOW} ${RAIL_ARM}`
const ROW_STATES =
  'trans-bg motion-reduce:transition-none hover:bg-hover data-selected:bg-primary-soft data-selected:color-base data-selected:hover:bg-primary-soft active:bg-active data-selected:active:bg-active focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary focus-visible:-outline-offset-2'

const BRANCH_CONTENT =
  'grid grid-rows-1 data-closed:grid-rows-[0fr] [&:not([data-state=closed])]:anim-collapse-open data-closed:anim-collapse-closed data-closed:invisible data-closed:motion-safe:[transition:visibility_0s_linear_150ms]'

const TREE = 'flex flex-col optical-inset-4 svg:shrink-0'
const ROW = `relative flex items-center box-border pad-optical-2 data-[depth]:ps-[calc(var(--optical-px)+(var(--depth)-1)*var(--optical-inset))] ${RAIL} ${ROW_STATES}`
const BRANCH_CONTROL = `${ROW} cursor-pointer`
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
  return <Ark.Branch {...rest} class={local.class} />
}

function BranchControl(props: ComponentProps<typeof NativeBranchControl>) {
  const [local, rest] = splitProps(props, ['class'])
  const railEnd = useRailEnd()
  return <NativeBranchControl {...rest} data-rail-end={railEnd()} class={cn(BRANCH_CONTROL, local.class)} />
}

function BranchContent(props: ComponentProps<typeof Ark.BranchContent>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.BranchContent {...rest} class={cn(BRANCH_CONTENT, local.class)}>
      <div class="min-h-0 overflow-hidden">{local.children}</div>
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
