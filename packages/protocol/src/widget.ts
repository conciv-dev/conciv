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

export function createPanelProxy() {
  let target: PanelDefinition | undefined
  let kept: WidgetPanelCommand | undefined
  const ready = Promise.withResolvers<void>()
  return {
    run: (command: WidgetPanelCommand): Promise<void> => {
      if (target) return target[command]()
      kept = command
      return Promise.resolve()
    },
    setTarget: (controls: PanelDefinition) => {
      target = controls
      if (kept) controls[kept]().catch(reportError)
      kept = undefined
      ready.resolve()
      return () => {
        if (target === controls) target = undefined
      }
    },
    ready: ready.promise,
  }
}
