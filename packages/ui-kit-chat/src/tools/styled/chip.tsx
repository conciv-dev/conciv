import {Show, splitProps, type JSX} from 'solid-js'
import {cva} from 'class-variance-authority'
import {CLIP_REVEAL, createClipReveal, revealTriggerProps, Tooltip} from '@conciv/ui-kit-system'

const chip = cva(
  'inline-flex min-w-0 items-center overflow-hidden text-ellipsis whitespace-nowrap leading-none rounded-chat-pill font-chat-mono text-chat-xs',
  {
    variants: {
      compact: {
        true: 'max-w-40',
        false: 'max-w-full',
      },
      kind: {
        field: 'pad-optical-1.75',
        pill: 'pad-optical-1.75',
      },
      tone: {
        neutral: '',
        accent: '',
        success: '',
        danger: '',
      },
    },
    compoundVariants: [
      {
        kind: 'field',
        tone: 'neutral',
        class: 'bg-chat-accent/10 border border-chat-accent/42 text-chat-accent-link',
      },
      {
        kind: 'field',
        tone: 'accent',
        class: 'bg-chat-accent/10 border border-chat-accent/42 text-chat-accent-link',
      },
      {
        kind: 'field',
        tone: 'success',
        class: 'bg-chat-success/10 border border-chat-success/42 text-chat-success',
      },
      {
        kind: 'field',
        tone: 'danger',
        class: 'bg-chat-danger/10 border border-chat-danger-line text-chat-danger',
      },
      {
        kind: 'pill',
        tone: 'neutral',
        class: 'bg-chat-sunken border border-chat-line-soft text-chat-text-2',
      },
      {
        kind: 'pill',
        tone: 'accent',
        class: 'bg-chat-sunken border border-chat-accent/45 text-chat-accent',
      },
      {
        kind: 'pill',
        tone: 'success',
        class: 'bg-chat-sunken border border-chat-success/45 text-chat-success',
      },
      {
        kind: 'pill',
        tone: 'danger',
        class: 'bg-chat-sunken border border-chat-danger-line text-chat-danger',
      },
    ],
    defaultVariants: {kind: 'field', tone: 'neutral', compact: false},
  },
)

export const CHIP = chip({kind: 'field', tone: 'neutral', compact: false})

const FIELD_KEY = 'text-cap-box text-chat-text-3'
const FIELD_VALUE = 'text-cap-box whitespace-nowrap text-ellipsis overflow-hidden text-chat-text'
const PILL_VALUE = 'text-cap-box min-w-0 overflow-hidden text-ellipsis whitespace-nowrap'
const ROW = 'p-0 flex flex-wrap gap-1.5'

function fieldTermContent(name: string | undefined, value: string, valueRef: (node: HTMLElement) => void): JSX.Element {
  return (
    <>
      <dt class={FIELD_KEY}>{name}</dt>
      <dd ref={valueRef} class={FIELD_VALUE}>
        {value}
      </dd>
    </>
  )
}

function fieldSpanContent(name: string | undefined, value: string, valueRef: (node: HTMLElement) => void): JSX.Element {
  return (
    <>
      <span class={FIELD_KEY}>{name}</span>
      <span ref={valueRef} class={FIELD_VALUE}>
        {value}
      </span>
    </>
  )
}

function chipContent(
  kind: 'field' | 'pill',
  name: string | undefined,
  value: string,
  valueRef: (node: HTMLElement) => void,
): JSX.Element {
  if (kind === 'pill')
    return (
      <span ref={valueRef} class={PILL_VALUE}>
        {value}
      </span>
    )
  return fieldTermContent(name, value, valueRef)
}

function triggerContent(
  kind: 'field' | 'pill',
  name: string | undefined,
  value: string,
  valueRef: (node: HTMLElement) => void,
): JSX.Element {
  if (kind === 'pill') return chipContent(kind, name, value, valueRef)
  return fieldSpanContent(name, value, valueRef)
}

export function Chip(props: {
  name?: string
  value: string
  kind?: 'field' | 'pill'
  tone?: 'neutral' | 'accent' | 'success' | 'danger'
  compact?: boolean
  tooltip?: string
  class?: string
}): JSX.Element {
  const [local] = splitProps(props, ['name', 'value', 'kind', 'tone', 'compact', 'tooltip', 'class'])
  const reveal = createClipReveal()
  const kind = (): 'field' | 'pill' => local.kind ?? 'field'
  const chipClass = (): string =>
    `${chip({kind: kind(), tone: local.tone ?? 'neutral', compact: local.compact ?? false})} ${local.class ?? ''}`
  const showsContent = (): boolean => reveal.clipped() || local.tooltip !== undefined

  return (
    <Tooltip.Root onOpenChange={reveal.onOpenChange} lazyMount unmountOnExit>
      <Show
        when={local.tooltip !== undefined}
        fallback={
          <Tooltip.Trigger
            asChild={(triggerProps) => (
              <div {...revealTriggerProps(reveal, triggerProps())} class={chipClass()}>
                {chipContent(kind(), local.name, local.value, reveal.ref)}
              </div>
            )}
          />
        }
      >
        <div class="contents">
          <Tooltip.Trigger type="button" class={chipClass()}>
            {triggerContent(kind(), local.name, local.value, reveal.ref)}
          </Tooltip.Trigger>
        </div>
      </Show>
      <Show when={showsContent()}>
        <Tooltip.Positioner>
          <Tooltip.Content class={reveal.clipped() ? CLIP_REVEAL : undefined}>
            <Show when={reveal.clipped()}>
              <span class="text-cap-box block">{local.value}</span>
            </Show>
            <Show when={local.tooltip}>{(tooltip) => <span class="text-cap-box block">{tooltip()}</span>}</Show>
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Show>
    </Tooltip.Root>
  )
}

export function ChipRow(props: {class?: string; children: JSX.Element}): JSX.Element {
  const [local] = splitProps(props, ['class', 'children'])
  const rowClass = (): string => `${ROW} ${local.class ?? ''}`
  return <dl class={rowClass()}>{local.children}</dl>
}

export function ChipGroup(props: {class?: string; children: JSX.Element}): JSX.Element {
  const [local] = splitProps(props, ['class', 'children'])
  const rowClass = (): string => `${ROW} ${local.class ?? ''}`
  return <div class={rowClass()}>{local.children}</div>
}
