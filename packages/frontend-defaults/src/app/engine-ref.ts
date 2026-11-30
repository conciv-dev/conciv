import type {RouterHistory} from '@tanstack/solid-router'
import type {EngineConnection} from '@conciv/client'
import {createOpaqueType, type OpaqueType} from '@internal/frontend-app-api/opaque'

type OpaqueEngineRefShape = {
  public: {readonly $$type: '@conciv/EngineRef'}
  versions: {
    readonly version: 'v1'
    readonly apiBase: string
    readonly connection: EngineConnection
    readonly history?: RouterHistory
    readonly drive?: boolean
  }
}

export type EngineRef = OpaqueEngineRefShape['public']

export const OpaqueEngineRef: OpaqueType<OpaqueEngineRefShape> = createOpaqueType<OpaqueEngineRefShape>({
  type: '@conciv/EngineRef',
  versions: ['v1'],
})
