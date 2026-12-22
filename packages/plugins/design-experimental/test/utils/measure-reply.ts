import {SessionId} from '@conciv/protocol/schema/session-id'
import {Effect} from 'effect'
import {browserMeasurer, type MeasureDoor} from '../../src/measure/browser-measurer.js'
import type {Measurement, WholeReading} from '../../src/page/measurement.js'
import type {Reading} from '../../src/services/measurer.js'
import {CORPUS_PAGES, loadPageSides} from './corpus/corpus.js'
import {CORPUS_TAB} from './corpus/measurer.js'

const SESSION = SessionId.make('ses_reply')

const DEADLINE = {ms: 30_000}

const NO_BOUNDARIES: readonly number[] = []

export const REPLY_WIDTHS: readonly number[] = [360, 480, 600, 720, 840, 960, 1200, 1440, 1920]

const LAST_WIDTH = 1920

export const FIRST = 0

export const NEXT = 1

export const ONE = 1

export const NOTHING = 0

const ONE_PIXEL = 1

export const intervalAt = (at: number) => {
  const from = REPLY_WIDTHS[at] ?? LAST_WIDTH
  const after = REPLY_WIDTHS[at + NEXT]
  return {
    from,
    to: after === undefined ? LAST_WIDTH : after - ONE_PIXEL,
    fromEdge: 'bisected' as const,
    toEdge: 'bisected' as const,
  }
}

export const recordedReadings = async (): Promise<readonly WholeReading[]> => {
  const sides = await Promise.all(CORPUS_PAGES.map((entry) => loadPageSides(entry.page)))
  return sides.map((side, at) => ({
    width: REPLY_WIDTHS[at] ?? LAST_WIDTH,
    interval: intervalAt(at),
    taken: {how: 'live'} as const,
    dom: side.dom.root,
    cssom: Object.values(side.styles.byKey),
    stamps: [],
  }))
}

export const sizedAsSent = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length

export const byKeyOrder = (left: {readonly key: string}, right: {readonly key: string}): number =>
  left.key.localeCompare(right.key)

const replyingDoor = (reply: Measurement): MeasureDoor => ({
  byId: (tabId) =>
    Effect.succeed({id: tabId, url: 'https://corpus.test/', title: 'corpus', focused: true, visible: true}),
  operate: () => Effect.succeed(reply),
})

export const readThroughReply = (reply: Measurement, widths: readonly number[]): Promise<Reading> =>
  Effect.runPromise(
    browserMeasurer(replyingDoor(reply))
      .read({
        session: SESSION,
        page: {route: `/${CORPUS_PAGES[FIRST]?.page ?? ''}`, tab: CORPUS_TAB},
        widths,
        boundaries: NO_BOUNDARIES,
        region: null,
        deadline: DEADLINE,
      })
      .pipe(Effect.orDie),
  )
