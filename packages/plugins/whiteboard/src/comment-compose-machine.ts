import type {ElementRect} from '@conciv/frontend-plugin-api/grab'
import type {ComposeTarget} from './comments-model.js'

export * as WhiteboardComposeMachine from './comment-compose-machine.js'

export type Composing = {
  readonly status: 'composing'
  readonly target: ComposeTarget
  readonly anchor: ElementRect
  readonly room: string | undefined
}

export type ComposePhase = {readonly status: 'idle'} | {readonly status: 'picking'} | Composing

type ComposeEvent =
  | {readonly type: 'started'}
  | {
      readonly type: 'picked'
      readonly target: ComposeTarget
      readonly anchor: ElementRect
      readonly room: string | undefined
    }
  | {readonly type: 'finished'}

export const initialCompose: ComposePhase = {status: 'idle'}

export function transitionCompose(phase: ComposePhase, event: ComposeEvent): ComposePhase {
  if (event.type === 'finished') return initialCompose
  if (event.type === 'started') return phase.status === 'idle' ? {status: 'picking'} : phase
  if (phase.status !== 'picking') return phase
  return {status: 'composing', target: event.target, anchor: event.anchor, room: event.room}
}

export function selectComposing(phase: ComposePhase): Composing | undefined {
  return phase.status === 'composing' ? phase : undefined
}
