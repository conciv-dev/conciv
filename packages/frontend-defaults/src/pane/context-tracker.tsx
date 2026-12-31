import {type JSX, Show} from 'solid-js'
import {HoverCard} from '@conciv/ui-kit-chat'
import {contextUsedTokens, type UsageSnapshot} from '@conciv/types/usage-types'

const pct = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1})
const compact = new Intl.NumberFormat('en-US', {notation: 'compact'})
const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'})

const ICON_R = 10
const ICON_VB = 24
const ICON_CENTER = 12
const ICON_SW = 2

function Ring(props: {percent: number}): JSX.Element {
  const circ = 2 * Math.PI * ICON_R
  return (
    <svg class="lucide block" viewBox={`0 0 ${ICON_VB} ${ICON_VB}`} role="img" aria-label="Model context usage">
      <circle
        cx={ICON_CENTER}
        cy={ICON_CENTER}
        r={ICON_R}
        fill="none"
        stroke="currentColor"
        opacity="0.25"
        stroke-width={ICON_SW}
      />
      <circle
        cx={ICON_CENTER}
        cy={ICON_CENTER}
        r={ICON_R}
        fill="none"
        stroke="currentColor"
        opacity="0.7"
        stroke-width={ICON_SW}
        stroke-linecap="round"
        stroke-dasharray={`${circ} ${circ}`}
        stroke-dashoffset={circ * (1 - props.percent)}
        style={{transform: 'rotate(-90deg)', 'transform-origin': 'center'}}
      />
    </svg>
  )
}

function UsageRow(props: {label: string; tokens?: number}): JSX.Element {
  return (
    <Show when={props.tokens}>
      <div class="text-sm flex justify-between">
        <span class="color-muted">{props.label}</span>
        <span>{compact.format(props.tokens ?? 0)}</span>
      </div>
    </Show>
  )
}

function TrackerBadge(props: {percent?: number; fallbackTokens: number}): JSX.Element {
  return (
    <Show
      when={props.percent !== undefined}
      fallback={<span class="block text-cap-box tabular-nums">{compact.format(props.fallbackTokens)}</span>}
    >
      <span class="block text-cap-box tabular-nums">{pct.format(props.percent ?? 0)}</span>
      <Ring percent={props.percent ?? 0} />
    </Show>
  )
}

function ContextMeter(props: {percent?: number; used: number; max: number}): JSX.Element {
  return (
    <Show when={props.percent !== undefined}>
      <div class="flex flex-col gap-2 p-3 border-b border-base">
        <div class="text-sm flex justify-between">
          <span>{pct.format(props.percent ?? 0)}</span>
          <span class="color-muted font-mono">
            {compact.format(props.used)} / {compact.format(props.max)}
          </span>
        </div>
        <div
          class="rounded-full bg-hover h-1.5 overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((props.percent ?? 0) * 100)}
        >
          <div class="bg-primary h-full" style={{width: `${Math.min(100, (props.percent ?? 0) * 100)}%`}} />
        </div>
      </div>
    </Show>
  )
}

const CostRow = (props: {value?: number}): JSX.Element => (
  <Show when={props.value !== undefined}>
    <div class="text-sm flex justify-between">
      <span class="color-muted">Total cost</span>
      <span>{usd.format(props.value ?? 0)}</span>
    </div>
  </Show>
)

const TurnsRow = (props: {value?: number}): JSX.Element => (
  <Show when={props.value !== undefined}>
    <div class="text-sm flex justify-between">
      <span class="color-muted">Turns</span>
      <span>{props.value}</span>
    </div>
  </Show>
)

function CostFooter(props: {totalCostUsd?: number; numTurns?: number}): JSX.Element {
  return (
    <Show when={props.totalCostUsd !== undefined || props.numTurns !== undefined}>
      <div class="p-3 border-t border-base bg-base flex flex-col gap-1.5">
        <CostRow value={props.totalCostUsd} />
        <TurnsRow value={props.numTurns} />
      </div>
    </Show>
  )
}

function billingTokens(usage: UsageSnapshot): number {
  return (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0)
}

export function hasContextUsage(usage: UsageSnapshot | null): boolean {
  return usage !== null && deriveContext(usage).hasData
}

function deriveContext(usage: UsageSnapshot | null) {
  const used = usage ? contextUsedTokens(usage) : undefined
  const maxTokens = usage?.contextWindow
  const percent = used !== undefined && maxTokens ? used / maxTokens : undefined
  const hasData = used !== undefined || (usage ? billingTokens(usage) > 0 : false)
  return {used, maxTokens, percent, hasData}
}

export function ContextTracker(props: {usage: UsageSnapshot | null}): JSX.Element {
  const derived = () => deriveContext(props.usage)

  return (
    <Show when={props.usage && derived().hasData}>
      <HoverCard
        class="w-56"
        label="Model context usage"
        triggerClass="text-sm color-muted pad-optical-0.75 gap-[var(--optical-px)] rounded-md inline-flex cursor-pointer items-center hover:color-base hover:bg-hover"
        trigger={
          <TrackerBadge percent={derived().percent} fallbackTokens={props.usage ? billingTokens(props.usage) : 0} />
        }
      >
        <ContextMeter percent={derived().percent} used={derived().used ?? 0} max={derived().maxTokens ?? 0} />
        <div class="p-3 flex flex-col gap-1.5">
          <UsageRow label="Input" tokens={props.usage?.inputTokens} />
          <UsageRow label="Output" tokens={props.usage?.outputTokens} />
          <UsageRow label="Cache read" tokens={props.usage?.cacheReadTokens} />
          <UsageRow label="Cache write" tokens={props.usage?.cacheWriteTokens} />
          <UsageRow label="Reasoning" tokens={props.usage?.reasoningTokens} />
        </div>
        <CostFooter totalCostUsd={props.usage?.totalCostUsd} numTurns={props.usage?.numTurns} />
      </HoverCard>
    </Show>
  )
}

const SUMMARY_ROOT = 'flex flex-col gap-2 px-1 py-1'
const SUMMARY_HEADLINE = 'font-mono text-xs leading-inherit color-muted flex items-baseline gap-1.5 tabular-nums'
const SUMMARY_BAR_TRACK = 'h-1 rounded-pill overflow-hidden bg-hover'
const SUMMARY_BAR_FILL = 'h-full bg-primary'
const SUMMARY_SEPARATOR = 'border-t border-solid border-base'
const SUMMARY_ROW = 'flex justify-between items-baseline gap-2 text-xs leading-inherit'
const SUMMARY_LABEL = 'font-mono text-xs leading-inherit uppercase tracking-widest color-faint'
const SUMMARY_VALUE = 'color-muted tabular-nums'
const SUMMARY_COST_VALUE = 'color-base font-semibold tabular-nums'

function SummaryRow(props: {label: string; tokens?: number}): JSX.Element {
  return (
    <Show when={props.tokens}>
      <div class={SUMMARY_ROW}>
        <span class={SUMMARY_LABEL}>{props.label}</span>
        <span class={SUMMARY_VALUE}>{compact.format(props.tokens ?? 0)}</span>
      </div>
    </Show>
  )
}

export function ContextSummary(props: {usage: UsageSnapshot | null}): JSX.Element {
  const derived = () => deriveContext(props.usage)

  return (
    <Show when={props.usage && derived().hasData}>
      <div class={SUMMARY_ROOT}>
        <Show when={derived().percent !== undefined}>
          <div class={SUMMARY_HEADLINE}>
            <span>{pct.format(derived().percent ?? 0)}</span>
            <span class="color-faint">·</span>
            <span>
              {compact.format(derived().used ?? 0)} / {compact.format(derived().maxTokens ?? 0)}
            </span>
          </div>
          <div
            class={SUMMARY_BAR_TRACK}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((derived().percent ?? 0) * 100)}
            aria-label="Model context usage"
          >
            <div class={SUMMARY_BAR_FILL} style={{width: `${Math.min(100, (derived().percent ?? 0) * 100)}%`}} />
          </div>
        </Show>
        <SummaryRow label="Input" tokens={props.usage?.inputTokens} />
        <SummaryRow label="Output" tokens={props.usage?.outputTokens} />
        <SummaryRow label="Cache read" tokens={props.usage?.cacheReadTokens} />
        <SummaryRow label="Cache write" tokens={props.usage?.cacheWriteTokens} />
        <Show when={props.usage?.totalCostUsd !== undefined}>
          <div class={SUMMARY_SEPARATOR} />
          <div class={SUMMARY_ROW}>
            <span class={SUMMARY_LABEL}>Total cost</span>
            <span class={SUMMARY_COST_VALUE}>{usd.format(props.usage?.totalCostUsd ?? 0)}</span>
          </div>
        </Show>
      </div>
    </Show>
  )
}
