import {createMemo, createSignal, Show, splitProps, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {isEqual} from 'es-toolkit'
import {OutsideCallMetadataSchema, type ToolCallPart, type ToolResultPart} from '@conciv/types/chat-message-types'
import type {ToolCardProps, ToolViewCtx} from '@conciv/types/tool-view-types'
import type {EmbeddedBody, ToolCardEntry, ToolCardView, ToolUIComponent} from '../primitives/define-toolkit.js'
import {ToolFallback} from './tool-fallback.js'
import {findToolEntry} from '../primitives/define-toolkit.js'
import {
  genericRowProjection,
  headerRowProjection,
  type EmbeddedCardHeader,
  type ToolRowProjection,
} from '../primitives/tool-row.js'
import {MetaToolCard, metaToolHasEmbeddedBody} from './meta-tool-card.js'
import {toolFallbackHasEmbeddedBody} from './tool-fallback.js'
import {genericToolRowProjection} from './generic-tool-headline.js'
import {CardChromeProvider, ToolPartProvider, type EmbeddedHeaderChannel} from './card-chrome.js'
import {TraceToolRow} from '../../styled/trace/trace-row.js'
import {toolStatus} from '../primitives/tool-status.js'
import {stoppedMessage} from '../primitives/tool-util.js'
import {QUIET_TEXT_CLASS} from '../primitives/tool-presentation.js'
import {TraceBodyFrame, type TraceOutputTone} from '../../styled/trace/output-block.js'

export type ToolCallCardProps = Omit<ToolCardProps, 'addResult'> & {
  tools?: () => ToolCardEntry[]

  fallback?: ToolCardView
}

export type CardBodyQuery = {
  part: ToolCallPart
  result: ToolResultPart | undefined
  ctx: ToolViewCtx
  tools: readonly ToolCardEntry[]
  fallback: ToolCardView | undefined
}

export function cardRendersEmbeddedBody(query: CardBodyQuery): EmbeddedBody {
  const entry = findToolEntry(query.tools, query.part)
  if (entry) return entry.hasEmbeddedBody(query.part, query.result, query.ctx)
  if (query.ctx.catalog.meta(query.part.name)) return metaToolHasEmbeddedBody(query.part, query.result, query.ctx)
  const fallback = query.fallback?.hasEmbeddedBody ?? toolFallbackHasEmbeddedBody
  return fallback(query.part, query.result, query.ctx)
}

export function ToolCallCard(props: ToolCallCardProps): JSX.Element {
  const duration = (): number | undefined => props.durationMs
  return (
    <ToolPartProvider callId={props.part.id} duration={duration}>
      <ToolCardView {...props} />
    </ToolPartProvider>
  )
}

function ToolCardView(props: ToolCallCardProps): JSX.Element {
  const render = (): ToolUIComponent => {
    const card = findToolEntry(props.tools?.(), props.part)?.render
    if (card) return card
    if (props.ctx.catalog.meta(props.part.name)) return MetaToolCard
    return props.fallback?.render ?? ToolFallback
  }
  return (
    <Dynamic
      component={render()}
      part={props.part}
      result={props.result}
      ctx={props.ctx}
      addResult={(value) => props.ctx.addResult(props.part.id, value)}
      durationMs={props.durationMs}
    />
  )
}

export type ToolTraceRowProps = ToolCallCardProps & {ring?: boolean; tagged?: boolean}

export function ToolTraceRow(props: ToolTraceRowProps): JSX.Element {
  const [local] = splitProps(props, ['part', 'result', 'ctx', 'tools', 'fallback', 'durationMs', 'ring', 'tagged'])
  const [cardHeader, setCardHeader] = createSignal<{read: () => EmbeddedCardHeader}>()
  const publishHeader: EmbeddedHeaderChannel = (read) => {
    const published = {read}
    setCardHeader(published)
    return () => setCardHeader((current) => (current === published ? undefined : current))
  }
  const projection = createMemo(
    (): ToolRowProjection => {
      const rowProps = {part: local.part, result: local.result, ctx: local.ctx}
      const published = cardHeader()
      if (published) return headerRowProjection(published.read(), rowProps)
      if (local.ctx.catalog.meta(local.part.name)) return genericRowProjection(rowProps)
      return genericToolRowProjection(rowProps)
    },
    undefined,
    {equals: isEqual},
  )
  const tag = createMemo(() => (local.tagged ? outsideTag(local.part) : undefined))
  const rowLine = () => `${projection().target} ${projection().meta ?? ''}`
  const bodyTone = (): TraceOutputTone => (projection().mark === 'fail' ? 'error' : 'normal')
  const embeddedCard = (): JSX.Element => (
    <CardChromeProvider
      value="embedded"
      headerChannel={publishHeader}
      rowLine={rowLine}
      duration={() => local.durationMs}
    >
      <ToolCardView
        part={local.part}
        result={local.result}
        ctx={local.ctx}
        durationMs={local.durationMs}
        tools={local.tools}
        fallback={local.fallback}
      />
    </CardChromeProvider>
  )
  const embeddedBody = createMemo(() =>
    cardRendersEmbeddedBody({
      part: local.part,
      result: local.result,
      ctx: local.ctx,
      tools: local.tools?.() ?? [],
      fallback: local.fallback,
    }),
  )
  const framed = () => embeddedBody() !== false
  const entry = createMemo(() => findToolEntry(local.tools?.(), local.part))
  const stopText = createMemo(() =>
    toolStatus(local.part, local.result) === 'cancelled' ? stoppedMessage(local.part.name) : '',
  )
  const cardBody = (): JSX.Element => (
    <TraceBodyFrame tone={bodyTone()} chrome={framed() && !entry()?.bareBody}>
      {embeddedCard()}
      <Show when={stopText()}>{(text) => <p class={QUIET_TEXT_CLASS}>{text()}</p>}</Show>
    </TraceBodyFrame>
  )
  return (
    <TraceToolRow
      projection={projection()}
      ring={local.ring ?? true}
      body={cardBody}
      foldable={framed() || stopText().length > 0}
      keepCardHeader
      defaultOpen={embeddedBody() === true && stopText().length === 0}
      tag={tag()}
      icon={entry()?.icon}
    />
  )
}

export function outsideTag(part: ToolCallPart): string | undefined {
  const marker = OutsideCallMetadataSchema.safeParse(part.metadata)
  if (!marker.success) return undefined
  return `from ${marker.data.conciv.client ?? 'outside agent'}`
}
