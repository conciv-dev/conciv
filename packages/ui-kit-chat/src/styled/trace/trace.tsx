import {createMemo, createSelector, createSignal, For, Show, splitProps, type JSX} from 'solid-js'
import {Collapsible, TruncatedText} from '@conciv/ui-kit-system'
import {AgentRegistryProvider, createRegistry} from '@conciv/ui-kit-system/agent'
import {createSettleFold} from '../../primitives/util/create-settle-fold.js'
import {FOLD_ROW, FoldIndicator, TRACE_LABEL_COLUMN, TRACE_LINE, TRACE_MICROLABEL} from './trace-row.js'
import {RAIL_END, RAIL_JOIN_ABOVE, RAIL_ROWS, RAIL_SPINE, TraceRail} from './rail.js'

export type TraceBranch = {readonly ring: boolean}

export type TraceItem = {key: string; live?: boolean; render: (branch: TraceBranch) => JSX.Element}

const HEADER_ITEM = 'min-w-0 w-full'
const HEADER_ROW = `${TRACE_LINE} ps-chat-gutter pe-2 ${FOLD_ROW}`
const ARM_SLOT = 'flex-none w-chat-mark'
const ARM = `${ARM_SLOT} relative self-stretch before:content-empty before:absolute before:top-1/2 before:start-0 before:-end-2 before:h-px before:bg-chat-glyph before:pointer-events-none`
const HEADER_LABEL = `${TRACE_MICROLABEL} ${TRACE_LABEL_COLUMN} text-chat-microlabel`
const SUMMARY = 'flex-1 min-w-0 truncate text-chat-md leading-none [font-family:var(--chat-font)] text-chat-summary'
const COMPACT_LINE = 'flex-1 min-w-0 truncate text-chat-xs leading-none [font-family:var(--chat-mono)] text-chat-text-3'
const ROOT = 'min-w-0 w-full relative'
const ROWS = `relative flex flex-col min-w-0 p-0 m-0 list-none ${RAIL_ROWS}`

export function Trace(props: {
  summary: string
  compactLine: string
  items: TraceItem[]
  label?: string
  folded?: boolean
  headless?: boolean
  joinsAbove?: boolean
  joinsBelow?: boolean
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}): JSX.Element {
  const [local] = splitProps(props, [
    'summary',
    'compactLine',
    'items',
    'label',
    'folded',
    'headless',
    'joinsAbove',
    'joinsBelow',
    'defaultOpen',
    'open',
    'onOpenChange',
  ])
  const [rootEl, setRootEl] = createSignal<HTMLElement>()
  const [headerEl, setHeaderEl] = createSignal<HTMLElement>()
  const [listEl, setListEl] = createSignal<HTMLUListElement>()
  const fold = createSettleFold({
    revealed: () => true,
    folded: () => local.folded ?? false,
    defaultOpen: local.defaultOpen,
  })
  const open = () => local.headless === true || (local.open ?? fold.open())
  const change = (next: boolean) => {
    fold.setOpen(next)
    local.onOpenChange?.(next)
  }
  const lastLiveKey = createMemo(() => local.items.findLast((entry) => entry.live)?.key)
  const ringed = createSelector(lastLiveKey)
  const branchFor = (item: TraceItem): TraceBranch => ({
    get ring() {
      return ringed(item.key)
    },
  })
  const unreachable = createRegistry()
  return (
    <AgentRegistryProvider registry={unreachable}>
      <Collapsible.Root
        open={open()}
        onOpenChange={(details) => change(details.open)}
        ref={setRootEl}
        class={local.joinsAbove ? `${ROOT} ${RAIL_JOIN_ABOVE}` : ROOT}
        data-agent-hidden=""
      >
        <TraceRail root={rootEl} header={headerEl} list={listEl} liveKey={lastLiveKey} open={open} />
        <Show when={!local.headless}>
          <div ref={setHeaderEl} class={open() ? `${HEADER_ITEM} ${RAIL_SPINE}` : HEADER_ITEM}>
            <Collapsible.Trigger class={HEADER_ROW} data-rail-line="">
              <Show
                when={open()}
                fallback={
                  <>
                    <span aria-hidden="true" class={ARM_SLOT} />
                    <TruncatedText class={COMPACT_LINE} text={local.compactLine} />
                    <span class="sr-only">Show trace</span>
                  </>
                }
              >
                <span aria-hidden="true" class={ARM} />
                <span class={HEADER_LABEL}>Trace</span>
                <TruncatedText class={SUMMARY} text={local.summary} />
                <span class="sr-only">Hide trace</span>
              </Show>
              <FoldIndicator shown />
            </Collapsible.Trigger>
          </div>
        </Show>
        <Collapsible.Content>
          <ul
            ref={setListEl}
            class={local.joinsBelow ? ROWS : `${ROWS} ${RAIL_END}`}
            aria-label={local.label ?? 'Execution trace'}
          >
            <For each={local.items}>{(item) => item.render(branchFor(item))}</For>
          </ul>
        </Collapsible.Content>
      </Collapsible.Root>
    </AgentRegistryProvider>
  )
}
