import type {Fingerprint, ReresolveRecord, Resolution, Verdict} from '../../../src/s03/anchors/records.js'

export function seen(tag: string, text: string, path: string): Fingerprint {
  return {tag, text, path}
}

export function resolved(status: 'applied' | 'moved', fingerprint: Fingerprint): Resolution {
  return {status, fingerprint}
}

export const GONE: Resolution = {status: 'missing', fingerprint: null}

export type SiteSpec = {siteKey: string; count: number}

function opIdFor(siteIndex: number, position: number): string {
  return `r${String(siteIndex * 100 + Math.floor(position / 10) + 1).padStart(3, '0')}.${position % 10}`
}

function recordFor(siteKey: string, opId: string, verdict: Verdict): ReresolveRecord {
  const before = seen('li', `${siteKey} ${opId}`, 'body > ul > li:nth-of-type(1)')
  if (verdict === 'missing') return {opId, siteKey, day0: resolved('applied', before), dayN: GONE, verdict}
  if (verdict === 'UNDECIDED: day0-missing') return {opId, siteKey, day0: GONE, dayN: GONE, verdict}
  const status = verdict === 'moved' ? 'moved' : 'applied'
  const after = verdict === 'wrong-element' ? seen('span', 'other', 'body > footer > span:nth-of-type(1)') : before
  return {opId, siteKey, day0: resolved('applied', before), dayN: resolved(status, after), verdict}
}

export function syntheticRecords(
  sites: readonly SiteSpec[],
  extra: readonly {verdict: Verdict; count: number}[] = [],
): ReresolveRecord[] {
  const resolvedOps = sites.flatMap((site, siteIndex) =>
    Array.from({length: site.count}, (_, position) =>
      recordFor(site.siteKey, opIdFor(siteIndex, position), position % 2 === 0 ? 'applied' : 'moved'),
    ),
  )
  const first = sites[0]?.siteKey ?? 'site-a'
  const extras = extra.flatMap((entry, kind) =>
    Array.from({length: entry.count}, (_, position) => recordFor(first, opIdFor(9 - kind, position), entry.verdict)),
  )
  return [...resolvedOps, ...extras]
}

export const BEFORE = seen('li', 'Item 03 Buy 03', 'body > ul > li:nth-of-type(3)')

export const THREE_SITES: readonly SiteSpec[] = [
  {siteKey: 'docs-c', count: 30},
  {siteKey: 'news-b', count: 30},
  {siteKey: 'shop-a', count: 30},
]
