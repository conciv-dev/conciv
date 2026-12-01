import {createOpaqueType, type OpaqueType} from '@internal/frontend-app-api/opaque'

export type WidgetPanel = {
  open(): Promise<void>
  close(): Promise<void>
  toggle(): Promise<void>
}

export type WidgetEngine = {
  rebind(apiBase: string): Promise<void>
}

export type WidgetApp = {readonly $$type: '@conciv/WidgetApp'}

type OpaqueWidgetAppShape = {
  public: WidgetApp
  versions: {readonly version: 'v1'; readonly panel: WidgetPanel; readonly engine: WidgetEngine}
}

export type InternalWidgetApp = OpaqueWidgetAppShape['public'] & OpaqueWidgetAppShape['versions']

export const OpaqueWidgetApp: OpaqueType<OpaqueWidgetAppShape> = createOpaqueType<OpaqueWidgetAppShape>({
  type: '@conciv/WidgetApp',
  versions: ['v1'],
})
