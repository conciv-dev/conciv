import {createSignal, onCleanup, untrack, type Accessor} from 'solid-js'
import {withTimeout} from 'es-toolkit'
import {EvlogError} from 'evlog'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {ElementRect, Grab} from '@conciv/frontend-plugin-api/grab'
import type {ChatCover, ComposeTarget} from './comments-model.js'
import {WhiteboardComposeMachine} from './comment-compose-machine.js'
import {canvasErrors} from './errors/canvas-errors.js'

type ComposeSteps = {
  readonly pick: () => Promise<Grab | null>
  readonly canvasOpen: () => boolean
  readonly added: () => void
  readonly unbound: () => void
}

export type CommentCompose = {
  readonly phase: Accessor<WhiteboardComposeMachine.ComposePhase>
  readonly cover: Accessor<ChatCover | undefined>
  readonly bind: (cover: ChatCover | undefined) => void
  readonly start: (steps: ComposeSteps) => void
  readonly answer: (text: string) => void
}

const FALLBACK_ANCHOR: ElementRect = {x: 80, y: 80, width: 0, height: 0}

function readComposeTarget(anchor: ElementRect, grab: Grab): ComposeTarget {
  return {
    source: grab.source ? {file: grab.source.filePath, line: grab.source.lineNumber} : null,
    screen: {x: anchor.x + anchor.width / 2, y: anchor.y + anchor.height / 2},
  }
}

function coversRoom(cover: ChatCover | undefined, room: string | undefined): cover is ChatCover {
  return cover !== undefined && (room === undefined || cover.room === room)
}

function leftRoom(cover: ChatCover | undefined, room: string | undefined): boolean {
  return room !== undefined && cover !== undefined && cover.room !== room
}

function unbound(error: unknown): boolean {
  return EvlogError.isEvlogError(error) && error.code === canvasErrors.COMMENTS_UNBOUND.code
}

export function createCommentCompose(input: {
  readonly bindDeadlineMs: number
  readonly log: BaseContext['log']
}): CommentCompose {
  const [phase, setPhase] = createSignal(WhiteboardComposeMachine.initialCompose)
  const [cover, setCover] = createSignal<ChatCover | undefined>(undefined)
  let answering:
    | {readonly token: string; readonly room: string | undefined; readonly settle: (text: string) => void}
    | undefined
  let binding: {readonly room: string | undefined; readonly settle: (bound: ChatCover) => void} | undefined
  const closing = new AbortController()
  let running = false
  let disposed = false

  const dispatch = (event: Parameters<typeof WhiteboardComposeMachine.transitionCompose>[1]): void => {
    if (disposed) return
    const previous = untrack(phase)
    const next = WhiteboardComposeMachine.transitionCompose(previous, event)

    if (next !== previous) setPhase(next)
  }

  const bind = (next: ChatCover | undefined): void => {
    setCover(() => next)
    const waiting = answering

    if (waiting && leftRoom(next, waiting.room)) {
      answering = undefined
      waiting.settle('')
    }

    const binder = binding

    if (binder && coversRoom(next, binder.room)) {
      binding = undefined
      binder.settle(next)
    }
  }

  const answerOrLeave = (token: string, room: string | undefined): Promise<string> => {
    if (leftRoom(untrack(cover), room)) return Promise.resolve('')
    const waiting = Promise.withResolvers<string>()
    answering = {token, room, settle: waiting.resolve}
    return waiting.promise
  }

  const boundCover = async (room: string | undefined): Promise<ChatCover> => {
    const current = untrack(cover)

    if (coversRoom(current, room)) return current
    const signal = closing.signal

    if (signal.aborted) throw canvasErrors.COMMENTS_UNBOUND()
    const waiting = Promise.withResolvers<ChatCover>()
    const stopWaiting = (): void => waiting.reject(canvasErrors.COMMENTS_UNBOUND())
    signal.addEventListener('abort', stopWaiting, {once: true})
    binding = {room, settle: waiting.resolve}
    try {
      return await withTimeout(() => waiting.promise, input.bindDeadlineMs, {signal})
    } catch {
      throw canvasErrors.COMMENTS_UNBOUND()
    } finally {
      signal.removeEventListener('abort', stopWaiting)
      binding = undefined
    }
  }

  const compose = async (steps: ComposeSteps): Promise<void> => {
    const room = untrack(cover)?.room
    dispatch({type: 'started'})
    const grab = await steps.pick().catch((error: unknown) => {
      input.log.warn({message: 'the element pick failed', action: 'whiteboard', error})
      return null
    })

    if (!grab) return
    const anchor = grab.rect ?? FALLBACK_ANCHOR
    const target = readComposeTarget(anchor, grab)
    const token = crypto.randomUUID()
    dispatch({type: 'picked', target, anchor, token})
    const text = (await answerOrLeave(token, room)).trim()

    if (!text) return
    const bound = await boundCover(room)
    const reveal = steps.canvasOpen()
    bound.addComment(target, text, reveal)
    if (!reveal) steps.added()
  }

  const start = (steps: ComposeSteps): void => {
    if (running || disposed) return
    running = true
    void compose(steps)
      .catch((error: unknown) => {
        if (disposed) return
        if (!unbound(error)) {
          input.log.error({message: 'the whiteboard comment was not added', action: 'whiteboard', error})
          return
        }
        input.log.warn({
          message: 'the comments never bound, the comment was not added',
          action: 'whiteboard',
          error,
        })
        steps.unbound()
      })
      .finally(() => {
        running = false
        answering = undefined
        binding = undefined
        dispatch({type: 'finished'})
      })
  }

  const answer = (text: string): void => {
    const waiting = answering

    if (!waiting || WhiteboardComposeMachine.selectToken(untrack(phase)) !== waiting.token) return
    answering = undefined
    waiting.settle(text)
  }

  onCleanup(() => {
    disposed = true
    answering?.settle('')
    answering = undefined
    closing.abort()
  })

  return {phase, cover, bind, start, answer}
}
