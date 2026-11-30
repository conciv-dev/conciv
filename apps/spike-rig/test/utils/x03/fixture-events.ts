import {checkConsent} from '../../../src/x03/consent.js'
import {exportEvents} from '../../../src/x03/export.js'
import {openStore, readSessions} from '../../../src/x03/transcript.js'
import {FIXTURE_CONSENT, FIXTURE_STORE, SALT} from './store.js'

export function fixtureExport() {
  const check = checkConsent(FIXTURE_CONSENT, new Date('2026-11-30T00:00:00.000Z'))
  if (!check.ok) throw new Error(`the fixture consent is refused: ${check.reason}`)
  const store = openStore(FIXTURE_STORE, check.consent)
  return {...exportEvents(store, SALT), sessions: readSessions(store)}
}
