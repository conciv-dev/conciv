import {writeFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'

const CUTOFF = 939

const REVISIONS = [205, 372, 382, 396, 398, 432, 454, 456, 523]

const USAGE =
  'node scripts/build-store-corpus.ts <mapping.db> <corpus.json>\n' +
  'Reads a design store read-only and writes the stored rows test/unit/stored-answers.unit.test.ts asserts over.\n' +
  'Every query is bounded at CUTOFF, so a larger copy of the same store writes the same corpus.\n' +
  'The store lives under the plugin storage directory, which on macOS is\n' +
  '"~/Library/Application Support/conciv/state/plugin-storage/<utf16-hex of the plugin id>/store/mapping.db".\n' +
  'Copy it with sqlite3 ".backup" first: the store grows while a lane writes, and a corpus read straight from it\n' +
  'cannot be reproduced.'

const [, , from, to] = process.argv
if (from === undefined || to === undefined) {
  console.error(USAGE)
  process.exit(1)
}

const db = new DatabaseSync(from, {readOnly: true})

const all = (sql: string) => db.prepare(sql).all()

const list = REVISIONS.join(',')

const json = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : null)

const readPairingPage = (value: unknown) => {
  const pairing = json(value)
  if (pairing === null || typeof pairing !== 'object' || !('page' in pairing)) return {page: null}
  return {page: pairing.page ?? null}
}

const corpus = {
  cutoff: CUTOFF,
  revisions: REVISIONS,
  runs: all(`select run_id as revision, target_id as target, pairs_matched as pairsMatched,
      pairs_tentative as pairsTentative, pairs_lost as pairsLost, pairs_orphaned as pairsOrphaned,
      deltas_reported as deltasReported, deltas_honoured as deltasHonoured, deltas_violated as deltasViolated,
      deltas_advisory as deltasAdvisory
    from runs where run_id in (${list}) order by run_id`),
  edges: all(`select e.revision, e.kind, lo.key as leftKey, ro.key as rightKey, e.state, e.runs, e.missing, e.relation,
      e.confidence, e.margin, e.reason, e.reason_detail as reasonDetail, e.cover_id as coverId,
      e.cover_level as coverLevel, e.refused_tests as refusedTests, e.refused_confidence as refusedConfidence,
      e.refused_margin as refusedMargin, e.refused_why as refusedWhy
    from edges e
      join objects lo on lo.object_id = e.left_object
      left join objects ro on ro.object_id = e.right_object
    where e.revision in (${list}) and e.kind = 'fom-dom' order by e.seq`).map((row) => ({
    ...row,
    reasonDetail: json(row.reasonDetail),
    refusedTests: json(row.refusedTests),
  })),
  findings: all(`select revision, region, kind, statement, cause, states, hint, stated_key as statedKey,
      design_key as designKey, page_key as pageKey, width_from as widthFrom, width_to as widthTo, widths, answered,
      verdict, because, stands, observed, page_confidence as pageConfidence, page_margin as pageMargin, pairing,
      pictured, page_digest as pageDigest, design_digest as designDigest, difference_digest as differenceDigest
    from findings where revision in (${list}) order by seq`).map((row) => ({
    ...row,
    states: json(row.states),
    hint: json(row.hint),
    widths: json(row.widths),
    pairing: readPairingPage(row.pairing),
  })),
  unexplained: all(`select revision, region, says, design_key as designKey, page_key as pageKey, box_x as boxX,
      box_y as boxY, box_w as boxW, box_h as boxH, pixels, differing, expected_by_chance as expectedByChance
    from unexplained where revision in (${list}) order by seq`),
  readings: all(`select run_id as revision from readings
    where run_id <= ${CUTOFF} and (run_id in (${list}) or run_id not in (select run_id from runs)) order by run_id`),
  assets: all(`select distinct run as revision from assets
    where run is not null and run <= ${CUTOFF} and run not in (select run_id from runs) order by run`),
}

writeFileSync(to, JSON.stringify(corpus))

console.log(
  Object.entries(corpus)
    .flatMap(([name, rows]) => (Array.isArray(rows) ? [`${name} ${rows.length}`] : []))
    .join(', '),
)
