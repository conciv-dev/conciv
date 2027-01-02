import {z} from 'zod'
import {EvlogError} from 'evlog'
import {validateSvg} from './svg-caps.js'
import {WhiteboardDrain} from './drain.js'
import {errorMessage} from '@conciv/errors'
import {causeFrom} from './errors/cause.js'
import {svgErrors} from './errors/svg-errors.js'
import type {WhiteboardDb} from './whiteboard-db.js'
import {canvasErrors} from './errors/canvas-errors.js'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {delay, isPlainObject, keyBy, noop, omit, pickBy} from 'es-toolkit'
import {type ElementRow, json, type JsonValue, type PendingRow} from './rows.js'
import type {ExcalidrawElementSkeleton} from '@excalidraw/excalidraw/data/transform'
import type {ExcalidrawElement, OrderedExcalidrawElement} from '@excalidraw/excalidraw/element/types'

type ReplayStep<Result> = {elementId: string; write: () => Result}

type ReplayPacing = {readonly skipped: AbortSignal; readonly stopped: AbortSignal}

export async function replayDraft<Result>(
  steps: readonly ReplayStep<Result>[],
  pacing: ReplayPacing,
): Promise<Result[]> {
  const perStep = Math.max(60, Math.min(3000 / Math.max(steps.length, 1), 400))
  const written: Result[] = []
  for (const [index, step] of steps.entries()) {
    if (index > 0) await delay(perStep, {signal: pacing.skipped}).catch(noop)
    if (pacing.stopped.aborted) return written
    written.push(step.write())
  }
  return written
}

export type SceneElement = OrderedExcalidrawElement
type Versioned = Pick<SceneElement, 'id' | 'version' | 'versionNonce'>
type Versions = Readonly<Partial<Record<string, number>>>

const sceneElement = z.custom<SceneElement>(isPlainObject)
const asScene = (data: JsonValue): SceneElement => sceneElement.parse(data)

export function createSceneVersions() {
  let versions: Versions = {}
  const known = (current: Versions, elementId: string): number => current[elementId] ?? -1

  const seed = (rows: readonly ElementRow[]): void => {
    versions = Object.fromEntries(rows.map((row) => [row.elementId, row.version]))
  }

  const acceptRemote = (rows: readonly ElementRow[], shown: readonly Versioned[]): boolean => {
    const current = versions
    const incoming = keyBy(rows, (row) => row.elementId)
    const showing = keyBy(shown, (element) => element.id)
    const lostTie = (row: ElementRow): boolean => {
      const element = showing[row.elementId]
      return element?.version === row.version && element.versionNonce !== asScene(row.data).versionNonce
    }
    const changed =
      rows.some((row) => known(current, row.elementId) < row.version || lostTie(row)) ||
      Object.keys(current).some((elementId) => incoming[elementId] === undefined)
    versions = {
      ...pickBy(current, (_version, elementId) => incoming[elementId] !== undefined),
      ...Object.fromEntries(rows.map((row) => [row.elementId, Math.max(known(current, row.elementId), row.version)])),
    }
    return changed
  }

  const takeLocal = <Element extends Versioned>(elements: readonly Element[]): readonly Element[] => {
    const current = versions
    const changed = elements.filter((element) => known(current, element.id) < element.version)
    versions = {...current, ...Object.fromEntries(changed.map((element) => [element.id, element.version]))}
    return changed
  }

  const forget = (elementId: string): void => {
    versions = omit(versions, [elementId])
  }

  return {seed, acceptRemote, takeLocal, forget}
}

const asJson = (element: ExcalidrawElement): JsonValue => json.parse(JSON.parse(JSON.stringify(element)))
export const rowsToScene = (rows: readonly ElementRow[]): SceneElement[] => rows.map((row) => asScene(row.data))
export const elementsToRows = (room: string, elements: readonly ExcalidrawElement[]): ElementRow[] =>
  elements.map((element) => ({room, elementId: element.id, data: asJson(element), version: element.version}))

type ExportScope = 'live' | 'draft' | 'both'

const skeleton = z.custom<ExcalidrawElementSkeleton>(isPlainObject)
const SkeletonsPayload = z.object({elements: z.array(skeleton)})
const ScenePoint = z.object({x: z.number(), y: z.number()})
const MermaidPayload = z.object({source: z.string()})
const SvgPayload = z.object({svg: z.string(), x: z.number(), y: z.number(), width: z.number(), roughness: z.number()})
const ExportPayload = z.object({requestId: z.string(), scope: z.enum(['live', 'draft', 'both'])})

const withStableIds = (skeletons: ExcalidrawElementSkeleton[], rowId: string): ExcalidrawElementSkeleton[] =>
  skeletons.map((item, index) => (item.id ? item : {...item, id: `${rowId}-${index}`}))

async function buildSkeletons(row: PendingRow, log: BaseContext['log']): Promise<ExcalidrawElementSkeleton[]> {
  if (row.kind === 'mermaid') {
    const {parseMermaidToExcalidraw} = await import('@excalidraw/mermaid-to-excalidraw')
    const {source} = MermaidPayload.parse(row.payload)
    const parsed = await parseMermaidToExcalidraw(source, {maxEdges: 500})
    return withStableIds(parsed.elements, row.id)
  }
  if (row.kind === 'svg') {
    const {svgToSkeletons} = await import('./svg-convert.js')
    const {svg, x, y, width, roughness} = SvgPayload.parse(row.payload)
    validateSvg(svg)
    const skeletons = svgToSkeletons(svg, {x, y, width, roughness, log})
    if (!skeletons.length) throw svgErrors.NOTHING_DRAWABLE()
    return withStableIds(skeletons, row.id)
  }
  return withStableIds(SkeletonsPayload.parse(row.payload).elements, row.id)
}

function readFailureReason(failure: unknown): string {
  if (EvlogError.isEvlogError(failure) && failure.fix) return `${failure.message}: ${failure.fix}`
  return errorMessage(failure)
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

export type CanvasPort = {
  readonly toElements: (skeletons: ExcalidrawElementSkeleton[]) => readonly ExcalidrawElement[]
  readonly liveElements: () => readonly SceneElement[] | undefined
  readonly render: (elements: readonly SceneElement[]) => Promise<Blob>
  readonly skipOnPointer: (skip: () => void) => () => void
  readonly drawAt: (point: {x: number; y: number}) => void
}

export function createCanvasPending(db: WhiteboardDb, canvas: CanvasPort, input: {readonly log: BaseContext['log']}) {
  const replyDrawFailure = async (row: PendingRow, reason: string): Promise<void> => {
    try {
      await db.canvasReplies
        .insert({
          id: crypto.randomUUID(),
          room: db.room,
          requestId: row.id,
          kind: 'draw',
          payload: {error: reason},
        })
        .when('settled')
    } catch (error) {
      input.log.error({
        message: 'the failure of a pending row could not be answered',
        action: 'whiteboard',
        kind: row.kind,
        rowId: row.id,
        error,
      })
    }
  }

  const drawPending = async (row: PendingRow, signal: AbortSignal): Promise<void> => {
    try {
      const skeletons = await buildSkeletons(row, input.log)
      if (signal.aborted) return
      const rows = elementsToRows(db.room, canvas.toElements(skeletons))
      await db.bulkUpsertElements(row.stage === 'draft' ? 'draft' : 'live', rows)
    } catch (error) {
      if (signal.aborted) return
      input.log.error({
        message: 'draining a pending row failed',
        action: 'whiteboard',
        kind: row.kind,
        rowId: row.id,
        error,
      })
      await replyDrawFailure(row, readFailureReason(error))
    }
  }

  const replayWhileSkippable = async <Written>(
    steps: readonly ReplayStep<Written>[],
    signal: AbortSignal,
  ): Promise<Written[]> => {
    const skipping = new AbortController()
    const skip = (): void => skipping.abort()
    const stopSkipping = canvas.skipOnPointer(skip)
    signal.addEventListener('abort', skip, {once: true})
    if (signal.aborted) skip()
    try {
      return await replayDraft(steps, {skipped: skipping.signal, stopped: signal})
    } finally {
      signal.removeEventListener('abort', skip)
      stopSkipping()
    }
  }

  const publishDraft = async <Written extends {when: (status: 'settled') => Promise<unknown>}>(
    steps: readonly ReplayStep<Written>[],
    written: readonly Written[],
  ): Promise<void> => {
    const settled = await Promise.allSettled(written.map((transaction) => transaction.when('settled')))
    const failed = settled.flatMap((result, index) =>
      result.status === 'rejected' ? [{elementId: steps[index]?.elementId ?? '', reason: result.reason}] : [],
    )
    if (failed.length)
      throw new AggregateError(
        failed.map((failure) => failure.reason),
        `the draft elements ${failed.map((failure) => failure.elementId).join(', ')} were not published`,
      )
  }

  const commitPending = async (row: PendingRow, signal: AbortSignal): Promise<void> => {
    try {
      const drafts = await db.listElements('draft', signal)
      if (signal.aborted) return
      const steps = drafts.map((draft) => ({
        elementId: draft.elementId,
        write: () => {
          const point = ScenePoint.safeParse(draft.data)
          if (point.success) canvas.drawAt(point.data)
          return db.canvasElements.utils.write({
            room: db.room,
            elementId: draft.elementId,
            data: draft.data,
            version: draft.version,
          })
        },
      }))
      const written = await replayWhileSkippable(steps, signal)
      if (signal.aborted) return
      await publishDraft(steps, written)
      if (signal.aborted) return
      await db.bulkDeleteElements(
        'draft',
        drafts.map((draft) => draft.elementId),
      )
    } catch (error) {
      if (signal.aborted) return
      input.log.error({message: 'committing a pending row failed', action: 'whiteboard', rowId: row.id, error})
      throw error
    }
  }

  const draftExportElements = async (scope: ExportScope): Promise<SceneElement[]> => {
    if (scope === 'live') return []
    await db.canvasDraftElements.preload()
    return rowsToScene([...db.canvasDraftElements.state.values()])
  }

  const exportReply = async (scope: ExportScope): Promise<JsonValue> => {
    const live = canvas.liveElements()
    if (scope !== 'draft' && !live) throw canvasErrors.NOT_ATTACHED({scope})
    const elements = [...(scope === 'draft' ? [] : (live ?? [])), ...(await draftExportElements(scope))]
    const blob = await canvas.render(elements)
    const bytes = await blob.arrayBuffer()
    return {dataBase64: toBase64(new Uint8Array(bytes))}
  }

  const exportPending = async (row: PendingRow, signal: AbortSignal): Promise<void> => {
    const {requestId, scope} = ExportPayload.parse(row.payload)
    const payload = await exportReply(scope).catch((error: unknown) => {
      if (!signal.aborted) input.log.error({message: 'the canvas export render failed', action: 'whiteboard', error})
      return {error: 'export render failed', reason: readFailureReason(error)}
    })
    if (signal.aborted) return
    db.canvasReplies.insert({id: crypto.randomUUID(), room: db.room, requestId, kind: 'export', payload})
  }

  const handlers: Partial<Record<PendingRow['kind'], (row: PendingRow, signal: AbortSignal) => Promise<void>>> = {
    skeletons: drawPending,
    mermaid: drawPending,
    svg: drawPending,
    commit: commitPending,
    export: exportPending,
  }
  const drain = WhiteboardDrain.createPendingDrain(
    {
      claim: (row, signal) => db.claimPending(row.id, signal).then(({claimed}) => claimed),
      perform: (row, signal) => handlers[row.kind]?.(row, signal) ?? Promise.resolve(),
      remove: async (row, signal) => {
        try {
          if (db.canvasPending.has(row.id)) await db.canvasPending.delete(row.id).when('settled')
        } catch (cause) {
          if (signal.aborted) return
          throw canvasErrors.REMOVE_FAILED({id: row.id, ...causeFrom(cause)})
        }
      },
    },
    input,
  )
  return {
    see: (rows: readonly PendingRow[]) => drain.see(rows.filter((row) => handlers[row.kind] !== undefined)),
  }
}
