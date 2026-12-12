import type {ExcalidrawElement, OrderedExcalidrawElement} from '@excalidraw/excalidraw/element/types'
import type {ExcalidrawElementSkeleton} from '@excalidraw/excalidraw/data/transform'
import {isPlainObject, keyBy, pickBy} from 'es-toolkit'
import {z} from 'zod'
import {EvlogError, type Log} from 'evlog'
import {canvasErrors} from './errors/canvas-errors.js'
import {svgErrors} from './errors/svg-errors.js'
import type {WhiteboardDb} from './whiteboard-db.js'
import {json, type ElementRow, type JsonValue, type PendingRow} from './rows.js'
import {validateSvg} from './svg-caps.js'
import {WhiteboardDrain} from './drain.js'
import {causeFrom} from './errors/cause.js'
import {sleep} from './lifetime.js'

type ReplayStep<Result> = {elementId: string; write: () => Result}

export async function replayDraft<Result>(
  steps: readonly ReplayStep<Result>[],
  skipped: Promise<void>,
  signal: AbortSignal,
): Promise<Result[]> {
  const perStep = Math.max(60, Math.min(3000 / Math.max(steps.length, 1), 400))
  const written: Result[] = []
  for (const [index, step] of steps.entries()) {
    if (index > 0) await Promise.race([sleep(perStep, signal), skipped])
    if (signal.aborted) return written
    written.push(step.write())
  }
  return written
}

export type SceneElement = OrderedExcalidrawElement
type Versioned = Pick<SceneElement, 'id' | 'version' | 'versionNonce'>
type Versions = Readonly<Partial<Record<string, number>>>

const sceneElement = z.custom<SceneElement>(isPlainObject)
const asScene = (data: JsonValue): SceneElement => sceneElement.parse(data)

export function makeSceneVersions() {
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

  return {seed, acceptRemote, takeLocal}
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

async function buildSkeletons(row: PendingRow, log: Log): Promise<ExcalidrawElementSkeleton[]> {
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
  return failure instanceof Error ? failure.message : String(failure)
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
  readonly skipOnPointer: (signal: AbortSignal) => Promise<void>
  readonly drawAt: (point: {x: number; y: number}) => void
}

export function makeCanvasPending(
  db: WhiteboardDb,
  canvas: CanvasPort,
  options: {removeRetryMs: number; log: Log; signal: AbortSignal},
) {
  const {log} = options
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
      log.error({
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
      const skeletons = await buildSkeletons(row, log)
      if (signal.aborted) return
      await db.bulkUpsertElements(
        row.stage === 'draft' ? 'draft' : 'live',
        elementsToRows(db.room, canvas.toElements(skeletons)),
      )
    } catch (failure) {
      if (signal.aborted) return
      log.error({
        message: 'draining a pending row failed',
        action: 'whiteboard',
        kind: row.kind,
        rowId: row.id,
        error: failure,
      })
      await replyDrawFailure(row, readFailureReason(failure))
    }
  }

  const replayDrafts = async (signal: AbortSignal): Promise<void> => {
    const drafts = await db.listElements('draft')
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
    const written = await replayDraft(steps, canvas.skipOnPointer(signal), signal)
    if (signal.aborted) return
    await Promise.all(written.map((transaction) => transaction.when('settled')))
    if (signal.aborted) return
    await db.bulkDeleteElements(
      'draft',
      drafts.map((draft) => draft.elementId),
    )
  }

  const commitPending = async (row: PendingRow, signal: AbortSignal): Promise<void> => {
    const done = new AbortController()
    try {
      await replayDrafts(AbortSignal.any([signal, done.signal]))
    } catch (failure) {
      if (!signal.aborted)
        log.error({message: 'committing a pending row failed', action: 'whiteboard', rowId: row.id, error: failure})
      throw failure
    } finally {
      done.abort()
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
    const payload = await exportReply(scope).catch((failure: unknown) => {
      log.error({message: 'canvas_export render failed', action: 'whiteboard', error: failure})
      return {error: 'export render failed', reason: readFailureReason(failure)}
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
  const drain = WhiteboardDrain.makePendingDrain(
    {
      claim: async (row) => (await db.claimPending(row.id)).claimed,
      perform: async (row, signal) => handlers[row.kind]?.(row, signal),
      remove: async (row) => {
        try {
          if (db.canvasPending.has(row.id)) await db.canvasPending.delete(row.id).when('settled')
        } catch (cause) {
          throw canvasErrors.REMOVE_FAILED({id: row.id, ...causeFrom(cause)})
        }
      },
    },
    options,
  )
  return {
    see: (rows: readonly PendingRow[]) => drain.see(rows.filter((row) => handlers[row.kind] !== undefined)),
  }
}
