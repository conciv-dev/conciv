import * as Primitive from 'fumadocs-core/toc'
import {type ComponentProps, useCallback, useMemo} from 'react'
import {cn} from 'cn'
import {useTOCItems} from './index'

export type TOCItemsProps = ComponentProps<'div'>

export function TOCItems({className, children, ...props}: TOCItemsProps) {
  const items = useTOCItems()

  return (
    <div className={cn('relative flex flex-col', className)} {...props}>
      {items.length > 0 && <ThumbTrack items={items} />}
      {children}
    </div>
  )
}

function readStep(item: Primitive.TOCItemType): number | undefined {
  return item['_step']
}

type Span = {x: number; top: number; bottom: number}

type ItemPosition = Span & {offset: number}

type ActiveRange = {start: number; end: number}

type Movement = ActiveRange & {isUp: boolean}

type TrackLayout = {d: string; width: number; height: number; positions: Map<string, ItemPosition>}

function findActiveRange(infos: Primitive.TOCItemInfo[], positions: Map<string, ItemPosition>): ActiveRange | null {
  let start = -1
  let end = -1
  for (const [index, info] of infos.entries()) {
    if (!info.active || !positions.has(info.original.url)) continue
    if (start === -1) start = index
    end = index
  }
  return start === -1 ? null : {start, end}
}

function movesUp(previous: Movement | null, range: ActiveRange): boolean {
  if (!previous) return false
  if (previous.start > range.start || previous.end > range.end) return true
  return previous.start === range.start && previous.end === range.end && previous.isUp
}

function anchorSpan(anchor: HTMLElement, depth: number): Span {
  const styles = getComputedStyle(anchor)
  return {
    x: getLineOffset(depth) + 0.5,
    top: anchor.offsetTop + parseFloat(styles.paddingTop),
    bottom: anchor.offsetTop + anchor.clientHeight - parseFloat(styles.paddingBottom),
  }
}

function measureTrack(items: Primitive.TOCItemType[], container: HTMLElement, segment: SVGPathElement): TrackLayout {
  const anchors = new Map<string | null, HTMLElement>()
  for (const anchor of container.getElementsByTagName('a')) anchors.set(anchor.getAttribute('href'), anchor)

  const layout: TrackLayout = {d: '', width: 0, height: 0, positions: new Map()}
  let length = 0
  let last: ItemPosition | null = null

  for (const item of items) {
    const anchor = anchors.get(item.url)
    if (!anchor) continue
    const span = anchorSpan(anchor, item.depth)
    if (last) {
      const curve = `C ${last.x} ${span.top - 4} ${span.x} ${last.bottom + 4} ${span.x} ${span.top}`
      layout.d += ` ${curve} L${span.x} ${span.bottom}`
      segment.setAttribute('d', `M${last.x} ${last.bottom} ${curve}`)
      length += segment.getTotalLength()
    } else {
      layout.d += `M${span.x} ${span.top} L${span.x} ${span.bottom}`
    }
    last = {...span, offset: length}
    layout.positions.set(item.url, last)
    length += span.bottom - span.top
    layout.width = Math.max(layout.width, span.x + 8)
    layout.height = Math.max(layout.height, span.bottom)
  }
  return layout
}

function placeSteps(
  items: Primitive.TOCItemType[],
  positions: Map<string, ItemPosition>,
  steps: HTMLCollectionOf<SVGGElement>,
) {
  const stepped = items.filter((item) => readStep(item) !== undefined)
  for (const [index, item] of stepped.entries()) {
    const position = positions.get(item.url)
    const group = steps[index]
    if (position && group)
      group.setAttribute('transform', `translate(${position.x}, ${(position.top + position.bottom) / 2})`)
  }
}

function ThumbTrack({items}: {items: Primitive.TOCItemType[]}) {
  const toc = Primitive.useTOC()
  const ref = useCallback(
    (track: HTMLDivElement) => {
      const container = track.parentElement
      const svg = track.querySelector('svg')
      const path = svg?.querySelector('path')
      const thumb = track.querySelector('div')
      if (!container || !svg || !path || !thumb) return
      const steps = svg.getElementsByTagName('g')
      const segment = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      let positions = new Map<string, ItemPosition>()
      let previous: Movement | null = null

      const update = (infos: Primitive.TOCItemInfo[]) => {
        const range = findActiveRange(infos, positions)
        if (!range) return
        const first = positions.get(infos[range.start]?.original.url ?? '')
        const last = positions.get(infos[range.end]?.original.url ?? '')
        if (!first || !last) return
        svg.style.clipPath = `polygon(0 ${first.top}px, 100% ${first.top}px, 100% ${last.bottom}px, 0 ${last.bottom}px)`
        const isUp = movesUp(previous, range)
        previous = {...range, isUp}
        thumb.style.offsetDistance = `${isUp ? first.offset : last.offset + last.bottom - last.top}px`
        const edge = infos[isUp ? range.start : range.end]
        thumb.style.opacity = edge && readStep(edge.original) !== undefined ? '0' : '1'
      }

      const observer = new ResizeObserver(() => {
        if (container.clientHeight === 0) return
        const layout = measureTrack(items, container, segment)
        positions = layout.positions
        placeSteps(items, positions, steps)
        path.setAttribute('d', layout.d)
        track.style.width = `${layout.width}px`
        track.style.height = `${layout.height}px`
        thumb.style.offsetPath = `path("${layout.d}")`
        update(toc.get())
      })

      observer.observe(container)
      toc.listen(update)
      return () => {
        observer.disconnect()
        toc.unlisten(update)
      }
    },
    [items, toc],
  )

  return (
    <div ref={ref} className="absolute top-0 inset-s-0 origin-center rtl:-scale-x-100">
      <svg className="absolute size-full [clip-path:polygon(0_0,100%_0,100%_0,0_0)] transition-[clip-path]">
        <path className="stroke-fd-primary" strokeWidth="1" fill="none" />
        {items.map(
          (item) =>
            readStep(item) !== undefined && (
              <g key={item.url}>
                <circle r="8" className="fill-fd-primary" />
                <text
                  textAnchor="middle"
                  alignmentBaseline="central"
                  dominantBaseline="middle"
                  className="fill-fd-primary-foreground font-medium text-xs leading-none font-mono rtl:-scale-x-100"
                >
                  {readStep(item)}
                </text>
              </g>
            ),
        )}
      </svg>
      <div className="absolute left-0 size-1 bg-fd-primary rounded-full opacity-0 transition-[opacity,offset-distance]" />
    </div>
  )
}

const BASE = 8

function getItemOffset(depth: number): number {
  if (depth <= 2) return 12 + BASE
  if (depth === 3) return 24 + BASE
  return 36 + BASE
}

function getLineOffset(depth: number): number {
  if (depth <= 2) return BASE
  if (depth === 3) return 8 + BASE
  return 16 + BASE
}

export function TOCItem({item, ...props}: Primitive.TOCItemProps & {item: Primitive.TOCItemType}) {
  const items = useTOCItems()
  const {isFirst, isLast, svg} = useMemo(() => {
    const index = items.indexOf(item)
    const first = index === 0
    const last = index === items.length - 1

    const l1 = getLineOffset(item.depth)
    const l0 = getLineOffset(items[index - 1]?.depth ?? item.depth)
    const l2 = getLineOffset(items[index + 1]?.depth ?? item.depth)

    return {
      isFirst: first,
      isLast: last,
      svg: (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className={cn(
            'absolute -top-1.5 inset-s-0 bottom-0 h-[calc(100%+--spacing(1.5))] -z-1 rtl:-scale-x-100',
            l1 !== l2 && 'h-full bottom-1.5',
          )}
          style={{
            width: Math.max(l0, l1) + 9,
          }}
        >
          {l0 !== l1 && (
            <path
              d={`M ${l0 + 0.5} 0 C ${l0 + 0.5} 8 ${l1 + 0.5} 4 ${l1 + 0.5} 12`}
              stroke="black"
              strokeWidth="1"
              fill="none"
              className="stroke-fd-foreground/10"
            />
          )}
          <line
            x1={l1 + 0.5}
            y1={l0 === l1 ? '6' : '12'}
            x2={l1 + 0.5}
            y2="100%"
            strokeWidth="1"
            className="stroke-fd-foreground/10"
          />
          {readStep(item) !== undefined && (
            <g transform={`translate(${l1 + 0.5}, ${l1 === l2 ? '3' : '6'})`}>
              <circle cx="0" cy="50%" r="8" className="fill-fd-muted" />
              <text
                x="0"
                y="50%"
                textAnchor="middle"
                alignmentBaseline="central"
                dominantBaseline="middle"
                className="fill-fd-muted-foreground font-medium text-xs leading-none font-mono rtl:-scale-x-100"
              >
                {readStep(item)}
              </text>
            </g>
          )}
        </svg>
      ),
    }
  }, [items, item])

  return (
    <Primitive.TOCItem
      href={item.url}
      {...props}
      className={cn(
        'prose prose-sm relative py-1.5 scroll-m-4 text-fd-muted-foreground hover:text-fd-foreground transition-colors wrap-anywhere data-[active=true]:text-fd-primary data-[active=true]:hover:text-fd-primary',
        isFirst && 'pt-0',
        isLast && 'pb-0',
        props.className,
      )}
      style={{
        paddingInlineStart: getItemOffset(item.depth),
        ...props.style,
      }}
    >
      {svg}
      {item.title}
    </Primitive.TOCItem>
  )
}
