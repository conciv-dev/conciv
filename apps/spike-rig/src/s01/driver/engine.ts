import type naplPlugin from '@internal/plugin-napl'
import type {defineVariantPlugin} from '@internal/plugin-variant'

export type RigPlugin = typeof naplPlugin | ReturnType<typeof defineVariantPlugin>

export type RigEngineStart = {directory: string; plugins: readonly RigPlugin[]}

export type EngineAddress = {apiBase: string; token: string}

export type RigEngine = {address: EngineAddress; stop: () => Promise<void>}

export type StartRigEngine = (start: RigEngineStart) => Promise<RigEngine>
