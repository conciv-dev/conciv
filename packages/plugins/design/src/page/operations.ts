import {Schema} from 'effect'
import {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import {
  MIRROR_ATTRIBUTE,
  MeasureInput,
  Measured,
  PicturesInput,
  PicturesOutput,
  RouteOutput,
  ShotsInput,
  ShotsOutput,
  type NodeShot,
} from '../model/live.js'
import type {Tolerances} from '../tolerances.js'
import type {PageCapture} from '@conciv/frontend-plugin-api/page'
import {createCapture} from './capture.js'
import {createMirror} from './mirror.js'
import {PageMachine} from './page-machine.js'
import {readPage, readSheets, stampInstances} from './page-reader.js'

const SNAPSHOT_EXCLUDE = ['style', 'link']

function readMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function decoded<A, I>(schema: Schema.Codec<A, I>, value: unknown): A {
  try {
    return Schema.decodeUnknownSync(schema)(value)
  } catch (cause) {
    throw designErrors.PAGE({detail: `the page operation got an unexpected input: ${readMessage(cause)}`})
  }
}

function encoded<A, I>(schema: Schema.Codec<A, I>, value: A): I {
  try {
    return Schema.encodeSync(schema)(value)
  } catch (cause) {
    throw designErrors.PAGE({detail: `the page operation built an invalid answer: ${readMessage(cause)}`})
  }
}

function failureMessage(error: unknown): string {
  if (error instanceof EvlogError) return error.message
  throw error
}

export function createPageOperations(input: {
  readonly rules: Tolerances
  readonly capture: () => PageCapture
  readonly lifetime: AbortSignal
}) {
  const mirror = createMirror(input.rules, input.lifetime)
  const capture = createCapture(input.capture)

  const measure = (raw: unknown, signal: AbortSignal) =>
    mirror.alone(signal, async () => {
      const asked = decoded(MeasureInput, raw)
      const doc = await mirror.open(asked, signal)
      const size = {width: asked.width, height: asked.height}
      const measured = await mirror.frozen(doc, async () => {
        const fontsLoading = await mirror.settled(doc, signal)
        const sheets = readSheets(doc)
        const plan = PageMachine.cascadePlan(sheets)
        const skip = [`[${MIRROR_ATTRIBUTE}]`, input.capture().exclude].filter((each) => each !== '').join(', ')
        const errors = mirror.errors()
        const read = await readPage({doc, plan, size, skip, errors, fontsLoading}, input.rules, signal)
        const assembled = PageMachine.assemble({
          page: read.page,
          sheets,
          plan,
          now: Date.now(),
          glyphHalo: input.rules.glyphHalo,
        })
        stampInstances(read.elements, assembled.stamps)
        const image = await capture.page(doc, size, SNAPSHOT_EXCLUDE)
        const hashed = await capture.hash(assembled.sheetsText)
        return {...assembled.measured, image, sheets: hashed} satisfies Measured
      })
      return encoded(Measured, measured)
    })

  const shots = (raw: unknown, signal: AbortSignal) =>
    mirror.alone(signal, async () => {
      const asked = decoded(ShotsInput, raw)
      const doc = await mirror.open(
        {route: asked.route, width: asked.width, height: asked.height, fresh: false},
        signal,
      )
      await mirror.settled(doc, signal)
      const taken = await mirror.frozen(doc, async () => {
        const each: NodeShot[] = []
        for (const node of asked.nodes)
          each.push(
            await capture.node(doc, node, signal).then(
              (shot): NodeShot => ({shot, error: null}),
              (error: unknown): NodeShot => ({shot: null, error: failureMessage(error)}),
            ),
          )
        return each
      })
      return encoded(ShotsOutput, {shots: taken})
    })

  const pictures = async (raw: unknown, signal: AbortSignal) => {
    const asked = decoded(PicturesInput, raw)
    const each: PicturesOutput['pictures'][number][] = []
    for (const picture of asked.pictures)
      each.push(
        await capture.picture(picture.url, picture.width, picture.height, signal).then(
          (image) => ({image, error: null}),
          (error: unknown) => ({image: null, error: failureMessage(error)}),
        ),
      )
    return encoded(PicturesOutput, {pictures: each})
  }

  const route = async () => encoded(RouteOutput, {route: location.pathname})

  return {measure, shots, pictures, route}
}
