export interface Panel {
  open(): Promise<void>
  close(): Promise<void>
  toggle(): Promise<void>
}

export interface Engine {
  rebind(input: {apiBase: string}): Promise<void>
}

export interface WidgetApi {
  panel: Panel
  engine: Engine
}

export type WidgetRpc = <Ref extends keyof WidgetApi>(ref: Ref) => WidgetApi[Ref]
