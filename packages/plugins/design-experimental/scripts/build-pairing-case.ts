import {writeFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'

const USAGE =
  'node scripts/build-pairing-case.ts <mapping.db> <blog-grid.json>\n' +
  'Reads a design store read-only and writes the one pairing case test/unit/a-seat-reads-the-seat-of-its-parent.unit.test.ts\n' +
  'replays: the blog grid of the acceptance run of 2026-12-30, as the Figma answer that states it and the page rows the\n' +
  'run observed under it. Both sides are pinned to one revision, so a larger copy of the same store writes the same\n' +
  'fixture. The store lives under the plugin storage directory, which on macOS is\n' +
  '"~/Library/Application Support/conciv/state/plugin-storage/<utf16-hex of the plugin id>/store/mapping.db".\n' +
  'Copy it with sqlite3 ".backup" first: the store grows while a lane writes.'

const [, , from, to] = process.argv
if (from === undefined || to === undefined) {
  console.error(USAGE)
  process.exit(1)
}

const REVISION = 1054

const FRAME = '3678:1277'

const GRID = '2682:15870'

const UNDER = '/S0QHjA/EJU6dg/nkvtSw/0_WZig'

const db = new DatabaseSync(from, {readOnly: true})

const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value))

const run = db.prepare('select head, observation, target_id from runs where run_id = ?').get(REVISION)
if (run === undefined) throw new Error(`the store holds no run ${String(REVISION)}`)
const target = db.prepare('select route, project from targets where target_id = ?').get(Number(run.target_id))

const design = db
  .prepare('select file, node, document from designs where node = ? and document is not null limit 1')
  .get(FRAME)
if (design === undefined) throw new Error(`the store holds no document for ${FRAME}`)

const answered: unknown = JSON.parse(String(design.document))
if (!String(design.document).includes(GRID)) throw new Error(`the stored answer for ${FRAME} states no ${GRID}`)

const rows = db
  .prepare(
    `select j.key as key, o.parent_key as parent, o.name as name, o.box_x as x, o.box_y as y, o.box_w as w,
            o.box_h as h, o.text as text, o.fingerprint as fingerprint
     from observations o join objects j on j.object_id = o.object_id
     where o.revision = ? and o.box_w is not null and j.model = 'dom' and (j.key = ? or j.key like ? || '/%')
     order by length(j.key), j.key`,
  )
  .all(REVISION, UNDER, UNDER)
  .map((row) => ({
    key: String(row.key),
    parent: String(row.key) === UNDER ? null : text(row.parent),
    tag: text(row.name) ?? 'div',
    box: {x: Number(row.x), y: Number(row.y), w: Number(row.w), h: Number(row.h)},
    text: text(row.text),
    fingerprint: text(row.fingerprint),
  }))

const seats = db
  .prepare(
    `select lo.key as dkey, ro.key as pkey, e.state as state, e.refused_why as why from edges e
     join objects lo on lo.object_id = e.left_object
     left join objects ro on ro.object_id = e.right_object
     where e.revision = ? and e.kind = 'fom-dom' and lo.key like '2682:18%' or
           (e.revision = ? and e.kind = 'fom-dom' and lo.key like '2821:4%')`,
  )
  .all(REVISION, REVISION)
  .map((row) => ({design: String(row.dkey), page: text(row.pkey), state: String(row.state), why: text(row.why)}))

writeFileSync(
  to,
  `${JSON.stringify(
    {
      note:
        'the blog grid of the acceptance run of 2026-12-30: the Figma answer the run read the frame from, the node ' +
        'under it that states the three cards, and the page rows the same run observed under the element that node ' +
        'settled on, so a pairing can be replayed over the shapes a real page and a real design had, without a ' +
        'browser and without Figma',
      head: String(run.head),
      revision: REVISION,
      observation: String(run.observation),
      project: text(target?.project),
      route: text(target?.route),
      answered: seats,
      design: {file: String(design.file), node: FRAME, under: GRID, document: answered},
      page: {root: UNDER, rows},
    },
    null,
    1,
  )}\n`,
)
