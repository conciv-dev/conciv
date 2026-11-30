import type {Capture} from '@conciv/grab/capture'
import type {Overlay} from './schema.js'

export type CompileErrorCode =
  | 'not-literal'
  | 'bad-import'
  | 'bad-export'
  | 'schema'
  | 'unsafe-html'
  | 'size'
  | 'sensitive-block'

export type CompileError = {path: string; message: string; code: CompileErrorCode}

export type CompileWarnings = {a11y: string[]; sensitive: string[]}

export type CompileResult =
  | {ok: true; overlay: Overlay; overlayHash: string; warnings: CompileWarnings}
  | {ok: false; errors: CompileError[]}

export type CompileOptions = {capture?: Capture}

export const COMPILE_MAX_ERRORS = 50
export const OVERLAY_SOURCE_MAX_BYTES = 1048576
export const OVERLAY_SOURCE_MAX_DEPTH = 32
export const OVERLAY_SOURCE_MAX_BRACKETS = 2048
