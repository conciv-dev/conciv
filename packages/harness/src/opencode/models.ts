import {z} from 'zod'
import {Effect, Stream} from 'effect'
import type {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import type {Readable} from 'node:stream'
import {causeFrom, harnessErrors} from '@conciv/errors'
import {type ChildProcess, spawn} from 'node:child_process'
import type {HarnessModel} from '@conciv/types/harness-types'
import * as NodeStream from '@effect/platform-node/NodeStream'
import {GROUP_EXIT_TIMEOUT_MS, killLeftovers} from '../local-sandbox.js'

const LISTING_TIMEOUT_MS = 30_000

const LISTING_BUFFER_BYTES = 64 * 1024 * 1024

const MODEL_BLOCK = /^\{\n[\s\S]*?\n\}$/gm

const ListedModelSchema = z
  .object({
    id: z.string(),
    providerID: z.string(),
    name: z.string(),
    release_date: z.string().optional(),
    status: z.string().optional(),
  })
  .loose()

type ListedModel = z.infer<typeof ListedModelSchema>

function parsedBlock(block: string): ListedModel[] {
  try {
    const parsed = ListedModelSchema.safeParse(JSON.parse(block))
    return parsed.success ? [parsed.data] : []
  } catch {
    return []
  }
}

const REGION_ROUTE = /^(global|us|us-gov|eu|apac|au|jp|ca|in)\./

function newestFirst(left: ListedModel, right: ListedModel): number {
  return (right.release_date ?? '').localeCompare(left.release_date ?? '')
}

function routeKey(model: ListedModel): string {
  return `${model.providerID}/${model.id.replace(REGION_ROUTE, '')}`
}

function oneRoute(routes: ListedModel[]): ListedModel[] {
  const unrouted = routes.find((route) => !REGION_ROUTE.test(route.id))
  const chosen = routes.find((route) => route.id.startsWith('global.')) ?? unrouted ?? routes[0]
  return chosen ? [{...chosen, name: unrouted?.name ?? chosen.name}] : []
}

function distinctModels(listed: ListedModel[]): ListedModel[] {
  const routed = Object.values(Object.groupBy(listed, routeKey)).flatMap((routes) => oneRoute(routes ?? []))
  return Object.values(Object.groupBy(routed, (model) => `${model.providerID}/${model.name}`)).flatMap(
    (same) => same?.slice(0, 1) ?? [],
  )
}

const GoneSchema = z.object({code: z.literal('ESRCH')})

function signalGroup(group: number, groupSignal: NodeJS.Signals): void {
  try {
    process.kill(-group, groupSignal)
  } catch (error) {
    if (!GoneSchema.safeParse(error).success) throw error
  }
}

function listingFailed(cause: unknown) {
  return harnessErrors.MODELS_NOT_LISTED({harness: 'opencode', ...causeFrom(cause)})
}

const endGroup = Effect.fn('core.harness.stopModelListing')(function* (child: ChildProcess) {
  const group = child.pid
  if (group === undefined) return
  const send = (signal: NodeJS.Signals) =>
    Effect.try({
      try: () => signalGroup(group, signal),
      catch: (cause) => harnessErrors.CLI_STOP_FAILED(causeFrom(cause)),
    })
  yield* send('SIGTERM')
  yield* killLeftovers(group, send('SIGKILL'))
  if (child.exitCode !== null || child.signalCode !== null) return
  yield* Effect.callback<void>((resume) => {
    const exited = () => resume(Effect.void)
    child.once('exit', exited)
    if (child.exitCode !== null || child.signalCode !== null) exited()
    return Effect.sync(() => child.off('exit', exited))
  }).pipe(
    Effect.timeoutOrElse({
      duration: GROUP_EXIT_TIMEOUT_MS,
      orElse: () => Effect.fail(harnessErrors.CLI_STOP_FAILED({})),
    }),
  )
})

const readCapped = Effect.fn('core.harness.readModelListing')(function* (stream: Readable) {
  const chunks: Uint8Array[] = []
  let size = 0
  yield* NodeStream.fromReadable({evaluate: () => stream, onError: listingFailed}).pipe(
    Stream.runForEach((chunk) => {
      size += chunk.byteLength
      if (size > LISTING_BUFFER_BYTES)
        return Effect.fail(harnessErrors.MODEL_LIST_TOO_LARGE({limit: LISTING_BUFFER_BYTES}))
      chunks.push(chunk)
      return Effect.void
    }),
  )
  return Buffer.concat(chunks).toString('utf8')
})

function closed(child: ChildProcess) {
  return Effect.callback<void, EvlogError>((resume) => {
    const done = () => resume(Effect.void)
    const fail = (cause: unknown) => resume(Effect.fail(listingFailed(cause)))
    child.once('error', fail)
    child.once('close', done)
    return Effect.sync(() => {
      child.off('error', fail)
      child.off('close', done)
    })
  })
}

const listingOutput = Effect.fn('core.harness.listOpenCode')(function* () {
  const child = yield* Effect.acquireRelease(
    Effect.try({
      try: () => spawn('opencode', ['models', '--verbose'], {detached: true}),
      catch: listingFailed,
    }),
    (processHandle) =>
      endGroup(processHandle).pipe(
        Effect.catch((cause) => Log.error('Stopping the OpenCode model listing failed', {cause})),
      ),
  )
  const [, stdout, stderr] = yield* Effect.all([closed(child), readCapped(child.stdout), readCapped(child.stderr)], {
    concurrency: 3,
  }).pipe(
    Effect.timeout(LISTING_TIMEOUT_MS),
    Effect.catchTag('TimeoutError', (cause) => Effect.fail(listingFailed(cause))),
  )
  if (child.exitCode !== 0)
    return yield* Effect.fail(
      harnessErrors.OPENCODE_MODELS_FAILED({exit: String(child.exitCode ?? child.signalCode), stderr: stderr.trim()}),
    )
  return stdout
}, Effect.scoped)

export const opencodeModels = Effect.fn('core.harness.opencodeModels')(function* (): Effect.fn.Return<
  HarnessModel[],
  EvlogError
> {
  const stdout = yield* listingOutput()
  const listed = distinctModels(
    (stdout.match(MODEL_BLOCK) ?? [])
      .flatMap(parsedBlock)
      .filter((model) => model.status !== 'deprecated')
      .toSorted(newestFirst),
  )
  const byName = Object.groupBy(listed, (model) => model.name)
  return listed.map((model) => ({
    id: `${model.providerID}/${model.id}`,
    name: (byName[model.name]?.length ?? 0) > 1 ? `${model.name} · ${model.providerID}` : model.name,
    description: model.providerID,
    group: 'OpenCode',
  }))
})
