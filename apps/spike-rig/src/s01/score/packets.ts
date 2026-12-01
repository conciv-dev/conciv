import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {sha256} from './corpus.js'
import type {PacketItem} from './items.js'
import {RATERS} from './limits.js'

const PACKETS_DIR = 'packets'
const ANALYST_DIR = 'analyst'

export type PacketImages = ReadonlyMap<string, Uint8Array>

const SHEET_HEADER = 'itemId,rater,score,pairs'

function imageName(bytes: Uint8Array): string {
  return `images/page-${sha256(bytes).slice(0, 12)}.png`
}

function entryFor(item: PacketItem, images: PacketImages): unknown {
  if (item.kind === 'e') {
    return {
      itemId: item.itemId,
      kind: 'e',
      spec: item.spec.split('\n').map((text, index) => ({line: index + 1, text})),
    }
  }
  const image = images.get(item.siteKey)
  return {
    itemId: item.itemId,
    kind: 'c',
    prompt: item.prompt,
    pick: item.pick ?? null,
    context: item.context === undefined ? null : {label: 'earlier request', text: item.context},
    image: image === undefined ? null : imageName(image),
    amendment: {before: item.amendment.removed, after: item.amendment.added},
  }
}

function raterOrder(rater: string, itemIds: readonly string[]): string[] {
  return itemIds.toSorted((a, b) => sha256(`${rater}|${a}`).localeCompare(sha256(`${rater}|${b}`)))
}

export function writePackets(outDir: string, items: readonly PacketItem[], images: PacketImages): void {
  const byId = new Map(items.map((item) => [item.itemId, item]))
  for (const rater of RATERS) {
    const dir = join(outDir, PACKETS_DIR, rater)
    mkdirSync(join(dir, 'images'), {recursive: true})
    const ordered = raterOrder(rater, [...byId.keys()]).flatMap((itemId) => {
      const item = byId.get(itemId)
      return item === undefined ? [] : [item]
    })
    for (const image of images.values()) writeFileSync(join(dir, imageName(image)), image)
    writeFileSync(
      join(dir, 'packet.json'),
      `${JSON.stringify({rater, items: ordered.map((item) => entryFor(item, images))}, null, 2)}\n`,
    )
    writeFileSync(
      join(dir, 'sheet-template.csv'),
      `${[SHEET_HEADER, ...ordered.map((item) => `${item.itemId},${rater},,`)].join('\n')}\n`,
    )
  }
  const key = items
    .map((item) => ({
      itemId: item.itemId,
      kind: item.kind,
      pin: item.pin,
      variantId: item.variantId,
      turnIndex: item.kind === 'c' ? item.turnIndex : null,
    }))
    .toSorted((a, b) => a.itemId.localeCompare(b.itemId))
  mkdirSync(join(outDir, ANALYST_DIR), {recursive: true})
  writeFileSync(join(outDir, ANALYST_DIR, 'key.json'), `${JSON.stringify({items: key}, null, 2)}\n`)
}

function textFiles(dir: string): string[] {
  return readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return textFiles(path)
    return entry.name.endsWith('.png') ? [] : [path]
  })
}

export function findLeaks(outDir: string, needles: readonly string[]): string[] {
  return textFiles(join(outDir, PACKETS_DIR)).flatMap((path) => {
    const text = readFileSync(path, 'utf8')
    return needles.filter((needle) => needle !== '' && text.includes(needle)).map((needle) => `${path} holds ${needle}`)
  })
}
