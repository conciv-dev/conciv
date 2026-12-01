import {existsSync} from 'node:fs'
import {copyFile, mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {formatCsv} from './csv.js'
import {writeFileAtomic} from './intake.js'
import type {CatalogueRow, GuardRecord} from './schema.js'
import {verdictIndex} from './tally.js'

const LEAK_PATTERN = /\b(?:opus|sonnet|haiku|claude|pin|variant)\b/i

export const PACKET_COLUMNS = [
  'requestId',
  'siteKey',
  'text',
  'beforeImage',
  'afterImage',
  'guardVerdict',
  'rater1_visuallyCorrect',
  'rater1_guardWarranted',
  'rater2_visuallyCorrect',
  'rater2_guardWarranted',
]

export type PacketResult = {ok: true; csv: string; images: {from: string; to: string}[]} | {ok: false; errors: string[]}

export type PacketInput = {rows: readonly CatalogueRow[]; records: readonly GuardRecord[]; imagesIn: string}

function imageNames(requestId: string): {before: string; after: string} {
  return {before: `${requestId}-before.png`, after: `${requestId}-after.png`}
}

function leakErrors(csv: string): string[] {
  return csv
    .split('\n')
    .flatMap((line, index) =>
      LEAK_PATTERN.test(line) ? [`packet.csv line ${index + 1} matches the leak pattern`] : [],
    )
}

export function buildPacket(input: PacketInput): PacketResult {
  const {map, duplicates} = verdictIndex(input.records)
  const errors = [
    ...duplicates.map((requestId) => `UNDECIDED: duplicate-verdict ${requestId}`),
    ...input.rows.filter((row) => !map.has(row.requestId)).map((row) => `UNDECIDED: missing-verdict ${row.requestId}`),
    ...input.rows.flatMap((row) => {
      const {before, after} = imageNames(row.requestId)
      return [before, after]
        .filter((name) => !existsSync(join(input.imagesIn, name)))
        .map((name) => `missing image ${name}`)
    }),
  ]
  if (errors.length > 0) return {ok: false, errors}
  const records = input.rows.map((row) => {
    const {before, after} = imageNames(row.requestId)
    return [
      row.requestId,
      row.siteKey,
      row.text,
      `images/${before}`,
      `images/${after}`,
      map.get(row.requestId) ?? '',
      '',
      '',
      '',
      '',
    ]
  })
  const csv = formatCsv([PACKET_COLUMNS, ...records])
  const leaks = leakErrors(csv)
  if (leaks.length > 0) return {ok: false, errors: leaks}
  const images = input.rows.flatMap((row) => {
    const {before, after} = imageNames(row.requestId)
    return [before, after].map((name) => ({from: join(input.imagesIn, name), to: join('images', name)}))
  })
  return {ok: true, csv, images}
}

export async function writePacket(input: PacketInput, outDir: string): Promise<PacketResult> {
  const built = buildPacket(input)
  if (!built.ok) return built
  const target = join(outDir, 'packet.csv')
  if (existsSync(target)) return {ok: false, errors: [`${target} already exists; a filled packet is never overwritten`]}
  await mkdir(join(outDir, 'images'), {recursive: true})
  for (const image of built.images) await copyFile(image.from, join(outDir, image.to))
  await writeFileAtomic(target, built.csv)
  return built
}
