import {DatabaseSync} from 'node:sqlite'
import type {EdgeKind} from '../src/model/edge.js'
import {readFileSync, writeFileSync} from 'node:fs'

const USAGE =
  'node scripts/build-seat-ballots.ts <mapping.db> <seat-ballots.json>\n' +
  'Reads a design store read-only and writes the ballots behind every labelled seat, plus the ballots behind\n' +
  'the seats three acceptance runs recorded as wrong, which test/unit/labelled-seats.unit.test.ts scores over,\n' +
  'and the three routes that close a cycle from a design node back to the element it was seated on, so a seat\n' +
  'can be scored against its own consistency without the store.\n' +
  'Every query is pinned to the revision a labelled frame was answered at, so a larger copy of the same store\n' +
  'writes the same fixture. The store lives under the plugin storage directory, which on macOS is\n' +
  '"~/Library/Application Support/conciv/state/plugin-storage/<utf16-hex of the plugin id>/store/mapping.db".\n' +
  'Copy it with sqlite3 ".backup" first: the store grows while a lane writes.'

const [, , from, to] = process.argv
if (from === undefined || to === undefined) {
  console.error(USAGE)
  process.exit(1)
}

const db = new DatabaseSync(from, {readOnly: true})

const SOLVED = 'fom-dom'

const FRAMES = [
  'features-2570-1747',
  'bento-3678-5042',
  'hero-2262-8883',
  'login-3678-6002',
  'navbar-2683-3450',
  'navbar-2683-3451',
]

const RECORDED = [
  {run: 'the newsletter built with the tools, finding 3', revision: 1024, design: '2683:2861'},
  {run: 'the newsletter built with the tools, finding 3', revision: 1025, design: '2682:18474'},
  {run: 'the newsletter built with the tools, finding 3', revision: 1026, design: '2683:2861'},
  {run: 'the newsletter built with the tools, finding 3', revision: 1027, design: '2682:18474'},
  {run: 'the newsletter built with the tools, finding 3', revision: 1028, design: '2683:2861'},
  {run: 'the CTA built with the tools, finding 2', revision: 1036, design: 'I2662:2013;2400:28990'},
  {run: 'the CTA built with the tools, finding 2', revision: 1037, design: 'I2683:1154;2400:28990'},
  {run: 'the pricing section built with the tools, finding I1', revision: 1064, design: 'I2540:7864;2523:7364'},
]

const json = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : null)

const readBallots = (revision: number, leftKey: string) =>
  db
    .prepare(
      `select candidate_key as candidate, score, terms, chosen from ballots
       where revision = ? and kind = ? and left_key = ? order by score desc, candidate_key`,
    )
    .all(revision, SOLVED, leftKey)
    .map((row) => ({
      candidate: String(row.candidate),
      score: Number(row.score),
      terms: json(row.terms),
      chosen: row.chosen === 1,
    }))

const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value))

const number = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value))

const readSeat = (revision: number, leftKey: string) => {
  const [first] = db
    .prepare(
      `select ro.key as rightKey, e.relation, e.reason, e.confidence, e.margin from edges e
       join objects lo on lo.object_id = e.left_object
       left join objects ro on ro.object_id = e.right_object
       where e.revision = ? and e.kind = ? and lo.key = ? order by e.seq`,
    )
    .all(revision, SOLVED, leftKey)
  if (first === undefined) throw new Error(`the store holds no ${SOLVED} row for ${leftKey} at revision ${revision}`)
  return {
    page: text(first.rightKey),
    relation: text(first.relation),
    reason: text(first.reason),
    confidence: number(first.confidence),
    margin: number(first.margin),
  }
}

const readElement = (revision: number, key: string | null) => {
  if (key === null) return null
  const row = db
    .prepare(
      `select o.name, o.box_w as w, o.box_h as h from observations o
       join objects j on j.object_id = o.object_id where o.revision = ? and j.key = ? limit 1`,
    )
    .get(revision, key)
  return row === undefined ? null : {name: String(row.name), width: Number(row.w), height: Number(row.h)}
}

const rightKeys = (revision: number, kind: EdgeKind, leftKey: string): readonly string[] =>
  db
    .prepare(
      `select ro.key as rightKey from edges e
       join objects lo on lo.object_id = e.left_object
       left join objects ro on ro.object_id = e.right_object
       where e.revision = ? and e.kind = ? and lo.key = ? and ro.key is not null order by e.seq`,
    )
    .all(revision, kind, leftKey)
    .map((row) => String(row.rightKey))

const readCanonical = (revision: number) => {
  const pairs = db
    .prepare(
      `select lo.key as member, ro.key as unit from edges e
       join objects lo on lo.object_id = e.left_object
       left join objects ro on ro.object_id = e.right_object
       where e.revision = ? and e.kind = 'fom-fom' and ro.key is not null order by e.seq`,
    )
    .all(revision)
    .map((row) => ({
      member: String(row.member),
      unit: String(row.unit),
      memberSeat: readSeat(revision, String(row.member)).page,
      unitSeat: readSeat(revision, String(row.unit)).page,
    }))
  const count = (kind: EdgeKind) =>
    Number(db.prepare('select count(*) as n from edges where revision = ? and kind = ?').get(revision, kind)?.n ?? 0)
  return {design: count('fom-fom'), page: count('dom-dom'), pairs}
}

const readStampedComponent = (revision: number, page: string | null): string | null => {
  if (page === null) return null
  const row = db
    .prepare(
      `select lo.key as leftKey from edges e
       join objects lo on lo.object_id = e.left_object
       left join objects ro on ro.object_id = e.right_object
       where e.revision = ? and e.kind = 'com-dom' and ro.key = ? limit 1`,
    )
    .get(revision, page)
  return text(row?.leftKey)
}

const readTriangle = (revision: number, leftKey: string, page: string | null) => ({
  component: rightKeys(revision, 'fom-com', leftKey)[0] ?? null,
  stampedComponent: readStampedComponent(revision, page),
  named: rightKeys(revision, 'fom-src', leftKey),
  stamped: page === null ? [] : rightKeys(revision, 'com-src', page),
})

const read = (name: string): {head: string; rightPage: {revision: string}; labels?: unknown} =>
  JSON.parse(readFileSync(new URL(`../test/fixtures/labelled-seats/${name}`, import.meta.url), 'utf8'))

const frames = Object.fromEntries(
  FRAMES.map((name) => {
    const answered = read(`${name}.answered.json`)
    const labelled = read(`${name}.json`)
    const revision = Number(answered.rightPage.revision)
    const labels = Array.isArray(labelled.labels) ? labelled.labels : []
    return [
      name,
      {
        revision,
        head: answered.head,
        seats: Object.fromEntries(
          labels.map((label: {design: string}) => [
            label.design,
            {...readSeat(revision, label.design), ballots: readBallots(revision, label.design)},
          ]),
        ),
        canonical: readCanonical(revision),
        triangles: Object.fromEntries(
          labels.map((label: {design: string}) => [
            label.design,
            readTriangle(revision, label.design, readSeat(revision, label.design).page),
          ]),
        ),
      },
    ]
  }),
)

const recorded = RECORDED.map((one) => {
  const run = db.prepare('select head, branch, observation, target_id from runs where run_id = ?').get(one.revision)
  if (run === undefined) throw new Error(`the store holds no run ${one.revision}`)
  const target = db.prepare('select route from targets where target_id = ?').get(Number(run.target_id))
  const seat = readSeat(one.revision, one.design)
  return {
    ...one,
    head: String(run.head),
    observation: String(run.observation),
    route: text(target?.route),
    ...seat,
    element: readElement(one.revision, seat.page),
    ballots: readBallots(one.revision, one.design),
  }
})

writeFileSync(
  to,
  `${JSON.stringify(
    {
      note:
        'the ballots behind every seat of the labelled corpus, at the revision each frame was answered at, and ' +
        'behind the seats three acceptance runs recorded as wrong; recorded so a seat can be scored on a commit ' +
        'without a live page, and read off the store rather than off the labels beside them, together with the ' +
        'three routes that close a cycle from a design node back to the element it was seated on: the component ' +
        'it is named through, the component the element is stamped from, the source locations each side names, ' +
        'and the canonical membership of both trees',
      frames,
      recorded,
    },
    null,
    1,
  )}\n`,
)
