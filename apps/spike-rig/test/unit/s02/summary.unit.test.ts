import {describe, expect, test} from 'vitest'
import {evaluatePredicates} from '../../../src/s02/evaluate.js'
import {labelFor, notesFor, type LabelInput} from '../../../src/s02/label.js'
import {buildSummary} from '../../../src/s02/summary.js'
import {twentySites} from '../../utils/s02/measurements.js'

describe('a result says what it cannot support', () => {
  const roster: LabelInput = {sites: 'roster', checkOnly: false, quietLease: true, cold: 10, warm: 10}
  const pilot: LabelInput = {sites: 'pilot', checkOnly: false, quietLease: false, cold: 10, warm: 10}

  test.for([
    {name: 'a roster run of verified overlays', input: roster, unverified: 0, notLive: null, loadsNote: false},
    {
      name: 'a roster run of unverified overlays',
      input: roster,
      unverified: 20,
      notLive: 'NOT-LIVE: 20 of 20',
      loadsNote: false,
    },
    {
      name: 'a roster run with one unverified overlay',
      input: roster,
      unverified: 1,
      notLive: 'NOT-LIVE: 1 of 20',
      loadsNote: false,
    },
    {
      name: 'a pilot of unverified overlays',
      input: pilot,
      unverified: 20,
      notLive: 'NOT-LIVE: 20 of 20',
      loadsNote: false,
    },
    {
      name: 'three cold and two warm loads',
      input: {...roster, cold: 3, warm: 2},
      unverified: 0,
      notLive: null,
      loadsNote: true,
    },
    {name: 'ten cold and nine warm loads', input: {...roster, warm: 9}, unverified: 0, notLive: null, loadsNote: true},
    {name: 'nine cold and ten warm loads', input: {...roster, cold: 9}, unverified: 0, notLive: null, loadsNote: true},
    {
      name: 'a check-only run that loads nothing',
      input: {...roster, checkOnly: true, cold: 0, warm: 0},
      unverified: 0,
      notLive: null,
      loadsNote: false,
    },
  ])('$name', ({input, unverified, notLive, loadsNote}) => {
    const sites = twentySites((index) => ({verifiedAgainstLiveSite: index >= unverified}))
    const label = labelFor(input, sites)
    const start =
      input.sites === 'pilot'
        ? 'NON-BINDING pilot'
        : input.checkOnly
          ? 'NON-BINDING partial roster run'
          : 'Roster run of 20 Sites'
    const loadsText = `--cold ${input.cold} --warm ${input.warm} differ from the result schema limits 10 and 10`

    expect(label.includes('NOT-LIVE')).toBe(notLive !== null)
    expect(notLive === null || label.includes(notLive)).toBe(true)
    expect(label.includes('is not binding')).toBe(notLive !== null || loadsNote)
    expect([label.includes('NON-DEFAULT LOADS'), label.includes(loadsText)]).toEqual([loadsNote, loadsNote])
    expect(label.startsWith(start)).toBe(true)
  })

  test('the notes and the summary name every undecided predicate, its reason and the loads that were set aside', () => {
    const sites = twentySites((index) =>
      index === 15
        ? {notAppliedLoads: 2, traceMissingLoads: 3, slowReapplyLoads: 1}
        : index > 15
          ? {slowReapplyLoads: 1}
          : {},
    )
    const decisions = evaluatePredicates(sites)
    const summary = buildSummary(sites, 'label', decisions, {coldLoads: 10, warmLoads: 10})
    const first = summary.sites[15]

    expect(notesFor('label', decisions)).toBe(
      'label UNDECIDED reasons: main_thread_p95_sites_within_16ms: trace-missing, overlay-not-applied; spa_reapply_p95_ms: overlay-not-applied.',
    )
    expect(notesFor('label', evaluatePredicates(twentySites()))).toBe('label')
    expect(summary.predicates.map((entry) => entry.reasons)).toEqual([
      ['trace-missing', 'overlay-not-applied'],
      [],
      [],
      ['overlay-not-applied'],
    ])
    expect(summary.pooledSpaReapplyP95Ms).toBe(4)
    expect(evaluatePredicates(twentySites((index) => (index > 14 ? {slowReapplyLoads: 10} : {})))[3]?.value).toBe(17)
    expect([first?.notApplied, first?.traceMissing, first?.addedMainThreadMs.n, first?.extensionScriptMs.n]).toEqual([
      2, 3, 18, 15,
    ])
  })
})
