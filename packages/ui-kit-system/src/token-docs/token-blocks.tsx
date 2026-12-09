import {createContext, createMemo, For, on, onCleanup, onMount, Show, useContext, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createIsMounted} from '@solid-primitives/lifecycle'
import {createMutationObserver} from '@solid-primitives/mutation-observer'
import Color from 'colorjs.io'
import {ClipboardCopyButton} from '../clipboard-copy-button.js'
import {prefersReducedMotion} from '../motion.js'
import {
  colorGroups,
  defaultEase,
  durationRows,
  easeRows,
  fontRows,
  fontSizeRows,
  normalDuration,
  radiusRows,
  shadowRows,
  type TokenRow,
} from './query.js'

type TableProps = {
  rows: TokenRow[]
  property: string
  caption?: string
  sampleClass: string
  sampleText?: string
  sampleStyle?: JSX.CSSProperties
  loop?: boolean
  format?: (value: string) => string
}

type RowProps = Pick<TableProps, 'property' | 'sampleClass' | 'sampleText' | 'sampleStyle' | 'loop' | 'format'> & {
  row: TokenRow
}

type Motion = {element: HTMLElement; duration: number; easing: string}

const SLIDE: Keyframe[] = [{transform: 'translateX(0)'}, {transform: 'translateX(3rem)'}]

const CELL = 'py-2 pr-3 border-t border-base align-middle'

const RootClass = createContext<{className: string}>({className: ''})

export function TokenTheme(props: {children: JSX.Element}) {
  const root = document.documentElement
  const [html, setHtml] = createStore({className: root.className})
  createMutationObserver(root, {attributes: true, attributeFilter: ['class']}, () =>
    setHtml('className', root.className),
  )
  return <RootClass.Provider value={html}>{props.children}</RootClass.Provider>
}

function toHex(value: string): string {
  return new Color(value).to('srgb').toString({format: 'hex', collapse: false})
}

function splitCodeSpans(text: string | undefined): {text: string; code: boolean}[] {
  return (text ?? '').split('`').map((part, index) => ({text: part, code: index % 2 === 1}))
}

function Description(props: {text: string | undefined}) {
  return (
    <For each={splitCodeSpans(props.text)}>
      {(part) => (part.code ? <code class="color-base font-chat-mono">{part.text}</code> : part.text)}
    </For>
  )
}

function toMilliseconds(duration: string): number {
  return Number.parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000)
}

function Loop(props: {motion: Motion}) {
  onMount(() => {
    const {element, duration, easing} = props.motion
    const animation = element.animate(SLIDE, {duration, easing, iterations: Infinity, direction: 'alternate'})
    onCleanup(() => animation.cancel())
  })
  return null
}

function TokenRowView(props: RowProps) {
  let sample: HTMLElement | undefined
  const mounted = createIsMounted()
  const root = useContext(RootClass)
  const live = createMemo(
    on([() => root.className, mounted], ([, isMounted]) => {
      if (!isMounted || !sample) return props.row.value
      const computed = getComputedStyle(sample).getPropertyValue(props.property)
      return props.format ? props.format(computed) : computed
    }),
  )
  const motion = createMemo(
    on([() => root.className, mounted, prefersReducedMotion], ([, isMounted, reduced]): Motion | undefined => {
      if (!props.loop || !isMounted || reduced || !sample) return undefined
      const computed = getComputedStyle(sample)
      return {
        element: sample,
        duration: toMilliseconds(computed.transitionDuration),
        easing: computed.transitionTimingFunction,
      }
    }),
  )
  const style = (): JSX.CSSProperties => ({...props.sampleStyle, [props.property]: props.row.value})
  return (
    <tr>
      <td class={CELL}>
        <div ref={(element) => (sample = element)} class={props.sampleClass} style={style()} aria-hidden="true">
          {props.sampleText}
        </div>
        <Show when={motion()} keyed>
          {(current) => <Loop motion={current} />}
        </Show>
      </td>
      <td class={`${CELL} color-base font-chat-mono`}>{props.row.name}</td>
      <td class={`${CELL} color-muted font-chat-mono break-words`}>{live()}</td>
      <td class={`${CELL} color-muted`}>
        <Description text={props.row.description} />
      </td>
      <td class={CELL}>
        <ClipboardCopyButton
          text={props.row.name}
          tooltips={{idle: `Copy ${props.row.name}`, copied: `Copied ${props.row.name}`}}
        />
      </td>
    </tr>
  )
}

function TokenTable(props: TableProps) {
  return (
    <table class="text-chat-sm color-base text-left w-full border-collapse table-fixed">
      <Show when={props.caption}>
        <caption class="color-base font-chat-mono py-2 text-left">{props.caption}</caption>
      </Show>
      <colgroup>
        <col class="w-20" />
        <col class="w-56" />
        <col class="w-60" />
        <col />
        <col class="w-10" />
      </colgroup>
      <thead>
        <tr class="color-muted">
          <th scope="col" class="font-medium py-2 pr-3">
            Sample
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            Class
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            Value
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            Used for
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            <span class="sr-only">Copy</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <For each={props.rows}>
          {(row) => (
            <TokenRowView
              row={row}
              property={props.property}
              sampleClass={props.sampleClass}
              sampleText={props.sampleText}
              sampleStyle={props.sampleStyle}
              loop={props.loop}
              format={props.format}
            />
          )}
        </For>
      </tbody>
    </table>
  )
}

export function Colors() {
  return (
    <div class="flex flex-col gap-6">
      <For each={colorGroups}>
        {(group) => (
          <TokenTable
            rows={group.rows}
            caption={`${group.utility}-*`}
            property="background-color"
            sampleClass="size-6 rounded-chat-sm border border-base"
            format={toHex}
          />
        )}
      </For>
    </div>
  )
}

export function Radius() {
  return <TokenTable rows={radiusRows} property="border-radius" sampleClass="size-8 bg-active border border-strong" />
}

export function Shadows() {
  return <TokenTable rows={shadowRows} property="box-shadow" sampleClass="w-16 h-8 rounded-chat-sm bg-base" />
}

export function Fonts() {
  return <TokenTable rows={fontRows} property="font-family" sampleClass="text-chat-xl color-base" sampleText="Ag" />
}

export function FontSizes() {
  return <TokenTable rows={fontSizeRows} property="font-size" sampleClass="color-base" sampleText="Ag" />
}

export function Easing() {
  return (
    <TokenTable
      rows={easeRows}
      property="transition-timing-function"
      sampleClass="size-6 rounded-chat-sm bg-primary"
      sampleStyle={{'transition-duration': normalDuration}}
      loop
    />
  )
}

export function Durations() {
  return (
    <TokenTable
      rows={durationRows}
      property="transition-duration"
      sampleClass="size-6 rounded-chat-sm bg-primary"
      sampleStyle={{'transition-timing-function': defaultEase}}
      loop
    />
  )
}
