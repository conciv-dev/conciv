import {readHostKey, readHostKeys} from './match-pattern.js'
import type {Variant} from './types.js'

const SITE_PREFIX = 'site:'

export const VARIANTS_KEY = 'variants'

function siteStorageKey(hostKey: string): string {
  return `${SITE_PREFIX}${hostKey}`
}

export function readSiteStorageKeys(hostname: string): string[] {
  return readHostKeys(hostname).map(siteStorageKey)
}

export function isSiteStorageKey(key: string): boolean {
  return key.startsWith(SITE_PREFIX)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOverlayShape(value: unknown): value is Variant['overlay'] {
  return isRecord(value) && value.v === 1 && Array.isArray(value.ops)
}

function isVariant(value: unknown): value is Variant {
  return (
    isRecord(value) &&
    typeof value.variantId === 'string' &&
    typeof value.name === 'string' &&
    typeof value.enabled === 'boolean' &&
    Array.isArray(value.match) &&
    value.match.every((pattern) => typeof pattern === 'string') &&
    isOverlayShape(value.overlay)
  )
}

export function hasDomOps(variant: Variant): boolean {
  return variant.overlay.ops.length > 0
}

export function readVariantList(value: unknown): Variant[] {
  return Array.isArray(value) ? value.filter(isVariant) : []
}

export function groupBySite(variants: readonly Variant[]): Record<string, Variant[]> {
  const sites: Record<string, Variant[]> = {}
  for (const variant of variants.filter((entry) => entry.enabled)) {
    for (const hostKey of new Set(variant.match.flatMap((pattern) => readHostKey(pattern) ?? []))) {
      const key = siteStorageKey(hostKey)
      sites[key] = [...(sites[key] ?? []), variant]
    }
  }
  return sites
}
