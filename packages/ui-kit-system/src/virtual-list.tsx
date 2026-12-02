import {Show, createMemo, onMount, type JSX} from 'solid-js'
import {Key} from '@solid-primitives/keyed'
import {
  createVirtualizer,
  observeElementRect,
  type Rect,
  type VirtualItem,
  type Virtualizer,
} from '@tanstack/solid-virtual'

export type VirtualListProps<Row> = {
  rows: readonly Row[]
  readSize: (row: Row) => number
  readKey: (row: Row) => string
  children: (row: () => Row, index: () => number) => JSX.Element
  more?: boolean
  moreRow?: JSX.Element
  moreRowSize?: number
  onReachMore?: () => Promise<unknown> | undefined
  onScroller?: (scrollToRow: (index: number) => void) => void
  class?: string
}

const OVERSCAN = 6

function observeViewport<Scroller extends Element>(
  instance: Virtualizer<Scroller, Element>,
  report: (rect: Rect) => void,
): (() => void) | undefined {
  const stopDeferred = observeElementRect(instance, report)
  const element = instance.scrollElement
  const Observer = instance.targetWindow?.ResizeObserver
  if (element === null || Observer === undefined) return stopDeferred
  const observer = new Observer(() => {
    if ((instance.scrollRect?.height ?? 0) > 0) return
    report({width: element.clientWidth, height: element.clientHeight})
  })
  observer.observe(element)
  return () => {
    stopDeferred?.()
    observer.disconnect()
  }
}

export function VirtualList<Row>(props: VirtualListProps<Row>): JSX.Element {
  let scroller: HTMLDivElement | undefined
  const moreIndex = () => props.rows.length
  const virtualizer = createVirtualizer({
    get count() {
      return props.more ? props.rows.length + 1 : props.rows.length
    },
    get getItemKey() {
      const rows = props.rows
      return (index: number) => {
        const row = rows[index]
        return row === undefined ? 'more' : props.readKey(row)
      }
    },
    getScrollElement: () => (scroller?.ownerDocument.defaultView ? scroller : null),
    observeElementRect: observeViewport,
    get estimateSize() {
      const rows = props.rows
      return (index: number) => {
        const row = rows[index]
        return row === undefined ? (props.moreRowSize ?? 0) : props.readSize(row)
      }
    },
    overscan: OVERSCAN,
    useAnimationFrameWithResizeObserver: true,
    onChange: () => reachMore(),
  })
  const reachMore = (): void => {
    const last = virtualizer.getVirtualItems().at(-1)
    if (!props.more || last === undefined || last.index < moreIndex()) return
    void props.onReachMore?.()?.then(reachMore)
  }
  const items = createMemo(() => virtualizer.getVirtualItems().map(({key, index, start}) => ({key, index, start})))
  const readRow = (key: VirtualItem['key'], index: number): Row | undefined => {
    const row = props.rows[index]
    if (row !== undefined && props.readKey(row) === key) return row
    return props.rows.find((candidate) => props.readKey(candidate) === key)
  }
  onMount(() => props.onScroller?.((index) => virtualizer.scrollToIndex(index, {align: 'auto'})))
  return (
    <div
      ref={(element) => {
        scroller = element
      }}
      class={props.class}
    >
      <div role="presentation" style={{position: 'relative', 'block-size': `${virtualizer.getTotalSize()}px`}}>
        <Key each={items()} by={(item) => item.key}>
          {(item) => {
            const key = item().key
            return (
              <div
                role="presentation"
                data-index={item().index}
                ref={(element) => queueMicrotask(() => virtualizer.measureElement(element))}
                style={{
                  position: 'absolute',
                  'inset-block-start': '0',
                  'inset-inline-start': '0',
                  'inline-size': '100%',
                  transform: `translateY(${item().start}px)`,
                }}
              >
                <Show when={readRow(key, item().index)} fallback={props.moreRow}>
                  {(row) => props.children(row, () => item().index)}
                </Show>
              </div>
            )
          }}
        </Key>
      </div>
    </div>
  )
}
