import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import type {Capture} from '@conciv/grab/capture'
import {compileOverlaySource} from '@internal/overlay/compile'
import type {Overlay} from '@internal/overlay'
import {VARIANT_OVERLAY_FILE} from '@internal/plugin-napl/workspace'
import type {OverlayPreviewOutput} from './contracts/tools.js'

export type PreviewEvent = {overlay: Overlay; warnings: {a11y: string[]; sensitive: string[]}}

export type OverlayPreview = {output: OverlayPreviewOutput; event?: PreviewEvent}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function readOverlaySource(directory: string): Promise<string | undefined> {
  return readFile(join(directory, VARIANT_OVERLAY_FILE), 'utf8').catch((error: unknown) => {
    if (isMissing(error)) return undefined
    throw error
  })
}

export async function previewOverlay(directory: string, capture: Capture | undefined): Promise<OverlayPreview> {
  const source = await readOverlaySource(directory)
  if (source === undefined) {
    return {
      output: {ok: false, errors: [{path: VARIANT_OVERLAY_FILE, message: `${VARIANT_OVERLAY_FILE} does not exist`}]},
    }
  }
  const compiled = compileOverlaySource(source, capture === undefined ? {} : {capture})
  if (!compiled.ok) {
    return {output: {ok: false, errors: compiled.errors.map(({path, message}) => ({path, message}))}}
  }
  return {
    output: {
      ok: true,
      overlayHash: compiled.overlayHash,
      a11yWarnings: compiled.warnings.a11y,
      sensitiveWarnings: compiled.warnings.sensitive,
    },
    event: {overlay: compiled.overlay, warnings: compiled.warnings},
  }
}
