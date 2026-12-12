import {createContext, createMemo, For, on, Show, useContext, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createIsMounted} from '@solid-primitives/lifecycle'
import {createMutationObserver} from '@solid-primitives/mutation-observer'
import Color from 'colorjs.io'
import {ClipboardCopyButton} from '../clipboard-copy-button.js'
import {
  colorGroups,
  easeRows,
  fontRows,
  fontSizeRows,
  radiusRows,
  shadowRows,
  statusMatrix,
  type TokenRow,
} from './query.js'

type Look = {
  property: string
  class: string
  content?: (token: TokenRow) => JSX.Element
  format?: (value: string) => string
}

type SampleProps = {token: TokenRow; look: Look}

type ColorLooks = {card: Look; cell: Look}

const CELL = 'py-2 pr-3 border-t border-base align-middle'

const CARD = 'flex flex-col gap-3 p-3 rounded-lg border border-base text-xs'

const LABEL_ROW = 'flex gap-2 items-start justify-between'

const LABEL = 'flex flex-col gap-1 min-w-0'

const CODE = 'color-base font-mono'

const NAME = `${CODE} break-words`

const VALUE = 'color-muted font-mono break-words'

const SWATCH_TEXT = 'pad-optical-3.25 flex items-center justify-center'

const TABLE = 'text-xs color-base text-left w-full border-collapse table-fixed'

const HEADER_CELL = 'font-medium py-2 pr-3'

const MOTION_SAMPLE =
  'size-6 rounded-sm bg-primary transition-transform duration-200 motion-safe:group-hover:translate-x-12'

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
    card: {property: 'background-color', class: 'h-16 rounded-sm border border-base', format: toHex},
    cell: {property: 'background-color', class: 'size-8 rounded-sm border border-base', format: toHex},
  },
  color: {
    card: {
      property: 'color',
      class: 'grid overflow-hidden rounded-sm border border-base text-xl',
      content: (token) => (
        <span class={`${SWATCH_TEXT}  ${token.group === 'status' ? 'bg-primary' : 'bg-base'}`}>Aa</span>
      ),
      format: toHex,
    },
    cell: {property: 'color', class: 'text-base', content: () => 'Aa', format: toHex},
  },
  border: {
    card: {property: 'border-color', class: 'h-16 rounded-sm border-2', format: toHex},
    cell: {property: 'border-color', class: 'size-8 rounded-sm border-2', format: toHex},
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
  const style = (): JSX.CSSProperties => ({[props.look.property]: props.token.value})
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

export function Code(props: {children: string}) {
  return <code class={CODE}>{props.children}</code>
}

function Description(props: {text: string | undefined}) {
  return <For each={splitCodeSpans(props.text)}>{(part) => (part.code ? <Code>{part.text}</Code> : part.text)}</For>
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
      <div class={LABEL_ROW}>
        <div class={LABEL}>
          <span class={NAME}>{props.token.name}</span>
          <span class={VALUE}>{live.value()}</span>
        </div>
        <CopyClass name={props.token.name} />
      </div>
      <Show when={props.token.description}>
        <p class="text-xs color-muted">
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
      <div class={LABEL_ROW}>
        <div class={LABEL}>
          {live.sample}
          <span class={NAME}>{props.token.name}</span>
          <span class={VALUE}>{live.value()}</span>
        </div>
        <CopyClass name={props.token.name} />
      </div>
    </td>
  )
}

function StatusMatrix() {
  return (
    <table class={TABLE}>
      <thead>
        <tr class="color-muted">
          <th scope="col" class={`${HEADER_CELL} w-24`}>
            <span class="sr-only">Status</span>
          </th>
          <For each={statusMatrix.columns}>
            {(column) => (
              <th scope="col" class={`${HEADER_CELL} font-mono`}>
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
              <th scope="row" class={`${CELL} color-base font-medium font-mono`}>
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
      <td class={`${CELL}  ${CODE}`}>{props.token.name}</td>
      <td class={`${CELL}  ${VALUE}`}>{live.value()}</td>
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
    <table class={TABLE}>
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
          <th scope="col" class={HEADER_CELL}>
            Sample
          </th>
          <th scope="col" class={HEADER_CELL}>
            Class
          </th>
          <th scope="col" class={HEADER_CELL}>
            Value
          </th>
          <Show when={described()}>
            <th scope="col" class={HEADER_CELL}>
              Used for
            </th>
          </Show>
          <th scope="col" class={HEADER_CELL}>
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
                <h3 class="text-xs color-base font-medium font-mono">{`${group.utility}-*`}</h3>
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
  return <CardGrid tokens={shadowRows} look={{property: 'box-shadow', class: 'h-16 rounded-sm bg-raised'}} />
}

export function Fonts() {
  return (
    <CardGrid tokens={fontRows} look={{property: 'font-family', class: 'text-xl color-base', content: () => 'Ag'}} />
  )
}

export function FontSizes() {
  return <TokenTable tokens={fontSizeRows} look={{property: 'font-size', class: 'color-base', content: () => 'Ag'}} />
}

export function Easing() {
  return <TokenTable tokens={easeRows} look={{property: 'transition-timing-function', class: MOTION_SAMPLE}} />
}
