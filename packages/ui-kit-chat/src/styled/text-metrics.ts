import {
  clearCache,
  layout,
  measureNaturalWidth,
  prepareWithSegments,
  type PreparedTextWithSegments,
} from '@chenglou/pretext'
import type {Accessor} from 'solid-js'
import {PromptPresentationSchema, type ChatPart} from '@conciv/types/chat-message-types'
import {defaultGrouper, groupParts, type GroupNode, type Grouping, type Turn} from '../store/grouping.js'
import type {TurnEstimate, TurnEstimator} from '../primitives/thread/turn-estimate.js'
import {
  ANSWER_ACTION_ROW_CLASS,
  ANSWER_CONTENT_SETTLED_CLASS,
  ANSWER_ROW_CLASS,
  ASSISTANT_ROOT_CLASS,
  PROMPT_BODY_CLASS,
  PROMPT_GUTTER_CLASS,
  PROMPT_ROOT_CLASS,
  PROMPT_TEXT_CLASS,
  PROMPT_TIME_CLASS,
  THREAD_COLUMN_CLASS,
  TURN_SPACED_FRAME_CLASS,
} from './turn-classes.js'

const WIDEST_PROMPT = 'Probe '.repeat(200)
const MARKDOWN_SYNTAX = /[*_~`#>[\]|]|\n\s*\n|(^|\n)\s*([-+]\s|\d+[.)]\s|-{3,})/
const PARAGRAPH_BREAK = /\n[^\S\n]*\n+/
const COLLAPSED_TRACE_APPROX_PX = 23
const COLLAPSED_CARD_APPROX_PX = 32
const PROMPT_GAP_PX = 6
const FENCE_BLOCK = /^(```|~~~)[^\n]*\n[\s\S]*?(?:\n\1[^\n]*$|(?![\s\S]))/gm
const FENCE_OPENING = /^(?:```|~~~)[^\n]*\n?/
const FENCE_CLOSING = /\n(?:```|~~~)[^\n]*$/
const MARKDOWN_FENCE_CAP_LINES = 17

type RowStyle = {
  font: string
  letterSpacing: number
  whiteSpace: 'pre-wrap' | 'normal'
  wordBreak: 'keep-all' | 'normal'
  lineHeight: number
  maxWidth: number
  boxSizing: string
  padX: number
  padY: number
  borderX: number
  borderY: number
}

type Metrics = {
  user: RowStyle
  assistant: RowStyle
  turnPadY: number
  assistantRootY: number
  assistantGapY: number
  assistantActionY: number
  paragraphGapY: number
  viewportPadX: number
  columnMaxWidth: number
  columnPadX: number
}

export type TurnEstimatorOptions = {
  grouping?: Accessor<Grouping | undefined>
  exactAllowed?: Accessor<boolean>
  disabled?: Accessor<boolean>
}

function num(value: string): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function measureMaxWidth(element: HTMLElement): number {
  const raw = getComputedStyle(element).maxWidth
  return raw.endsWith('px') ? num(raw) : Number.POSITIVE_INFINITY
}

function readRowStyle(box: HTMLElement, textHolder: HTMLElement): RowStyle {
  const boxStyle = getComputedStyle(box)
  const textStyle = getComputedStyle(textHolder)
  const fontStyle = textStyle.fontStyle === 'normal' ? '' : `${textStyle.fontStyle} `
  const lineHeightRaw = textStyle.lineHeight
  const lineHeight = lineHeightRaw.endsWith('px')
    ? num(lineHeightRaw)
    : textHolder.getBoundingClientRect().height || num(textStyle.fontSize) * 1.2
  return {
    font: `${fontStyle}${textStyle.fontWeight} ${textStyle.fontSize} ${textStyle.fontFamily}`,
    letterSpacing: textStyle.letterSpacing === 'normal' ? 0 : num(textStyle.letterSpacing),
    whiteSpace: textStyle.whiteSpace === 'pre-wrap' ? 'pre-wrap' : 'normal',
    wordBreak: textStyle.wordBreak === 'keep-all' ? 'keep-all' : 'normal',
    lineHeight,
    maxWidth: measureMaxWidth(box),
    boxSizing: boxStyle.boxSizing,
    padX: num(boxStyle.paddingLeft) + num(boxStyle.paddingRight),
    padY: num(boxStyle.paddingTop) + num(boxStyle.paddingBottom),
    borderX: num(boxStyle.borderLeftWidth) + num(boxStyle.borderRightWidth),
    borderY: num(boxStyle.borderTopWidth) + num(boxStyle.borderBottomWidth),
  }
}

function gapBetween(above: HTMLElement, below: HTMLElement): number {
  return Math.max(0, below.getBoundingClientRect().top - above.getBoundingClientRect().bottom)
}

function paragraphNode(): HTMLParagraphElement {
  const paragraph = document.createElement('p')
  paragraph.textContent = 'Probe'
  return paragraph
}

function promptRow(text: string): {row: HTMLDivElement; bubble: HTMLSpanElement; text: HTMLSpanElement} {
  const row = document.createElement('div')
  row.className = PROMPT_ROOT_CLASS
  const gutter = document.createElement('span')
  gutter.className = PROMPT_GUTTER_CLASS
  gutter.textContent = '❯'
  const body = document.createElement('div')
  body.className = PROMPT_BODY_CLASS
  const bubble = document.createElement('span')
  bubble.className = PROMPT_TEXT_CLASS
  const inner = document.createElement('span')
  inner.textContent = text
  bubble.appendChild(inner)
  body.appendChild(bubble)
  const time = document.createElement('span')
  time.className = PROMPT_TIME_CLASS
  time.textContent = '00:00'
  row.append(gutter, body, time)
  return {row, bubble, text: inner}
}

function resolveMetrics(viewport: HTMLElement): Metrics {
  const probe = document.createElement('div')
  probe.setAttribute('data-thread-list', '')
  probe.style.cssText = 'position:absolute;top:0;left:0;right:0;visibility:hidden;pointer-events:none;'
  const column = document.createElement('div')
  column.className = THREAD_COLUMN_CLASS
  probe.appendChild(column)

  const prompt = promptRow('Probe')
  const widestPrompt = promptRow(WIDEST_PROMPT)

  const assistantRoot = document.createElement('div')
  assistantRoot.className = ASSISTANT_ROOT_CLASS
  const answerRow = document.createElement('div')
  answerRow.className = ANSWER_ROW_CLASS
  const answerContent = document.createElement('div')
  answerContent.className = ANSWER_CONTENT_SETTLED_CLASS
  const prose = document.createElement('div')
  prose.className = 'prose-chat'
  const firstParagraph = paragraphNode()
  const secondParagraph = paragraphNode()
  prose.append(firstParagraph, secondParagraph)
  answerContent.appendChild(prose)
  answerRow.appendChild(answerContent)
  const actionRow = document.createElement('div')
  actionRow.className = ANSWER_ACTION_ROW_CLASS
  assistantRoot.append(answerRow, actionRow)

  const frame = document.createElement('div')
  frame.className = TURN_SPACED_FRAME_CLASS

  column.append(prompt.row, widestPrompt.row, assistantRoot, frame)
  viewport.appendChild(probe)

  const viewportStyle = getComputedStyle(viewport)
  const rootStyle = getComputedStyle(assistantRoot)
  const frameStyle = getComputedStyle(frame)
  const rowStyle = readRowStyle(answerRow, firstParagraph)
  const assistant: RowStyle = {...rowStyle, maxWidth: measureMaxWidth(assistantRoot)}
  const columnStyle = getComputedStyle(column)
  const promptChrome = prompt.row.getBoundingClientRect().width - prompt.bubble.getBoundingClientRect().width
  const user: RowStyle = {
    ...readRowStyle(prompt.bubble, prompt.text),
    maxWidth: widestPrompt.row.getBoundingClientRect().width - promptChrome,
  }
  const metrics: Metrics = {
    user,
    assistant,
    turnPadY: num(frameStyle.paddingTop) + num(frameStyle.paddingBottom),
    assistantRootY:
      num(rootStyle.paddingTop) +
      num(rootStyle.paddingBottom) +
      num(rootStyle.borderTopWidth) +
      num(rootStyle.borderBottomWidth),
    assistantGapY: num(rootStyle.rowGap),
    assistantActionY: actionRow.getBoundingClientRect().height,
    paragraphGapY: gapBetween(firstParagraph, secondParagraph),
    viewportPadX: num(viewportStyle.paddingLeft) + num(viewportStyle.paddingRight),
    columnMaxWidth: measureMaxWidth(column),
    columnPadX: num(columnStyle.paddingLeft) + num(columnStyle.paddingRight),
  }
  probe.remove()
  return metrics
}

function contentCap(style: RowStyle, containerWidth: number, fraction: number): number {
  const capOuter = Math.min(containerWidth * fraction, style.maxWidth)
  const chrome = style.padX + style.borderX
  return Math.max(1, style.boxSizing === 'border-box' ? capOuter - chrome : capOuter)
}

function stripMarkdown(content: string): string {
  return content
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, 'x'))
    .replace(/[*_~`#>|]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
}

function readText(part: ChatPart | undefined): string | undefined {
  return part?.type === 'text' ? part.content : undefined
}

type ContentSegment = {kind: 'prose' | 'fence'; text: string}

function splitFences(content: string): ContentSegment[] {
  const segments: ContentSegment[] = []
  let cursor = 0
  for (const match of content.matchAll(FENCE_BLOCK)) {
    const start = match.index
    if (start > cursor) segments.push({kind: 'prose', text: content.slice(cursor, start)})
    segments.push({kind: 'fence', text: match[0]})
    cursor = start + match[0].length
  }
  if (cursor < content.length) segments.push({kind: 'prose', text: content.slice(cursor)})
  return segments
}

function fenceBodyLines(fence: string): number {
  const body = fence.replace(FENCE_OPENING, '').replace(FENCE_CLOSING, '').replace(/\n$/, '')
  return body.length === 0 ? 1 : body.split('\n').length
}

function cappedFenceHeight(fence: string, style: RowStyle): number {
  return Math.min(fenceBodyLines(fence), MARKDOWN_FENCE_CAP_LINES) * style.lineHeight
}

function splitParagraphs(text: string): string[] {
  return text
    .split(PARAGRAPH_BREAK)
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
}

export function createTurnEstimator(
  viewport: Accessor<HTMLElement | undefined>,
  options?: TurnEstimatorOptions,
): TurnEstimator {
  let metrics: Metrics | undefined
  const prepared = new Map<string, PreparedTextWithSegments>()
  let heights = new WeakMap<Turn, {containerWidth: number; estimate: TurnEstimate}>()

  const prepare = (text: string, style: RowStyle): PreparedTextWithSegments => {
    const key = `${style.font} ${text}`
    const cached = prepared.get(key)
    if (cached) return cached
    const next = prepareWithSegments(text, style.font, {
      whiteSpace: style.whiteSpace,
      letterSpacing: style.letterSpacing,
      wordBreak: style.wordBreak,
    })
    prepared.set(key, next)
    return next
  }

  const textHeight = (text: string, style: RowStyle, containerWidth: number, shrinkFraction?: number): number => {
    const preparedText = prepare(text, style)
    const cap = contentCap(style, containerWidth, shrinkFraction ?? 1)
    const width = shrinkFraction === undefined ? cap : Math.min(measureNaturalWidth(preparedText), cap)
    return layout(preparedText, Math.max(1, width), style.lineHeight).height
  }

  const proseHeight = (text: string, style: RowStyle, containerWidth: number, paragraphGapY: number): number => {
    const blocks = splitParagraphs(text)
    if (blocks.length === 0) return 0
    const stacked = blocks.reduce((sum, block) => sum + textHeight(block, style, containerWidth), 0)
    return stacked + paragraphGapY * (blocks.length - 1)
  }

  const estimateUser = (turn: Turn, containerWidth: number): TurnEstimate | undefined => {
    const resolved = metrics
    const style = resolved?.user
    if (!resolved || !style) return undefined
    if (!turn.parts.every((part) => part.type === 'text')) return undefined
    if (turn.messages.some((message) => PromptPresentationSchema.safeParse(message.metadata).success)) return undefined
    const bubbles = turn.parts.map(
      (part) => textHeight(readText(part) ?? '', style, containerWidth, 1) + style.padY + style.borderY,
    )
    if (bubbles.length === 0) return undefined
    const height =
      resolved.turnPadY + bubbles.reduce((sum, bubble) => sum + bubble, 0) + PROMPT_GAP_PX * (bubbles.length - 1)
    return {height, exact: bubbles.length === 1}
  }

  const estimateNode = (node: GroupNode, parts: ChatPart[], resolved: Metrics, width: number): TurnEstimate => {
    if (node.type !== 'part') return {height: COLLAPSED_TRACE_APPROX_PX, exact: false}
    const content = readText(parts[node.index])
    if (content === undefined) return {height: COLLAPSED_CARD_APPROX_PX, exact: false}
    const style = resolved.assistant
    const rowChrome = style.padY + style.borderY
    if (!MARKDOWN_SYNTAX.test(content))
      return {height: rowChrome + proseHeight(content, style, width, resolved.paragraphGapY), exact: true}
    const segments = splitFences(content)
    const stacked = segments.reduce(
      (sum, segment) =>
        sum +
        (segment.kind === 'fence'
          ? cappedFenceHeight(segment.text, style)
          : proseHeight(stripMarkdown(segment.text), style, width, resolved.paragraphGapY)),
      0,
    )
    return {height: rowChrome + stacked + resolved.paragraphGapY * (segments.length - 1), exact: false}
  }

  const nodesFor = (turn: Turn): readonly GroupNode[] => {
    const grouping = options?.grouping?.()
    return groupParts(turn.parts, grouping?.grouper ?? defaultGrouper, grouping?.context ?? {})
  }

  const estimateAssistant = (turn: Turn, containerWidth: number): TurnEstimate | undefined => {
    const resolved = metrics
    if (!resolved) return undefined
    const nodes = nodesFor(turn)
    if (nodes.length === 0) return undefined
    const estimates = nodes.map((node) => estimateNode(node, turn.parts, resolved, containerWidth))
    const content = estimates.reduce((sum, estimate) => sum + estimate.height, 0)
    const answered = turn.parts.some((part) => part.type === 'text' && part.content.trim().length > 0)
    const stackedChildren = nodes.length + (answered ? 1 : 0)
    return {
      height:
        resolved.turnPadY +
        resolved.assistantRootY +
        resolved.assistantGapY * (stackedChildren - 1) +
        (answered ? resolved.assistantActionY : 0) +
        content,
      exact: nodes.length === 1 && estimates.every((estimate) => estimate.exact),
    }
  }

  const resolveContainerWidth = (): number | undefined => {
    const element = viewport()
    if (!element?.isConnected) return undefined
    metrics ??= resolveMetrics(element)
    const containerWidth =
      Math.min(element.clientWidth - metrics.viewportPadX, metrics.columnMaxWidth) - metrics.columnPadX
    return containerWidth > 0 ? containerWidth : undefined
  }

  const computeEstimate = (turn: Turn, containerWidth: number): TurnEstimate | undefined => {
    if (turn.role === 'user') return estimateUser(turn, containerWidth)
    if (turn.role === 'assistant') return estimateAssistant(turn, containerWidth)
    return undefined
  }

  const applyExactPolicy = (estimate: TurnEstimate): TurnEstimate => {
    if (!estimate.exact) return estimate
    const allowExact = options?.exactAllowed?.() ?? true
    return allowExact ? estimate : {height: estimate.height, exact: false}
  }

  const contentEstimate = (turn: Turn, containerWidth: number): TurnEstimate | undefined => {
    const cached = heights.get(turn)
    if (cached?.containerWidth === containerWidth) return cached.estimate
    const estimate = computeEstimate(turn, containerWidth)
    if (!estimate) return undefined
    const resolved = applyExactPolicy(estimate)
    heights.set(turn, {containerWidth, estimate: resolved})
    return resolved
  }

  return {
    estimateTurn: (turn) => {
      if (options?.disabled?.()) return undefined
      const containerWidth = resolveContainerWidth()
      if (containerWidth === undefined) return undefined
      return contentEstimate(turn, containerWidth)
    },
    reset: () => {
      metrics = undefined
      prepared.clear()
      heights = new WeakMap()
      clearCache()
    },
  }
}
