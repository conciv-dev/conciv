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
