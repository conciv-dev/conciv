import {z} from 'zod'
import type {WidgetPanelCommand} from '@conciv/types/event-bus'

/** @internal */
export interface Engine {
  readonly $$type: '@conciv/Engine'
}

export interface PanelDefinition {
  open(): Promise<void>
  close(): Promise<void>
  toggle(): Promise<void>
}

export interface WidgetApi {
  panel: PanelDefinition
}

export type WidgetRpc = <Ref extends keyof WidgetApi>(ref: Ref) => WidgetApi[Ref]

export const WidgetPanelCommandSchema = z.enum(['open', 'close', 'toggle']) satisfies z.ZodType<WidgetPanelCommand>

export type PanelProxy = ReturnType<typeof createPanelProxy>

function reportPanelError(error: unknown): void {
  if (typeof reportError === 'function') reportError(error)
}

export function createPanelProxy() {
  let target: PanelDefinition | undefined
  const kept: WidgetPanelCommand[] = []
  const ready = Promise.withResolvers<void>()
  let tail: Promise<void> = Promise.resolve()
  const chain = (command: WidgetPanelCommand, controls: PanelDefinition): Promise<void> => {
    tail = tail.then(() => controls[command]()).catch(reportPanelError)
    return tail
  }
  return {
    run: (command: WidgetPanelCommand): Promise<void> => {
      if (target) return chain(command, target)
      kept.push(command)
      return Promise.resolve()
    },
    setTarget: (controls: PanelDefinition) => {
      target = controls
      for (const command of kept) void chain(command, controls)
      kept.length = 0
      ready.resolve()
      return () => {
        if (target === controls) target = undefined
      }
    },
    ready: ready.promise,
  }
}
