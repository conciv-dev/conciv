import {createSignal, untrack} from 'solid-js'
import type {Log} from 'evlog'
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

const FALLBACK_ANCHOR: ElementRect = {x: 80, y: 80, width: 0, height: 0}

function readComposeTarget(anchor: ElementRect, grab: Grab): ComposeTarget {
  return {
    source: grab.source ? {file: grab.source.filePath, line: grab.source.lineNumber} : null,
    screen: {x: anchor.x + anchor.width / 2, y: anchor.y + anchor.height / 2},
  }
}

export function makeCommentCompose(options: {bindDeadlineMs: number; log: Log; signal: AbortSignal}) {
  const {log, signal} = options
  const [phase, setPhase] = createSignal<WhiteboardComposeMachine.ComposePhase>(WhiteboardComposeMachine.initialCompose)
  const [cover, setCover] = createSignal<ChatCover | undefined>()
  const coverWaiters = new Set<(current: ChatCover | undefined) => void>()
  const step = (event: Parameters<typeof WhiteboardComposeMachine.transitionCompose>[1]): void => {
    setPhase((current) => WhiteboardComposeMachine.transitionCompose(current, event))
  }
  let running = false

  const waitForCover = <A>(read: (current: ChatCover | undefined) => A | undefined, until: AbortSignal) =>
    new Promise<A>((resolve, reject) => {
      const settle = (): void => {
        coverWaiters.delete(check)
        until.removeEventListener('abort', stop)
      }
      const check = (current: ChatCover | undefined): void => {
        const value = read(current)
        if (value === undefined) return
        settle()
        resolve(value)
      }
      const stop = (): void => {
        settle()
        reject(until.reason)
      }
      if (until.aborted) return reject(until.reason)
      until.addEventListener('abort', stop)
      coverWaiters.add(check)
      check(untrack(cover))
    })

  const compose = async (steps: ComposeSteps): Promise<void> => {
    const room = cover()?.room
    step({type: 'started'})
    const grab = await steps.pick().catch((error: unknown) => {
      log.warn({message: '[whiteboard] the element pick failed', action: 'whiteboard', error})
      return null
    })
    if (!grab || signal.aborted) return
    const anchor = grab.rect ?? FALLBACK_ANCHOR
    const target = readComposeTarget(anchor, grab)
    const reply = Promise.withResolvers<string>()
    step({type: 'picked', target, anchor, reply: reply.resolve})
    const left = new AbortController()
    const roomLeft = waitForCover(
      (current) => (room !== undefined && current !== undefined && current.room !== room ? '' : undefined),
      AbortSignal.any([signal, left.signal]),
    )
    const text = (await Promise.race([reply.promise, roomLeft]).finally(() => left.abort())).trim()
    if (!text) return
    const deadline = AbortSignal.timeout(options.bindDeadlineMs)
    const bound = await waitForCover(
      (current) => (current !== undefined && (room === undefined || current.room === room) ? current : undefined),
      AbortSignal.any([signal, deadline]),
    ).catch((error: unknown) => {
      if (!deadline.aborted || signal.aborted) throw error
      return undefined
    })
    if (!bound) {
      log.warn({
        message: '[whiteboard] the comments never bound, the comment was not added',
        action: 'whiteboard',
        error: canvasErrors.COMMENTS_UNBOUND(),
      })
      return steps.unbound()
    }
    const reveal = steps.canvasOpen()
    bound.addComment(target, text, reveal)
    if (!reveal) steps.added()
  }

  return {
    phase,
    cover,
    bind: (next: ChatCover | undefined): void => {
      setCover(() => next)
      coverWaiters.forEach((check) => check(next))
    },
    start: (steps: ComposeSteps): void => {
      if (running || signal.aborted) return
      running = true
      void compose(steps)
        .catch((error: unknown) => {
          if (!signal.aborted) throw error
        })
        .finally(() => {
          running = false
          step({type: 'finished'})
        })
    },
    answer: (text: string): void => WhiteboardComposeMachine.selectReply(phase())?.(text),
  }
}
