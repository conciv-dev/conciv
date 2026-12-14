import {For, Show, createMemo, mergeProps, splitProps, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {TreeView, useTreeViewNodeContext} from '@ark-ui/solid/tree-view'
import {nativeFocusPart} from './native-focus.js'
import {JsonTreeView, useJsonTreeView} from '@ark-ui/solid/json-tree-view'
import {createVirtualizer} from '@tanstack/solid-virtual'
import {getAccessibleDescription, jsonNodeToElement, keyPathToKey} from '@zag-js/json-tree-utils'
import type {JsonNode, JsonNodeHastElement, JsonNodePreviewOptions} from '@zag-js/json-tree-utils'
import {cn} from './utils/cn.js'

const TreeItem = nativeFocusPart(TreeView.Item, 'div')
const TreeBranchControl = nativeFocusPart(TreeView.BranchControl, 'div')

const ROW_HEIGHT = 20
const OVERSCAN = 10
const SCOPE = {'data-scope': 'json-tree-view'}

const TREE_BOX = 'flex flex-col [&_[data-part=branch]]:h-full'
const ROW_BOX =
  '[&_:is([data-part=branch-control],[data-part=item])]:flex [&_:is([data-part=branch-control],[data-part=item])]:items-center [&_:is([data-part=branch-control],[data-part=item])]:gap-1 [&_:is([data-part=branch-control],[data-part=item])]:box-border [&_:is([data-part=branch-control],[data-part=item])]:h-full [&_:is([data-part=branch-control],[data-part=item])]:leading-4 [&_:is([data-part=branch-control],[data-part=item])]:py-0.5 [&_:is([data-part=branch-control],[data-part=item])]:pe-1 [&_:is([data-part=branch-control],[data-part=item])]:ps-[calc((var(--depth)-1)*.75rem)] [&_[data-part=branch-control]]:cursor-pointer'
const ROW_STATES =
  '[&_:is([data-part=branch-control],[data-part=item]):hover]:bg-hover [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:outline-2 [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:outline-solid [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:outline-primary [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:-outline-offset-2'
const ROW_TEXT =
  '[&_:is([data-part=branch-text],[data-part=item-text])]:flex-1 [&_:is([data-part=branch-text],[data-part=item-text])]:min-w-0 [&_:is([data-part=branch-text],[data-part=item-text])]:truncate [&_:is([data-part=branch-text],[data-part=item-text])]:[text-box:trim-both_cap_alphabetic] [&_:is([data-part=branch-text],[data-part=item-text])]:min-h-1lh supports-[text-box:cap_alphabetic]:[&_:is([data-part=branch-text],[data-part=item-text])]:py-[calc((1lh-1cap)/2)]'
const INDICATOR =
  '[&_[data-part=branch-indicator]]:inline-flex [&_[data-part=branch-indicator]]:items-center [&_[data-part=branch-indicator]]:justify-center [&_[data-part=branch-indicator]]:shrink-0 [&_[data-part=branch-indicator]]:[transition:rotate_150ms_var(--ease-out)] [&_[data-part=branch-indicator][data-state=open]]:rotate-90'
const VALUE_COLORS =
  '[&_:is([data-kind=key],[data-kind=colon],[data-kind=preview-text])]:color-faint [&_[data-type=string]]:color-primary [&_:is([data-type=number],[data-type=boolean])]:color-success'
const ICON = 'svg:size-3 svg:shrink-0'
const TREE = `${TREE_BOX} ${ROW_BOX} ${ROW_STATES} ${ROW_TEXT} ${INDICATOR} ${VALUE_COLORS} ${ICON}`

type JsonTreeOptions = Partial<JsonNodePreviewOptions>

export type VirtualJsonTreeProps = {
  data: unknown
  class?: string
  arrow?: JSX.Element
  defaultExpandedDepth?: number
  maxPreviewItems?: number
  collapseStringsAfterLength?: number
  groupArraysAfterLength?: number
}

function rowStyle(row: {size: number; start: number}): JSX.CSSProperties {
  return {
    position: 'absolute',
    'inset-block-start': '0',
    'inset-inline-start': '0',
    'inline-size': '100%',
    'block-size': `${row.size}px`,
    transform: `translateY(${row.start}px)`,
  }
}

function JsonValue(props: {element: JsonNodeHastElement}): JSX.Element {
  const asElement = () => (props.element.type === 'element' ? props.element : undefined)
  const asText = () => (props.element.type === 'text' ? props.element.value : undefined)
  return (
    <Show when={asElement()} fallback={<>{asText()}</>}>
      {(element) => (
        <Dynamic
          component={element().tagName}
          data-root={element().properties.root ? '' : undefined}
          data-type={element().properties.nodeType}
          data-kind={element().properties.kind}
        >
          <For each={element().children}>{(child) => <JsonValue element={child} />}</For>
        </Dynamic>
      )}
    </Show>
  )
}

function JsonLabel(props: {node: JsonNode; options: JsonTreeOptions}): JSX.Element {
  const key = () => keyPathToKey(props.node.keyPath, {excludeRoot: true})
  return (
    <>
      <Show when={key()}>
        {(text) => (
          <>
            <span data-kind="key" data-non-enumerable={props.node.isNonEnumerable ? '' : undefined}>
              {text()}
            </span>
            <span data-kind="colon">: </span>
          </>
        )}
      </Show>
      <JsonValue element={jsonNodeToElement(props.node, props.options)} />
    </>
  )
}

function JsonRow(props: {node: JsonNode; arrow?: JSX.Element; options: JsonTreeOptions}): JSX.Element {
  const nodeState = useTreeViewNodeContext()
  const description = () => getAccessibleDescription(props.node)
  return (
    <Show
      when={nodeState().isBranch}
      fallback={
        <TreeItem {...SCOPE} aria-label={description()}>
          <TreeView.ItemText {...SCOPE}>
            <JsonLabel node={props.node} options={props.options} />
          </TreeView.ItemText>
        </TreeItem>
      }
    >
      <TreeView.Branch {...SCOPE}>
        <TreeBranchControl {...SCOPE} aria-label={description()}>
          <Show when={props.arrow}>
            <TreeView.BranchIndicator {...SCOPE}>{props.arrow}</TreeView.BranchIndicator>
          </Show>
          <TreeView.BranchText {...SCOPE}>
            <JsonLabel node={props.node} options={props.options} />
          </TreeView.BranchText>
        </TreeBranchControl>
      </TreeView.Branch>
    </Show>
  )
}

export function VirtualJsonTree(props: VirtualJsonTreeProps): JSX.Element {
  const [local, treeProps] = splitProps(props, ['class', 'arrow'])
  let scrollBox: HTMLDivElement | undefined
  let scrollToRow: ((index: number) => void) | undefined
  const treeOptions = mergeProps(treeProps, {
    scrollToIndexFn: (details: {index: number}) => scrollToRow?.(details.index),
  })
  const tree = useJsonTreeView(treeOptions)
  const visibleNodes = createMemo(() => tree().getVisibleNodes())
  const rowCount = createMemo(() => visibleNodes().length)
  const options = createMemo<JsonTreeOptions>(() => ({
    maxPreviewItems: props.maxPreviewItems,
    collapseStringsAfterLength: props.collapseStringsAfterLength,
    groupArraysAfterLength: props.groupArraysAfterLength,
  }))
  const virtualizer = createVirtualizer({
    get count() {
      return rowCount()
    },
    getScrollElement: () => scrollBox ?? null,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
  })
  scrollToRow = (index) => virtualizer.scrollToIndex(index, {align: 'auto'})
  return (
    <JsonTreeView.RootProvider value={tree}>
      <TreeView.Tree
        {...SCOPE}
        ref={(element: HTMLDivElement) => {
          scrollBox = element
        }}
        class={cn(TREE, local.class)}
        data-agent-hidden=""
      >
        <div role="presentation" style={{position: 'relative', 'min-block-size': `${virtualizer.getTotalSize()}px`}}>
          <For each={virtualizer.getVirtualItems()}>
            {(row) => (
              <Show when={visibleNodes()[row.index]}>
                {(visible) => {
                  const node = createMemo(() => visible().node)
                  const indexPath = createMemo(() => visible().indexPath, undefined, {
                    equals: (previous, next) => previous.join() === next.join(),
                  })
                  return (
                    <div role="presentation" style={rowStyle(row)}>
                      <TreeView.NodeProvider node={node()} indexPath={indexPath()}>
                        <JsonRow node={node()} arrow={local.arrow} options={options()} />
                      </TreeView.NodeProvider>
                    </div>
                  )
                }}
              </Show>
            )}
          </For>
        </div>
      </TreeView.Tree>
    </JsonTreeView.RootProvider>
  )
}
