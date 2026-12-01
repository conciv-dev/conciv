import {groupBySite, isSiteStorageKey, VARIANTS_KEY} from './storage.js'
import type {Variant} from './types.js'

const RUNTIME_FILE = 'overlay-runtime.global.js'
const CONTENT_FILE = 'content.js'
const SCRIPT_ID = 'conciv-overlay'

function patterns(variants: readonly Variant[]): string[] {
  return [...new Set(variants.flatMap((variant) => variant.match))]
}

export async function syncRegistrations(variants: readonly Variant[]): Promise<void> {
  const matches = patterns(variants.filter((variant) => variant.enabled))
  await chrome.scripting.unregisterContentScripts()
  if (matches.length === 0) return
  await chrome.scripting.registerContentScripts([
    {
      id: SCRIPT_ID,
      matches,
      js: [RUNTIME_FILE, CONTENT_FILE],
      runAt: 'document_start',
      world: 'ISOLATED',
      persistAcrossSessions: true,
    },
  ])
}

export async function writeVariants(variants: readonly Variant[]): Promise<void> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(null)
  const stale = Object.keys(stored).filter(isSiteStorageKey)
  await chrome.storage.local.remove(stale)
  await chrome.storage.local.set({[VARIANTS_KEY]: variants, ...groupBySite(variants)})
  await syncRegistrations(variants)
}
