/** @internal */
export interface Engine {
  readonly $$type: '@conciv/Engine'
}

export interface PanelDefinition {
  open(): Promise<void>
  close(): Promise<void>
  toggle(): Promise<void>
  quickTerminal: {
    open(): Promise<void>
    close(): Promise<void>
    toggle(): Promise<void>
  }
}

export interface EngineDefinition {
  rebind(input: {apiBase: string}): Promise<void>
}

export interface WidgetApi {
  panel: PanelDefinition
  engine: EngineDefinition
}

export type WidgetRpc = <Ref extends keyof WidgetApi>(ref: Ref) => WidgetApi[Ref]
