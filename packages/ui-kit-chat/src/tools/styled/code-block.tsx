import {createContext, lazy, Show, splitProps, Suspense, useContext, type JSX} from 'solid-js'
import {PlainTextFallbackContext} from '../../styled/markdown-context.js'
import {cva} from 'class-variance-authority'
import ChevronDown from 'lucide-solid/icons/chevron-down'
import ChevronUp from 'lucide-solid/icons/chevron-up'
import ChevronsDownUp from 'lucide-solid/icons/chevrons-down-up'
import ChevronsUpDown from 'lucide-solid/icons/chevrons-up-down'
import {
  Button,
  ClipboardCopyButton,
  Collapsible,
  ScrollArea,
  Tooltip,
  TruncatedText,
  type ClipboardCopyLabels,
} from '@conciv/ui-kit-system'
import {countLabel} from '../primitives/tool-row.js'
import {CLAMP_LINES, ClampFade, createClamp, type Clamp, type TraceClampSize} from '../../styled/trace/clamp.js'
import {chatKitErrors} from '@conciv/errors'
import {FOCUS_INSET} from '../../styled/classes.js'
import {FoldIndicator} from '../../styled/trace/trace-row.js'

function loadCodeDiffView() {
  return import('./code-diff-view.js')
}

const CodeView = lazy(() => loadCodeDiffView().then((view) => ({default: view.CodeView})))

const CodeStreamView = lazy(() => loadCodeDiffView().then((view) => ({default: view.CodeStreamView})))

const FileDiffView = lazy(() => loadCodeDiffView().then((view) => ({default: view.FileDiffView})))

export function preloadCodeViews(): void {
  void CodeView.preload()
  void CodeStreamView.preload()
  void FileDiffView.preload()
}

function PlainCode(props: {class: string; text: string}): JSX.Element {
  const plainText = useContext(PlainTextFallbackContext)
  return (
    <Show when={plainText}>
      <pre class={`${props.class} whitespace-pre-wrap`}>{props.text}</pre>
    </Show>
  )
}

export const SUNKEN_SURFACE = 'bg-sunken border border-base rounded-sm'

const PAINTLESS_HIGHLIGHT = '[--shiki-background:transparent]'

const NO_GAPS = '[--diffs-gap-block:0rem] [--diffs-gap-inline:0rem]'
const HEADED_GAP = '[--diffs-gap-block:0.5rem]'

const BOX_BASE = 'relative block w-full min-w-0 overflow-hidden border rounded-sm'
const BOX = `${BOX_BASE} bg-sunken [--clamp-fade-from:var(--chat-sunken)]`
const BOX_FOLD = `${BOX_BASE} [--clamp-fade-from:var(--chat-fill)]`
const BOX_TONE: Record<CodeBlockTone, string> = {
  normal: 'border-base',
  error: 'border-transparent',
}
const VIEWPORT = `relative min-w-0 overflow-hidden ${NO_GAPS} peer-data-[code-corner]:pe-14 peer-data-[code-header]:[--diffs-gap-block:0.5rem] peer-data-[code-header]:[--diffs-gap-inline:0.5rem]`
const VIEWPORT_UNDER_HEADER =
  'relative min-w-0 overflow-hidden [--diffs-gap-block:0.5rem] [--diffs-gap-inline:0.5rem] border-t border-base'
const CORNER_ACTIONS = 'peer absolute top-1 end-1 z-code-actions flex items-center gap-0.5'
const HEADER_ACTIONS = 'flex flex-none items-center gap-0.5'
const ACTION_BUTTON = 'shrink-0'
const EXPAND_BUTTON = '*:font-mono tabular-nums'
const EXPAND_ICON = 'size-3.5'
const HEADER_ROW_FOLD = 'peer box-border flex items-center min-w-0 pad-optical-1.5 text-xs leading-4'
const HEADER_ROW = `${HEADER_ROW_FOLD} border-b border-base`
const HEADER_TEXT: Record<CodeBlockTone, string> = {
  normal: 'text-cap-box flex-1 min-w-0 text-xs leading-4 font-mono color-muted',
  error: 'text-cap-box flex-1 min-w-0 text-xs leading-4 font-mono color-error',
}
const TITLE_ROW = 'flex flex-1 min-w-0 items-center gap-1.5 color-faint'
const TITLE_TRIGGER = `group/row ${TITLE_ROW} self-stretch text-start cursor-pointer select-none ${FOCUS_INSET}`
const CODE_CONTENT = `block w-full min-w-0 ${PAINTLESS_HIGHLIGHT} font-mono`
const STANDALONE_LINE = `overflow-auto whitespace-nowrap ${NO_GAPS}`

const TEXT_SIZE = {
  xs: 'text-xs leading-chat-gutter',
  sm: 'text-sm',
}

const CODE_TEXT_SIZE = {
  xs: TEXT_SIZE.xs,
  sm: 'text-sm leading-5',
}

const CAP: Record<'headed' | 'plain', Record<TraceClampSize, string>> = {
  headed: {default: 'max-h-[calc(2.5rem+11lh)]', tall: 'max-h-[calc(2.5rem+17lh)]'},
  plain: {default: 'max-h-11lh', tall: 'max-h-17lh'},
}

type CodeBlockTone = 'normal' | 'error'

type CodeSize = 'xs' | 'sm'

type HeightCap = 'result' | 'log' | 'scroll' | 'none'

type CodeFile = {name: string; lang?: string; contents: string}

type OverflowLabel = (hiddenLines: number) => string

const CLAMP_SIZE: Record<Exclude<HeightCap, 'none'>, TraceClampSize> = {result: 'default', log: 'tall', scroll: 'tall'}

const diffBlock = cva(`block w-full min-w-0 ${PAINTLESS_HIGHLIGHT} ${HEADED_GAP} font-mono`, {
  variants: {size: CODE_TEXT_SIZE},
  defaultVariants: {size: 'xs'},
})

type CodeBlockContextValue = {
  clamp: Clamp
  label: () => string
  text: () => string
  tone: () => CodeBlockTone
  size: () => CodeSize
  cap: () => HeightCap
  clampSize: () => TraceClampSize
  overflowLabel: () => OverflowLabel | undefined
  collapsed: () => boolean
}

const CodeBlockContext = createContext<CodeBlockContextValue>()

const HeaderPlacement = createContext(false)

function useCodeBlock(): CodeBlockContextValue {
  const block = useContext(CodeBlockContext)
  if (!block) throw chatKitErrors.CODE_BLOCK_OUTSIDE()
  return block
}

function linesLabel(hiddenLines: number): string {
  return countLabel(hiddenLines, 'more line', 'more lines')
}

function expandLabel(clamp: Clamp, overflowLabel: OverflowLabel | undefined): string {
  return clamp.expanded() ? 'Show less' : (overflowLabel ?? linesLabel)(clamp.hiddenLines())
}

function HeaderExpand(props: {clamp: Clamp; overflowLabel?: OverflowLabel}): JSX.Element {
  return (
    <Button
      variant="ghost"
      size="xs"
      class={EXPAND_BUTTON}
      aria-expanded={props.clamp.expanded()}
      onClick={() => props.clamp.toggle()}
    >
      <Show when={props.clamp.expanded()} fallback={<ChevronDown class={EXPAND_ICON} aria-hidden="true" />}>
        <ChevronUp class={EXPAND_ICON} aria-hidden="true" />
      </Show>
      {expandLabel(props.clamp, props.overflowLabel)}
    </Button>
  )
}

export type CodeBlockProps = {
  text: string
  label: string
  lines?: number
  maxHeight?: HeightCap
  tone?: CodeBlockTone
  size?: CodeSize
  overflowLabel?: OverflowLabel
  collapsed?: boolean
  class?: string
  children: JSX.Element
}

export function CodeBlock(props: CodeBlockProps): JSX.Element {
  const [local] = splitProps(props, [
    'text',
    'label',
    'lines',
    'maxHeight',
    'tone',
    'size',
    'overflowLabel',
    'collapsed',
    'class',
    'children',
  ])
  const cap = (): HeightCap => local.maxHeight ?? 'result'
  const clampSize = (): TraceClampSize => {
    const current = cap()
    return current === 'none' ? 'default' : CLAMP_SIZE[current]
  }
  const clamp = createClamp({
    lines: () => (cap() === 'none' || cap() === 'scroll' ? 0 : (local.lines ?? local.text.split('\n').length)),
    shownLines: () => CLAMP_LINES[clampSize()],
  })
  const block: CodeBlockContextValue = {
    clamp,
    label: () => local.label,
    text: () => local.text,
    tone: () => local.tone ?? 'normal',
    size: () => local.size ?? 'xs',
    cap,
    clampSize,
    overflowLabel: () => local.overflowLabel,
    collapsed: () => local.collapsed === true,
  }
  const boxClass = () =>
    `${block.collapsed() ? BOX_FOLD : BOX}  ${BOX_TONE[block.tone()]}  ${TEXT_SIZE[block.size()]}  ${local.class ?? ''}`
  return (
    <CodeBlockContext.Provider value={block}>
      <Show
        when={block.collapsed()}
        fallback={
          <div class={boxClass()} role="group" aria-label={local.label} data-code-surface="" data-agent-hidden="">
            {local.children}
          </div>
        }
      >
        <Collapsible.Root
          class={boxClass()}
          role="group"
          aria-label={local.label}
          data-code-surface=""
          data-agent-hidden=""
        >
          {local.children}
        </Collapsible.Root>
      </Show>
    </CodeBlockContext.Provider>
  )
}

export function CodeBlockHeader(props: {children: JSX.Element}): JSX.Element {
  const block = useCodeBlock()
  return (
    <HeaderPlacement.Provider value={true}>
      <div class={block.collapsed() ? HEADER_ROW_FOLD : HEADER_ROW} data-code-header="">
        {props.children}
      </div>
    </HeaderPlacement.Provider>
  )
}

export function CodeBlockTitle(props: {icon?: JSX.Element; children: string}): JSX.Element {
  const block = useCodeBlock()
  return (
    <Show
      when={block.collapsed()}
      fallback={
        <span class={TITLE_ROW}>
          {props.icon}
          <TruncatedText class={HEADER_TEXT[block.tone()]} text={props.children} />
        </span>
      }
    >
      <Collapsible.Trigger class={TITLE_TRIGGER}>
        {props.icon}
        <TruncatedText class={HEADER_TEXT[block.tone()]} text={props.children} />
        <FoldIndicator />
      </Collapsible.Trigger>
    </Show>
  )
}

export function CodeBlockActions(props: {children?: JSX.Element}): JSX.Element {
  const block = useCodeBlock()
  const inHeader = useContext(HeaderPlacement)
  return (
    <div class={inHeader ? HEADER_ACTIONS : CORNER_ACTIONS} data-code-corner={inHeader ? undefined : ''}>
      <Show when={block.clamp.overflowing() || block.clamp.expanded()}>
        <Show
          when={inHeader}
          fallback={
            <Tooltip.Root>
              <Tooltip.Trigger
                asChild={(triggerProps) => (
                  <Button
                    {...triggerProps({onClick: () => block.clamp.toggle()})}
                    variant="ghost"
                    size="icon-xs"
                    class={ACTION_BUTTON}
                    aria-label={expandLabel(block.clamp, undefined)}
                    aria-expanded={block.clamp.expanded()}
                  >
                    <Show when={block.clamp.expanded()} fallback={<ChevronsUpDown aria-hidden="true" />}>
                      <ChevronsDownUp aria-hidden="true" />
                    </Show>
                  </Button>
                )}
              />
              <Tooltip.Content>{expandLabel(block.clamp, undefined)}</Tooltip.Content>
            </Tooltip.Root>
          }
        >
          <HeaderExpand clamp={block.clamp} overflowLabel={block.overflowLabel()} />
        </Show>
      </Show>
      {props.children}
    </div>
  )
}

export function CodeBlockCopyButton(props: {
  labels?: Partial<ClipboardCopyLabels>
  resetMs?: number
  writeText?: (text: string) => Promise<void>
}): JSX.Element {
  const block = useCodeBlock()
  return (
    <ClipboardCopyButton
      text={block.text()}
      size="icon-xs"
      class={ACTION_BUTTON}
      labels={props.labels}
      resetMs={props.resetMs}
      writeText={props.writeText}
    />
  )
}

export function CodeBlockViewport(props: {headed?: boolean; children: JSX.Element}): JSX.Element {
  const block = useCodeBlock()
  const capClass = () => CAP[props.headed === true ? 'headed' : 'plain'][block.clampSize()]
  const base = () => (block.collapsed() ? VIEWPORT_UNDER_HEADER : VIEWPORT)
  const viewportClass = () => (block.cap() === 'none' || block.clamp.expanded() ? base() : `${base()} ${capClass()}`)
  const clampedViewport = () => (
    <div ref={block.clamp.mountViewport} class={viewportClass()} data-code-viewport="">
      <div ref={block.clamp.observeContent} class="min-w-0">
        {props.children}
      </div>
      <ClampFade clamp={block.clamp} />
    </div>
  )
  const scrollViewport = () => (
    <ScrollArea.Root class={base()}>
      <ScrollArea.Viewport
        class={`${capClass()} w-full scrollbar-hidden ${FOCUS_INSET}`}
        role="group"
        tabIndex={0}
        aria-label={`${block.label()} code`}
        data-code-viewport=""
      >
        <ScrollArea.Content>{props.children}</ScrollArea.Content>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar>
        <ScrollArea.Thumb />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  )
  const viewport = () => (block.cap() === 'scroll' ? scrollViewport() : clampedViewport())
  return (
    <Show when={block.collapsed()} fallback={viewport()}>
      <Collapsible.Content>{viewport()}</Collapsible.Content>
    </Show>
  )
}

export function CodeBlockContent(props: {file: CodeFile; wrap?: boolean; lineNumbers?: boolean}): JSX.Element {
  const block = useContext(CodeBlockContext)
  const view = (contentClass: string) => (
    <Suspense fallback={<PlainCode class={contentClass} text={props.file.contents} />}>
      <CodeView
        class={contentClass}
        file={props.file}
        wrap={props.wrap ?? true}
        lineNumbers={props.lineNumbers ?? false}
      />
    </Suspense>
  )
  return (
    <Show when={block} fallback={view(`${CODE_CONTENT} ${CODE_TEXT_SIZE.xs} ${STANDALONE_LINE}`)}>
      {(current) => (
        <CodeBlockViewport>{view(`${CODE_CONTENT} ${CODE_TEXT_SIZE[current().size()]}`)}</CodeBlockViewport>
      )}
    </Show>
  )
}

export function CodeBlockStream(props: {file: CodeFile}): JSX.Element {
  const block = useCodeBlock()
  const contentClass = () => `${CODE_CONTENT} ${CODE_TEXT_SIZE[block.size()]}`
  return (
    <CodeBlockViewport>
      <Suspense fallback={<PlainCode class={contentClass()} text={props.file.contents} />}>
        <CodeStreamView class={contentClass()} file={props.file} />
      </Suspense>
    </CodeBlockViewport>
  )
}

export function diffBlockClass(size: CodeSize = 'xs', class_?: string): string {
  return `${diffBlock({size})} max-h-80 overflow-auto ${SUNKEN_SURFACE} ${class_ ?? ''}`
}

export function DiffBlock(props: {
  file: {name: string; before: string; after: string; lang?: string}
  size?: CodeSize
  class?: string
}): JSX.Element {
  const [local] = splitProps(props, ['file', 'size', 'class'])
  const oldFile = (): CodeFile => ({name: local.file.name, contents: local.file.before, lang: local.file.lang})
  const newFile = (): CodeFile => ({name: local.file.name, contents: local.file.after, lang: local.file.lang})
  return (
    <CodeBlock label={local.file.name} text={local.file.after} maxHeight="log" size={local.size} class={local.class}>
      <CodeBlockViewport headed>
        <Suspense fallback={<PlainCode class={diffBlock({size: local.size ?? 'xs'})} text={local.file.after} />}>
          <FileDiffView
            class={diffBlock({size: local.size ?? 'xs'})}
            oldFile={oldFile()}
            newFile={newFile()}
            headerMetadata={
              <HeaderPlacement.Provider value={true}>
                <CodeBlockActions>
                  <CodeBlockCopyButton />
                </CodeBlockActions>
              </HeaderPlacement.Provider>
            }
          />
        </Suspense>
      </CodeBlockViewport>
    </CodeBlock>
  )
}
