import {cva} from 'class-variance-authority'
import {Show, splitProps, type JSX} from 'solid-js'
import {createClipCheck, Tooltip, type ClipCheck} from '@conciv/ui-kit-system'

type ChipKind = 'field' | 'pill'

type ChipText = {kind: ChipKind; name: string | undefined; value: string; valueRef: (node: HTMLElement) => void}

type ChipProps = {
  name?: string
  value: string
  kind?: ChipKind
  tone?: 'neutral' | 'accent' | 'success' | 'danger'
  compact?: boolean
  tooltip?: string
  class?: string
}

const ACCENT = 'bg-primary-soft border border-transparent color-primary'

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
      {kind: 'field', tone: 'neutral', class: 'bg-primary-soft border border-transparent color-base'},
      {kind: ['field', 'pill'], tone: 'accent', class: ACCENT},
      {
        kind: ['field', 'pill'],
        tone: 'success',
        class: 'bg-success-soft border border-transparent color-success',
      },
      {
        kind: ['field', 'pill'],
        tone: 'danger',
        class: 'bg-error-soft border border-transparent color-error',
      },
      {
        kind: 'pill',
        tone: 'neutral',
        class: 'bg-sunken border border-base color-muted',
      },
    ],
    defaultVariants: {kind: 'field', tone: 'neutral', compact: false},
  },
)

export const CHIP = chip({kind: 'field', tone: 'neutral', compact: false})

const FIELD_KEY = 'text-cap-box color-faint'
const FIELD_VALUE = 'text-cap-box whitespace-nowrap text-ellipsis overflow-hidden'
const PILL_VALUE = 'text-cap-box min-w-0 overflow-hidden text-ellipsis whitespace-nowrap'
const ROW = 'p-0 flex flex-wrap gap-1.5'

export function Chip(props: ChipProps): JSX.Element {
  const [local] = splitProps(props, ['name', 'value', 'kind', 'tone', 'compact', 'tooltip', 'class'])
  const clip = createClipCheck()
  const kind = (): ChipKind => local.kind ?? 'field'
  const text = (): ChipText => ({kind: kind(), name: local.name, value: local.value, valueRef: clip.ref})
  const chipClass = (): string =>
    `${chip({kind: kind(), tone: local.tone ?? 'neutral', compact: local.compact ?? false})} ${local.class ?? ''}`
  return (
    <Tooltip.Root disabled={local.tooltip === undefined && !clip.isClipped()}>
      <Show
        when={local.tooltip !== undefined}
        fallback={
          <Tooltip.Trigger
            asChild={(triggerProps) => (
              <div {...triggerProps()} class={chipClass()} on:pointerover={clip.measure} onFocus={clip.measure}>
                {termContent(text())}
              </div>
            )}
          />
        }
      >
        <div class="contents">
          <Tooltip.Trigger type="button" class={chipClass()} on:pointerover={clip.measure} onFocus={clip.measure}>
            {buttonContent(text())}
          </Tooltip.Trigger>
        </div>
      </Show>
      <ChipTooltipText clip={clip} value={local.value} tooltip={local.tooltip} />
    </Tooltip.Root>
  )
}

function termContent(text: ChipText): JSX.Element {
  if (text.kind === 'pill') return pillValue(text)
  return (
    <>
      <dt class={FIELD_KEY}>{text.name}</dt>
      <dd ref={text.valueRef} class={FIELD_VALUE}>
        {text.value}
      </dd>
    </>
  )
}

function buttonContent(text: ChipText): JSX.Element {
  if (text.kind === 'pill') return pillValue(text)
  return (
    <>
      <span class={FIELD_KEY}>{text.name}</span>
      <span ref={text.valueRef} class={FIELD_VALUE}>
        {text.value}
      </span>
    </>
  )
}

function pillValue(text: ChipText): JSX.Element {
  return (
    <span ref={text.valueRef} class={PILL_VALUE}>
      {text.value}
    </span>
  )
}

function ChipTooltipText(props: {clip: ClipCheck; value: string; tooltip: string | undefined}): JSX.Element {
  return (
    <Tooltip.Content class="wrap-anywhere">
      <Show when={props.clip.isClipped()}>
        <span class="text-cap-box block">{props.value}</span>
      </Show>
      <Show when={props.tooltip}>{(tooltip) => <span class="text-cap-box block">{tooltip()}</span>}</Show>
    </Tooltip.Content>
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
