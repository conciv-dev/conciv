import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {basename, join} from 'node:path'
import {z} from 'zod'
import {makeItemId} from '../../../src/s01/score/items.js'

const KeySchema = z.object({items: z.array(z.object({itemId: z.string(), variantId: z.string()}))})

const PacketSchema = z.object({items: z.array(z.object({itemId: z.string(), kind: z.enum(['c', 'e'])}))})

export const PacketEntriesSchema = z.object({
  items: z.array(
    z.looseObject({
      itemId: z.string(),
      kind: z.enum(['c', 'e']),
      prompt: z.string().optional(),
      image: z.string().nullable().optional(),
      context: z.looseObject({label: z.string(), text: z.string()}).nullable().optional(),
      amendment: z.looseObject({before: z.array(z.string()), after: z.array(z.string())}).optional(),
    }),
  ),
})

export type Rating = {score: number; pairs: string[]}
export type RatedItem = {kind: 'c' | 'e'; rater: string; odd: boolean; variantId: string}
export type RateFn = (item: RatedItem) => Rating

export function readPacket(runDir: string, rater: string): z.infer<typeof PacketSchema> {
  return PacketSchema.parse(JSON.parse(readFileSync(join(runDir, 'score', 'packets', rater, 'packet.json'), 'utf8')))
}

export function pairsFor(count: number): string[] {
  return ['3-9', '5-7', '2-8'].slice(0, count)
}

function readVariantIds(runDir: string): Map<string, string> {
  const key = KeySchema.parse(JSON.parse(readFileSync(join(runDir, 'score', 'analyst', 'key.json'), 'utf8')))
  return new Map(key.items.map((item) => [item.itemId, item.variantId]))
}

export function rateAll(runDir: string, sheetsDir: string, rate: RateFn): void {
  mkdirSync(sheetsDir, {recursive: true})
  const variantIds = readVariantIds(runDir)
  for (const rater of ['R1', 'R2']) {
    const rows = readPacket(runDir, rater).items.map((item) => {
      const rating = rate({
        kind: item.kind,
        rater,
        odd: Number.parseInt(item.itemId.slice(-1), 16) % 2 === 1,
        variantId: variantIds.get(item.itemId) ?? '',
      })
      return `${item.itemId},${rater},${rating.score},${rating.pairs.join(';')}`
    })
    writeFileSync(join(sheetsDir, `${rater}.csv`), `${['itemId,rater,score,pairs', ...rows].join('\n')}\n`)
  }
}

export function rateBeforehand(runDir: string, sheetsDir: string, pins: readonly string[], rate: RateFn): void {
  const runId = basename(runDir)
  const variants = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6']
  const items = pins.flatMap((pin) =>
    variants.flatMap((variantId) => [
      ...Array.from({length: 10}, (_, index) => ({
        kind: 'c' as const,
        variantId,
        itemId: makeItemId('c', runId, pin, variantId, index + 1),
      })),
      {kind: 'e' as const, variantId, itemId: makeItemId('e', runId, pin, variantId, 0)},
    ]),
  )
  mkdirSync(sheetsDir, {recursive: true})
  for (const rater of ['R1', 'R2']) {
    const rows = items.map((item) => {
      const rating = rate({
        kind: item.kind,
        rater,
        odd: Number.parseInt(item.itemId.slice(-1), 16) % 2 === 1,
        variantId: item.variantId,
      })
      return `${item.itemId},${rater},${rating.score},${rating.pairs.join(';')}`
    })
    writeFileSync(join(sheetsDir, `${rater}.csv`), `${['itemId,rater,score,pairs', ...rows].join('\n')}\n`)
  }
}

export function editFirstRow(rows: string[], prefix: 'c-' | 'e-', fields: string): string[] {
  const at = rows.findIndex((row) => row.startsWith(prefix))
  return rows.map((row, index) => (index === at ? row.replace(/,R1,.*$/, `,R1,${fields}`) : row))
}
