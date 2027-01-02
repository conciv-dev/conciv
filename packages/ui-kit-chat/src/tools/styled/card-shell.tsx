import {z} from 'zod'
import {difference} from 'es-toolkit'
import {ToolCard} from './tool-card.js'
import {Chip, ChipRow} from './chip.js'
import {GENERIC_TOOL_ICON} from './tool-icon.js'
import {useEmbeddedCard} from './card-chrome.js'
import {parseInput} from '../primitives/tool-util.js'
import {createMemo, For, type JSX, Show} from 'solid-js'
import {schemaFields} from '../primitives/schema-params.js'
import {toolStatus, type ToolStatus} from '../primitives/tool-status.js'
import type {ToolCardProps, ToolViewMeta} from '@conciv/types/tool-view-types'
import {cardPhase, type CardPhase, clip, displayValue, QUIET_TEXT_CLASS} from '../primitives/tool-presentation.js'

const InputRecord = z.record(z.string(), z.unknown())

export function cardHeader(props: ToolCardProps): {
  meta: () => ToolViewMeta | undefined
  phase: () => CardPhase
  title: () => string
} {
  const meta = () => props.ctx.catalog.meta(props.part.name)
  const phase = () => cardPhase(toolStatus(props.part, props.result))
  const title = () => props.part.name
  return {meta, phase, title}
}

export type CardChip = {name: string; value: string}

export function detailChips(
  meta: {inputSchema?: unknown} | undefined,
  input: Record<string, unknown>,
  skip: ReadonlySet<string> = new Set(),
): Array<CardChip> {
  const declared = schemaFields(meta?.inputSchema).map((field) => field.name)
  const undeclared = difference(Object.keys(input), declared)
  return [...declared, ...undeclared]
    .filter((name) => !skip.has(name) && input[name] !== undefined)
    .map((name) => ({name, value: clip(displayValue(input[name]))}))
}

function cardIcon(iconClass: string | undefined): JSX.Element {
  const rendered = <GENERIC_TOOL_ICON />
  return iconClass === undefined ? rendered : <span class={iconClass}>{rendered}</span>
}

function shellInput(part: ToolCardProps['part']): Record<string, unknown> {
  return parseInput(InputRecord, part) ?? {}
}

function shellChipSkip(positional: string | undefined, extra: ReadonlySet<string> | undefined): ReadonlySet<string> {
  const skip = new Set(extra ?? [])
  if (positional !== undefined) skip.add(positional)
  return skip
}

function InputChipsRow(props: {
  meta: ToolViewMeta | undefined
  part: ToolCardProps['part']
  chipSkip: ReadonlySet<string> | undefined
  leadChip: CardChip | undefined
}): JSX.Element {
  const skip = () => shellChipSkip(props.meta?.positional, props.chipSkip)
  const chips = createMemo((): ReadonlyArray<CardChip> => {
    const detail = detailChips(props.meta, shellInput(props.part), skip())
    const lead = props.leadChip
    return lead === undefined ? detail : [lead, ...detail]
  })
  return (
    <Show when={chips().length > 0} fallback={<p class={QUIET_TEXT_CLASS}>no input</p>}>
      <ChipRow>
        <For each={chips()}>{(chip) => <Chip name={chip.name} value={chip.value} />}</For>
      </ChipRow>
    </Show>
  )
}

export function CardShell(props: {
  meta: ToolViewMeta | undefined
  title: string
  subtitle?: string
  metaBadge?: string
  part: ToolCardProps['part']
  result: ToolCardProps['result']
  durationMs?: number
  iconClass?: string
  status?: ToolStatus
  defaultOpen?: boolean
  autoOpen?: boolean
  header?: JSX.Element
  flushHeader?: boolean
  chipSkip?: ReadonlySet<string>
  leadChip?: CardChip
  class?: string
  children?: JSX.Element
}): JSX.Element {
  const embedded = useEmbeddedCard()
  return (
    <ToolCard
      Icon={() => cardIcon(props.iconClass)}
      title={props.title}
      subtitle={props.subtitle}
      titleTooltip={props.meta?.summary}
      meta={props.metaBadge}
      part={props.part}
      result={props.result}
      durationMs={props.durationMs}
      status={props.status}
      defaultOpen={props.defaultOpen}
      autoOpen={props.autoOpen}
      header={props.header}
      flushHeader={props.flushHeader}
      class={props.class}
    >
      <div class={embedded() ? 'contents' : 'flex flex-col gap-1.5'}>
        <Show when={!embedded()}>
          <InputChipsRow meta={props.meta} part={props.part} chipSkip={props.chipSkip} leadChip={props.leadChip} />
        </Show>
        {props.children}
      </div>
    </ToolCard>
  )
}
