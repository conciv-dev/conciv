import {Effect, Stream} from 'effect'
import {expect, test} from 'vitest'
import {defineHarness, type HarnessAdapter} from '@conciv/harness'
import type {HarnessCapabilities, HarnessModel} from '@conciv/types/harness-types'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import {streamHarnessMenu} from '../../src/engine/api/rpc/sessions.js'

test('the menu sends each harness as it settles, in the engine’s order, a failing one degraded, and leaving it aborts a listing still running', async () => {
  const capabilities = {
    resume: false,
    permissionGate: 'none',
    transcriptHistory: false,
    compaction: false,
    systemPrompt: 'none',
    mcp: 'none',
    slashCommands: 'none',
    imageInput: false,
    init: 'none',
    login: 'probe',
  } satisfies HarnessCapabilities
  const cli = (
    id: string,
    parts: {
      models: (options: {signal: AbortSignal}) => Promise<HarnessModel[]>
      defaultModel?: () => Promise<string>
      login: () => Promise<HarnessLoginStatus>
    },
  ): HarnessAdapter =>
    defineHarness({
      id,
      binName: id,
      chatConfig: () => Promise.reject(new Error(`${id} only lists`)),
      capabilities,
      ...parts,
    })
  const openMenu = async (harnesses: readonly HarnessAdapter[]) =>
    (await Effect.runPromise(Stream.toAsyncIterableEffect(streamHarnessMenu(harnesses))))[Symbol.asyncIterator]()
  const slowModels = Promise.withResolvers<HarnessModel[]>()
  const slowSignals: AbortSignal[] = []
  const fails = async (): Promise<never> => {
    throw new Error('the CLI exited with 1')
  }
  const slow = cli('slow', {
    models: ({signal}) => {
      slowSignals.push(signal)
      return slowModels.promise
    },
    login: async () => ({loggedIn: true}),
  })
  const listing = cli('listing', {
    models: async () => [{id: 'fast-1', name: 'Fast 1'}],
    defaultModel: async () => 'fast-1',
    login: async () => ({loggedIn: false, message: 'listing is not logged in'}),
  })
  const broken = cli('broken', {models: fails, defaultModel: fails, login: fails})
  const listed = {id: 'listing', models: [{id: 'fast-1'}], defaultModel: 'fast-1', modelsFailed: false}
  const degraded = {
    id: 'broken',
    models: [],
    modelsFailed: true,
    defaultModel: null,
    login: {loggedIn: false, message: 'The engine could not verify this harness login.'},
  }

  const left = await openMenu([slow, listing, broken])
  await left.next()
  await left.next()
  await left.return?.()
  expect(slowSignals[0]?.aborted).toBe(true)

  const menu = await openMenu([slow, listing, broken])
  expect((await menu.next()).value).toHaveLength(1)
  expect((await menu.next()).value).toMatchObject([listed, degraded])
  slowModels.resolve([{id: 'slow-1', name: 'Slow 1'}])
  expect((await menu.next()).value).toMatchObject([
    {id: 'slow', models: [{id: 'slow-1'}], defaultModel: 'slow-1', modelsFailed: false, login: {loggedIn: true}},
    {...listed, login: {loggedIn: false, message: 'listing is not logged in'}},
    degraded,
  ])
  expect(await menu.next()).toMatchObject({done: true})
})
