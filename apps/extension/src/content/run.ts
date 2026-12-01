import type * as Runtime from '@internal/overlay-runtime'
import {matchesUrl} from '../match-pattern.js'
import {hasDomOps, readSiteStorageKeys, readVariantList} from '../storage.js'
import type {AppliedReport, ApplyTiming, OpHealth, Variant} from '../types.js'

declare const __concivOverlay: typeof Runtime

export const GUARD_CAP_MS = 100
const GUARD_CSS = 'html { opacity: 0 !important }'
const SETTLE_FRAMES = 2

type Reporter = {variantId: string; latest: OpHealth[]; settled: boolean; timing: ApplyTiming}

function insertGuard(): () => void {
  const style = document.createElement('style')
  style.textContent = GUARD_CSS
  const parent = document.head ?? document.documentElement
  parent.append(style)
  return () => style.remove()
}

function selectVariants(items: Record<string, unknown>): Variant[] {
  const url = new URL(location.href)
  return Object.values(items)
    .flatMap(readVariantList)
    .filter((variant) => variant.match.some((pattern) => matchesUrl(pattern, url)))
    .filter((variant, index, all) => all.findIndex((other) => other.variantId === variant.variantId) === index)
}

function whenLoaded(): Promise<void> {
  if (document.readyState === 'complete') return Promise.resolve()
  return new Promise((resolve) => addEventListener('load', () => resolve(), {once: true}))
}

function nextFrames(count: number): Promise<void> {
  if (count === 0) return Promise.resolve()
  return new Promise((resolve) => requestAnimationFrame(() => resolve(nextFrames(count - 1))))
}

function send(reporter: Reporter): void {
  const report: AppliedReport = {variantId: reporter.variantId, health: reporter.latest, timing: reporter.timing}
  void chrome.runtime.sendMessage({type: 'overlay.applied', report})
}

function apply(variant: Variant): Reporter {
  const reporter: Reporter = {
    variantId: variant.variantId,
    latest: [],
    settled: false,
    timing: {storageReadMs: 0, appliedAtMs: 0},
  }
  __concivOverlay.applyOverlay(document, variant.overlay, {
    mode: 'live',
    observe: hasDomOps(variant),
    onHealth: (health) => {
      reporter.latest = health
      if (reporter.settled) send(reporter)
    },
  })
  return reporter
}

function settle(reporters: readonly Reporter[], timing: ApplyTiming): void {
  for (const reporter of reporters) {
    reporter.timing = timing
    reporter.settled = true
    send(reporter)
  }
}

export function runContent(): void {
  const started = performance.now()
  const removeGuard = insertGuard()
  const cap = setTimeout(removeGuard, GUARD_CAP_MS)
  const finish = () => {
    clearTimeout(cap)
    removeGuard()
  }
  chrome.storage.local.get(readSiteStorageKeys(location.hostname)).then((items: Record<string, unknown>) => {
    const storageReadMs = performance.now() - started
    const reporters = selectVariants(items).map(apply)
    const timing = {storageReadMs, appliedAtMs: performance.now() - started}
    finish()
    void whenLoaded()
      .then(() => nextFrames(SETTLE_FRAMES))
      .then(() => settle(reporters, timing))
  }, finish)
}
