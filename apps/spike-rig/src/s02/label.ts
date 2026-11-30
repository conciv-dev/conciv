import type {Decision} from './evaluate.js'
import {SITE_COUNT, type SiteMeasurement} from './model.js'

export type LabelInput = {sites: 'pilot' | 'roster'; checkOnly: boolean; quietLease: boolean}

function notLiveNote(sites: readonly SiteMeasurement[]): string {
  const unverified = sites.filter((site) => !site.verifiedAgainstLiveSite).length
  if (unverified === 0) return ''
  return ` NOT-LIVE: ${unverified} of ${sites.length} overlays are not verified against the live Site, so this result is not binding.`
}

function baseLabel(input: LabelInput, sites: readonly SiteMeasurement[]): string {
  if (input.sites === 'pilot') {
    return `NON-BINDING pilot: ${sites.length} local fixture Sites served from the worktree, never a third-party page. The four S-02 predicates need ${SITE_COUNT} Sites, so each is UNDECIDED here and the numbers below are not evidence for G-02.4.`
  }
  if (sites.length !== SITE_COUNT || input.checkOnly) {
    return `NON-BINDING partial roster run: ${sites.length} of ${SITE_COUNT} Sites${input.checkOnly ? ', applicability check only (no loads)' : ''}.`
  }
  return `Roster run of ${SITE_COUNT} Sites. quietLease ${input.quietLease ? 'asserted by the operator flag' : 'not asserted'}.`
}

export function labelFor(input: LabelInput, sites: readonly SiteMeasurement[]): string {
  return `${baseLabel(input, sites)}${notLiveNote(sites)}`
}

export function notesFor(label: string, decisions: readonly Decision[]): string {
  const undecided = decisions.filter((decision) => decision.pass === 'UNDECIDED')
  if (undecided.length === 0) return label
  return `${label} UNDECIDED reasons: ${undecided.map((decision) => `${decision.id}: ${decision.reasons.join(', ')}`).join('; ')}.`
}
