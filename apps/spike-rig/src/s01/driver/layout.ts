import {join, posix} from 'node:path'

export const SPEC_FILE = 'variant.napl'
export const OVERLAY_FILE = 'src/overlay.ts'
export const SNAPSHOT_OVERLAY_FILE = 'overlay.ts'
export const CAPTURE_FILE = 'capture.json'
export const STORED_PAGE_FILE = 'snapshot.mhtml'
export const HEAD_DIR = 'head'
export const CAPTURES_DIR = 'captures'

export type VariantSlot = {runDir: string; pin: string; variantId: string}

export function turnDirName(turnIndex: number): string {
  return `turn-${String(turnIndex).padStart(2, '0')}`
}

export function variantDir(slot: VariantSlot): string {
  return join(slot.runDir, slot.pin, slot.variantId)
}

export function logPath(slot: VariantSlot): string {
  return join(slot.runDir, slot.pin, `${slot.variantId}.jsonl`)
}

export function captureRelativePath(siteKey: string): string {
  return posix.join(CAPTURES_DIR, siteKey, CAPTURE_FILE)
}

export function rebaseOverlayRelativePath(siteKey: string): string {
  return posix.join('rebase', siteKey, SNAPSHOT_OVERLAY_FILE)
}

export function headOverlayRelativePath(): string {
  return posix.join(HEAD_DIR, SNAPSHOT_OVERLAY_FILE)
}
