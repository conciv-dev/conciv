import {and, desc, eq, isNotNull} from 'drizzle-orm'
import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {FigmaNode} from '../figma/figma-schema.js'
import type {DesignRef} from '../tools/schemas.js'
import {storeFailed, type StoreDatabase} from './database.js'
import {designs} from './store-schema.js'

const READS_SEARCHED = 8

const holds = (node: FigmaNode, id: string): boolean =>
  node.id === id || (node.children ?? []).some((child) => holds(child, id))

const covers = (
  document: {readonly nodes: Readonly<Record<string, {readonly document: FigmaNode} | null>>},
  id: string,
) => Object.values(document.nodes).some((read) => read !== null && holds(read.document, id))

export const readRenderKey = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignRef
}): Effect.Effect<string | null, DesignError> =>
  Effect.gen(function* () {
    const {db, ref} = input
    const rows = yield* db
      .select({node: designs.node, render: designs.render, document: designs.document, at: designs.at})
      .from(designs)
      .where(and(eq(designs.file, ref.file), isNotNull(designs.render), isNotNull(designs.document)))
      .orderBy(desc(designs.at))
      .limit(READS_SEARCHED)
      .pipe(Effect.mapError(storeFailed))
    const stating = rows.filter(
      (row) => row.node === ref.node || (row.document !== null && covers(row.document, ref.node)),
    )
    const newest = stating[0]
    if (newest === undefined) return null
    const named = stating.find((row) => row.at === newest.at && row.node === ref.node)
    return (named ?? newest).render
  })
