import {EvlogError} from 'evlog'
import {canvasErrors} from './errors/canvas-errors.js'
import type {ChatCover, ComposeTarget} from './comments-model.js'
import {WhiteboardComposeMachine} from './comment-compose-machine.js'
import type {ElementRect, Grab} from '@conciv/frontend-plugin-api/grab'
import {type BaseContext, createSimpleContext} from '@conciv/frontend-plugin-api'
import {type Accessor, batch, createMemo, createSignal, onCleanup, untrack} from 'solid-js'

type ComposeSteps = {
  readonly pick: () => Promise<Grab | null>
  readonly canvasOpen: () => boolean
  readonly added: () => void
  readonly unbound: () => void
}

export type CommentCompose = {
  readonly view: Accessor<{
    idle: boolean
    anchor: ElementRect | undefined
    canComment: boolean
    hidesChat: boolean
  }>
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
  let answering: ((text: string) => void) | undefined
  let binding: ((bound: ChatCover) => void) | undefined
  const closing = new AbortController()

  const view = createMemo(() => {
    const current = phase()
    const comments = cover()
    return {
      idle: current.status === 'idle',
      anchor: WhiteboardComposeMachine.selectComposing(current)?.anchor,
      canComment: comments !== undefined,
      hidesChat: Boolean(comments?.threadOpen() || comments?.inboxOpen() || comments?.prompting()),
    }
  })

  const composeRoom = (): string | undefined => WhiteboardComposeMachine.selectComposing(untrack(phase))?.room

  const dispatch = (event: Parameters<typeof WhiteboardComposeMachine.transitionCompose>[1]): void => {
    if (closing.signal.aborted) return
    const previous = untrack(phase)
    const next = WhiteboardComposeMachine.transitionCompose(previous, event)

    if (next !== previous) setPhase(next)
  }

  const bind = (next: ChatCover | undefined): void =>
    batch(() => {
      setCover(() => next)
      const room = composeRoom()
      const waiting = answering

      if (waiting && leftRoom(next, room)) {
        answering = undefined
        waiting('')
      }

      const binder = binding

      if (binder && coversRoom(next, room)) {
        binding = undefined
        binder(next)
      }
    })

  const answerOrLeave = (room: string | undefined): Promise<string> => {
    if (leftRoom(untrack(cover), room)) return Promise.resolve('')
    const waiting = Promise.withResolvers<string>()
    answering = waiting.resolve
    return waiting.promise
  }

  const boundCover = async (room: string | undefined): Promise<ChatCover> => {
    const current = untrack(cover)

    if (coversRoom(current, room)) return current
    const signal = AbortSignal.any([closing.signal, AbortSignal.timeout(input.bindDeadlineMs)])

    if (signal.aborted) throw canvasErrors.COMMENTS_UNBOUND()
    const waiting = Promise.withResolvers<ChatCover>()
    const giveUp = (): void => waiting.reject(canvasErrors.COMMENTS_UNBOUND())
    signal.addEventListener('abort', giveUp, {once: true})
    binding = waiting.resolve
    try {
      return await waiting.promise
    } finally {
      signal.removeEventListener('abort', giveUp)
      binding = undefined
    }
  }

  const compose = async (steps: ComposeSteps): Promise<void> => {
    const room = untrack(cover)?.room
    const grab = await batch(() => {
      dispatch({type: 'started'})
      return steps.pick()
    }).catch((error: unknown) => {
      input.log.warn({message: 'the element pick failed', action: 'whiteboard', error})
      return null
    })

    if (!grab || closing.signal.aborted) return
    const anchor = grab.rect ?? FALLBACK_ANCHOR
    const target = readComposeTarget(anchor, grab)
    const answer = await batch(() => {
      dispatch({type: 'picked', target, anchor, room})
      return answerOrLeave(room)
    })
    const text = answer.trim()

    if (!text || closing.signal.aborted) return
    const bound = await boundCover(room)

    if (closing.signal.aborted) return
    const reveal = steps.canvasOpen()
    bound.addComment(target, text, reveal)
    if (!reveal) steps.added()
  }

  const start = (steps: ComposeSteps): void => {
    if (untrack(phase).status !== 'idle' || closing.signal.aborted) return
    void compose(steps)
      .catch((error: unknown) => {
        if (closing.signal.aborted) return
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
        answering = undefined
        binding = undefined
        dispatch({type: 'finished'})
      })
  }

  const answer = (text: string): void => {
    const waiting = answering

    if (!waiting || !WhiteboardComposeMachine.selectComposing(untrack(phase))) return
    answering = undefined
    waiting(text)
  }

  onCleanup(() => {
    closing.abort()
    answering?.('')
    answering = undefined
  })

  return {view, bind, start, answer}
}

export const {use: useCommentCompose, provider: CommentComposeProvider} = createSimpleContext({
  name: 'CommentCompose',
  init: (props: {compose: CommentCompose}): CommentCompose => untrack(() => props.compose),
})
