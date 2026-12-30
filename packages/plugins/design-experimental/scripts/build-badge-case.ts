import {writeFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'

const USAGE =
  'node scripts/build-badge-case.ts <mapping.db> <blog-badge.json>\n' +
  'Reads a design store read-only and writes the pairing case test/unit/a-node-does-not-contest-its-own-expansion.unit.test.ts\n' +
  'replays: the blog header of the acceptance run of 2026-12-30 at both of its frames, as the Figma answer that states\n' +
  'each frame, the node under it that states the header, and the page rows the same run observed under the element that\n' +
  'node settled on. Both sides are pinned to one revision per frame, so a larger copy of the same store writes the same\n' +
  'fixture. The store lives under the plugin storage directory, which on macOS is\n' +
  '"~/Library/Application Support/conciv/state/plugin-storage/<utf16-hex of the plugin id>/store/mapping.db".\n' +
  'Copy it with sqlite3 ".backup" first: the store grows while a lane writes.'

const [, , from, to] = process.argv
if (from === undefined || to === undefined) {
  console.error(USAGE)
  process.exit(1)
}

const FRAMES = [
  {device: 'desktop', frame: '3678:1277', revision: 1054, under: '2682:15863', badge: '2682:15866'},
  {device: 'mobile', frame: '3678:1276', revision: 1055, under: '2683:3112', badge: '2683:3115'},
]

const UNDER = '/S0QHjA/EJU6dg/nkvtSw/e5TJKw'

const db = new DatabaseSync(from, {readOnly: true})

const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value))

const readFrame = (one: (typeof FRAMES)[number]) => {
  const run = db.prepare('select head, observation from runs where run_id = ?').get(one.revision)
  if (run === undefined) throw new Error(`the store holds no run ${String(one.revision)}`)
  const design = db
    .prepare('select file, node, document from designs where node = ? and document is not null limit 1')
    .get(one.frame)
  if (design === undefined) throw new Error(`the store holds no document for ${one.frame}`)
  if (!String(design.document).includes(one.under)) throw new Error(`the stored answer states no ${one.under}`)
  const rows = db
    .prepare(
      `select j.key as key, o.parent_key as parent, o.name as name, o.box_x as x, o.box_y as y, o.box_w as w,
              o.box_h as h, o.text as text, o.fingerprint as fingerprint
       from observations o join objects j on j.object_id = o.object_id
       where o.revision = ? and o.box_w is not null and j.model = 'dom' and (j.key = ? or j.key like ? || '/%')
       order by length(j.key), j.key`,
    )
    .all(one.revision, UNDER, UNDER)
    .map((row) => ({
      key: String(row.key),
      parent: String(row.key) === UNDER ? null : text(row.parent),
      tag: text(row.name) ?? 'div',
      box: {x: Number(row.x), y: Number(row.y), w: Number(row.w), h: Number(row.h)},
      text: text(row.text),
      fingerprint: text(row.fingerprint),
    }))
  const answered = db
    .prepare(
      `select lo.key as dkey, ro.key as pkey, e.state as state, e.refused_why as why from edges e
       join objects lo on lo.object_id = e.left_object
       left join objects ro on ro.object_id = e.right_object
       where e.revision = ? and e.kind = 'fom-dom' and (lo.key = ? or lo.key like 'I' || ? || ';%')`,
    )
    .all(one.revision, one.badge, one.badge)
    .map((row) => ({design: String(row.dkey), page: text(row.pkey), state: String(row.state), why: text(row.why)}))
  return {
    ...one,
    head: String(run.head),
    observation: String(run.observation),
    answered,
    design: {file: String(design.file), node: one.frame, document: JSON.parse(String(design.document))},
    page: {root: UNDER, rows},
  }
}

writeFileSync(
  to,
  `${JSON.stringify(
    {
      note:
        'the blog header of the acceptance run of 2026-12-30, at both frames of the section: the Figma answer the run ' +
        'read each frame from, the node under it that states the header, and the page rows the same run observed under ' +
        'the element that node settled on, so a pairing can be replayed over the shapes a real page and a real design ' +
        'had, without a browser and without Figma',
      route: '/blog',
      frames: FRAMES.map(readFrame),
    },
    null,
    2,
  )}\n`,
)
