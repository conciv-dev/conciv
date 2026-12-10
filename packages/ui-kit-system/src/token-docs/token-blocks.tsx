import {createContext, createMemo, For, on, Show, useContext, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createIsMounted} from '@solid-primitives/lifecycle'
import {createMutationObserver} from '@solid-primitives/mutation-observer'
import Color from 'colorjs.io'
import {ClipboardCopyButton} from '../clipboard-copy-button.js'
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
  statusMatrix,
  type TokenRow,
} from './query.js'

type Look = {
  property: string
  class: string
  content?: (token: TokenRow) => JSX.Element
  style?: JSX.CSSProperties
  format?: (value: string) => string
}

type SampleProps = {token: TokenRow; look: Look}

type ColorLooks = {card: Look; cell: Look}

const CELL = 'py-2 pr-3 border-t border-base align-middle'

const CARD = 'flex flex-col gap-3 p-3 rounded-chat-surface-md border border-base text-chat-sm'

const MOTION_SAMPLE = 'size-6 rounded-chat-sm bg-primary transition-transform motion-safe:group-hover:translate-x-12'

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

const COLOR_LOOKS: Record<string, ColorLooks> = {
  bg: {
    card: {property: 'background-color', class: 'h-16 rounded-chat-sm border border-base', format: toHex},
    cell: {property: 'background-color', class: 'size-8 rounded-chat-sm border border-base', format: toHex},
  },
  color: {
    card: {
      property: 'color',
      class: 'h-16 grid overflow-hidden rounded-chat-sm border border-base text-chat-xl',
      content: (token) =>
        token.group === 'status' ? (
          <span class="bg-primary flex items-center justify-center">Aa</span>
        ) : (
          <span class="bg-base flex items-center justify-center">Aa</span>
        ),
      format: toHex,
    },
    cell: {property: 'color', class: 'text-chat-lg', content: () => 'Aa', format: toHex},
  },
  border: {
    card: {property: 'border-color', class: 'h-16 rounded-chat-sm border-2', format: toHex},
    cell: {property: 'border-color', class: 'size-8 rounded-chat-sm border-2', format: toHex},
  },
}

function createLiveSample(props: SampleProps) {
  let element: HTMLElement | undefined
  const mounted = createIsMounted()
  const root = useContext(RootClass)
  const value = createMemo(
    on([() => root.className, mounted], ([, isMounted]) => {
      if (!isMounted || !element) return props.token.value
      const computed = getComputedStyle(element).getPropertyValue(props.look.property)
      return props.look.format ? props.look.format(computed) : computed
    }),
  )
  const style = (): JSX.CSSProperties => ({...props.look.style, [props.look.property]: props.token.value})
  const sample = (
    <div ref={(node) => (element = node)} class={props.look.class} style={style()} aria-hidden="true">
      {props.look.content?.(props.token)}
    </div>
  )
  return {sample, value}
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

function CopyClass(props: {name: string}) {
  return (
    <ClipboardCopyButton text={props.name} tooltips={{idle: `Copy ${props.name}`, copied: `Copied ${props.name}`}} />
  )
}

function TokenCard(props: SampleProps) {
  const live = createLiveSample(props)
  return (
    <div class={CARD}>
      {live.sample}
      <div class="flex gap-2 items-start justify-between">
        <div class="flex flex-col gap-1 min-w-0">
          <span class="color-base font-chat-mono break-words">{props.token.name}</span>
          <span class="color-muted font-chat-mono break-words">{live.value()}</span>
        </div>
        <CopyClass name={props.token.name} />
      </div>
      <Show when={props.token.description}>
        <p class="text-chat-xs color-muted">
          <Description text={props.token.description} />
        </p>
      </Show>
    </div>
  )
}

function CardGrid(props: {tokens: TokenRow[]; look: Look}) {
  return (
    <div class="@container">
      <div class="gap-4 grid grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5">
        <For each={props.tokens}>{(token) => <TokenCard token={token} look={props.look} />}</For>
      </div>
    </div>
  )
}

function StatusCell(props: SampleProps) {
  const live = createLiveSample(props)
  return (
    <td class={CELL}>
      <div class="flex gap-2 items-start justify-between">
        <div class="flex flex-col gap-1 min-w-0">
          {live.sample}
          <span class="color-base font-chat-mono break-words">{props.token.name}</span>
          <span class="color-muted font-chat-mono break-words">{live.value()}</span>
        </div>
        <CopyClass name={props.token.name} />
      </div>
    </td>
  )
}

function StatusMatrix() {
  return (
    <table class="text-chat-sm color-base text-left w-full border-collapse table-fixed">
      <thead>
        <tr class="color-muted">
          <th scope="col" class="font-medium py-2 pr-3 w-24">
            <span class="sr-only">Status</span>
          </th>
          <For each={statusMatrix.columns}>
            {(column) => (
              <th scope="col" class="font-chat-mono font-medium py-2 pr-3">
                {column}
              </th>
            )}
          </For>
        </tr>
      </thead>
      <tbody>
        <For each={statusMatrix.rows}>
          {(row) => (
            <tr>
              <th scope="row" class={`${CELL} color-base font-chat-mono font-medium`}>
                {row.status}
              </th>
              <For each={row.cells}>
                {(cell) => (
                  <Show when={COLOR_LOOKS[cell.utility]}>
                    {(looks) => <StatusCell token={cell} look={looks().cell} />}
                  </Show>
                )}
              </For>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  )
}

function TokenRowView(props: SampleProps & {described: boolean}) {
  const live = createLiveSample(props)
  return (
    <tr class="group">
      <td class={CELL}>{live.sample}</td>
      <td class={`${CELL} color-base font-chat-mono`}>{props.token.name}</td>
      <td class={`${CELL} color-muted font-chat-mono break-words`}>{live.value()}</td>
      <Show when={props.described}>
        <td class={`${CELL} color-muted`}>
          <Description text={props.token.description} />
        </td>
      </Show>
      <td class={CELL}>
        <CopyClass name={props.token.name} />
      </td>
    </tr>
  )
}

function TokenTable(props: {tokens: TokenRow[]; look: Look}) {
  const described = createMemo(() => props.tokens.some((token) => token.description !== undefined))
  return (
    <table class="text-chat-sm color-base text-left w-full border-collapse table-fixed">
      <colgroup>
        <col class="w-20" />
        <col class="w-56" />
        <Show when={described()} fallback={<col />}>
          <col class="w-60" />
          <col />
        </Show>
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
          <Show when={described()}>
            <th scope="col" class="font-medium py-2 pr-3">
              Used for
            </th>
          </Show>
          <th scope="col" class="font-medium py-2 pr-3">
            <span class="sr-only">Copy</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <For each={props.tokens}>
          {(token) => <TokenRowView token={token} look={props.look} described={described()} />}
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
          <Show when={COLOR_LOOKS[group.utility]}>
            {(looks) => (
              <div class="flex flex-col gap-2">
                <h3 class="text-chat-sm color-base font-chat-mono font-medium">{`${group.utility}-*`}</h3>
                <CardGrid tokens={group.rows} look={looks().card} />
              </div>
            )}
          </Show>
        )}
      </For>
      <StatusMatrix />
    </div>
  )
}

export function Radius() {
  return (
    <CardGrid tokens={radiusRows} look={{property: 'border-radius', class: 'size-16 bg-active border border-strong'}} />
  )
}

export function Shadows() {
  return <CardGrid tokens={shadowRows} look={{property: 'box-shadow', class: 'h-16 rounded-chat-sm bg-raised'}} />
}

export function Fonts() {
  return (
    <CardGrid
      tokens={fontRows}
      look={{property: 'font-family', class: 'text-chat-xl color-base', content: () => 'Ag'}}
    />
  )
}

export function FontSizes() {
  return <TokenTable tokens={fontSizeRows} look={{property: 'font-size', class: 'color-base', content: () => 'Ag'}} />
}

export function Easing() {
  return (
    <TokenTable
      tokens={easeRows}
      look={{
        property: 'transition-timing-function',
        class: MOTION_SAMPLE,
        style: {'transition-duration': normalDuration},
      }}
    />
  )
}

export function Durations() {
  return (
    <TokenTable
      tokens={durationRows}
      look={{property: 'transition-duration', class: MOTION_SAMPLE, style: {'transition-timing-function': defaultEase}}}
    />
  )
}
