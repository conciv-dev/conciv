import {join} from 'node:path'
import {describe, vi} from 'vitest'
import {TestLLM} from '../utils/engine.js'
import {test} from '../utils/engine-test.js'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {mkdirSync, readdirSync, realpathSync, symlinkSync, writeFileSync} from 'node:fs'

describe('sessions', () => {
  test("the list answers the newest session first, a page at a time, every run is listed with its model and outcome, and a plugin's engine part lists the same runs", async ({
    createEngine,
    connect,
    fakeTimers,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/insights-reader']})
    const client = connect(engine)
    const now = Date.now()
    fakeTimers({toFake: ['Date'], now: now + 1_000})
    const oldest = await client.sessions.create()
    vi.setSystemTime(now + 2_000)
    const middle = await client.sessions.create()
    vi.setSystemTime(now + 3_000)
    const newest = await client.sessions.create()
    const first = await client.sessions.list({limit: 2})
    const second = await client.sessions.list({limit: 2, cursor: first.next})

    expect(first.sessions.map((session) => session.id)).toEqual([newest.sessionId, middle.sessionId])
    expect(second.sessions.map((session) => session.id)).toEqual([oldest.sessionId, engine.session.id])
    expect(second.next).toBeNull()

    const other = await engine.newSession()
    vi.setSystemTime(now + 4_000)
    await engine.reply(TestLLM.text('First answer'))
    await engine.session.send('one')
    vi.setSystemTime(now + 5_000)
    await engine.reply(TestLLM.failAfter(new Error('the model is down')))
    await expect(engine.session.send('two')).rejects.toThrow('the model is down')
    vi.setSystemTime(now + 6_000)
    await engine.reply(TestLLM.text('Other answer'))
    await other.send('three')
    const runs = await client.runs.list({})
    const narrowed = await client.runs.list({sessionId: engine.session.id})
    const firstRun = await client.runs.list({limit: 1})
    const secondRun = await client.runs.list({limit: 1, cursor: firstRun.next ?? undefined})
    const thirdRun = await client.runs.list({limit: 1, cursor: secondRun.next ?? undefined})

    expect(runs.next).toBeNull()
    expect(runs.runs).toEqual([
      expect.objectContaining({
        sessionId: other.id,
        model: 'engine',
        status: 'completed',
        startedAt: now + 6_000,
        durationMs: expect.any(Number),
        usage: expect.objectContaining({inputTokens: expect.any(Number), outputTokens: expect.any(Number)}),
      }),
      expect.objectContaining({
        sessionId: engine.session.id,
        model: 'engine',
        status: 'failed',
        startedAt: now + 5_000,
        error: expect.stringContaining('the model is down'),
      }),
      expect.objectContaining({
        sessionId: engine.session.id,
        model: 'engine',
        status: 'completed',
        startedAt: now + 4_000,
        durationMs: expect.any(Number),
        usage: expect.objectContaining({inputTokens: expect.any(Number), outputTokens: expect.any(Number)}),
      }),
    ])
    expect(narrowed.runs.map((run) => run.startedAt)).toEqual([now + 5_000, now + 4_000])
    expect([...firstRun.runs, ...secondRun.runs, ...thirdRun.runs].map((run) => run.runId)).toEqual(
      runs.runs.map((run) => run.runId),
    )
    expect(thirdRun.next).toBeNull()
    expect(await engine.rpc.call('insights-reader', 'runs', {})).toEqual(runs)
  })

  test.concurrent('a new session previews as an empty page, a rename reaches the event stream and get answers the title cleaned, and an unknown id is refused until its first message makes it, readable before the reply ends', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine()
    const client = connect(engine)
    const {sessionId} = await client.sessions.create()
    await expect(client.sessions.preview({sessionId, before: null, limit: 10})).resolves.toEqual({
      messages: [],
      earlier: null,
    })
    const events = (await client.event.subscribe({types: ['session.renamed']}))[Symbol.asyncIterator]()
    await events.next()
    await client.sessions.rename({sessionId, title: '  Plan  the\u0007 trip\n'})

    await expect(events.next()).resolves.toMatchObject({
      value: {type: 'session.renamed', data: {sessionID: sessionId, title: 'Plan the trip'}},
    })
    await expect(client.sessions.get({sessionId})).resolves.toMatchObject({
      id: sessionId,
      title: 'Plan the trip',
    })
    await expect(client.sessions.get({sessionId: 'ses_00000000-0000-4000-8000-000000000000'})).rejects.toThrow(
      expect.objectContaining({code: 'NOT_FOUND'}),
    )
    await expect(
      client.sessions.preview({sessionId: 'ses_00000000-0000-4000-8000-000000000000', before: null, limit: 10}),
    ).rejects.toThrow(expect.objectContaining({code: 'NOT_FOUND'}))
    await expect(client.sessions.resolve({id: 'ses_00000000-0000-4000-8000-000000000000'})).rejects.toThrow(
      expect.objectContaining({code: 'NOT_FOUND'}),
    )

    const reply = await engine.gate()
    await engine.reply(TestLLM.text('Hello Ada'))
    const turn = await client.chat.send({
      sessionId: 'ses_00000000-0000-4000-8000-000000000000',
      runId: 'run-first-message',
      messages: [{id: 'message-1', role: 'user', content: 'My name is Ada'}],
    })
    await expect(client.sessions.resolve({id: 'ses_00000000-0000-4000-8000-000000000000'})).resolves.toEqual({
      sessionId: 'ses_00000000-0000-4000-8000-000000000000',
    })
    await expect(client.sessions.get({sessionId: 'ses_00000000-0000-4000-8000-000000000000'})).resolves.toMatchObject({
      id: 'ses_00000000-0000-4000-8000-000000000000',
    })
    await reply.release()
    const replied: ChatEvent[] = []
    for await (const event of turn) replied.push(event)

    expect(replied).toContainEqual(expect.objectContaining({type: 'RUN_FINISHED'}))
    await expect(client.sessions.resolve({id: 'ses_00000000-0000-4000-8000-000000000000'})).resolves.toEqual({
      sessionId: 'ses_00000000-0000-4000-8000-000000000000',
    })
    await expect(client.sessions.get({sessionId: 'ses_00000000-0000-4000-8000-000000000000'})).resolves.toMatchObject({
      title: 'My name is Ada',
    })
  })

  test.concurrent('a deleted session leaves the list and refuses a new turn and a compact, and restore brings it back', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const client = connect(await createEngine())
    const {sessionId} = await client.sessions.create()
    await client.sessions.delete({sessionId})
    const afterDelete = await client.sessions.list({})
    const turn = await client.chat.send({
      sessionId,
      runId: 'run-after-delete',
      messages: [{id: 'message-1', role: 'user', content: 'Hello'}],
    })
    const events: ChatEvent[] = []
    for await (const event of turn) events.push(event)
    await expect(client.sessions.model({sessionId, model: 'sonnet'})).rejects.toMatchObject({code: 'DELETED'})
    await expect(client.sessions.compact({sessionId})).rejects.toMatchObject({code: 'DELETED'})
    await expect(
      client.sessions.compact({sessionId: 'ses_00000000-0000-4000-8000-000000000000'}),
    ).rejects.toMatchObject({code: 'NOT_FOUND'})
    await client.sessions.restore({sessionId})
    const afterRestore = await client.sessions.list({})

    expect(afterDelete.sessions.map((session) => session.id)).not.toContain(sessionId)
    expect(events).toContainEqual(expect.objectContaining({type: 'RUN_ERROR', code: 'session.DELETED'}))
    expect(afterRestore.sessions.map((session) => session.id)).toContain(sessionId)
  })

  test('the attached images of a deleted session wait out the retention, so a restore finds them, and an engine start removes the images of a session deleted past it and of one this project no longer records', async ({
    createEngine,
    connect,
    fakeTimers,
    expect,
  }) => {
    const engine = await createEngine({historyRetention: '1m'})
    const client = connect(engine)
    const images = join(engine.root, '.conciv', 'tmp', 'images')
    const kept = await client.sessions.create()
    const deleted = await client.sessions.create()
    const plant = (sessionId: string, names: string[]): void => {
      mkdirSync(join(images, sessionId), {recursive: true})
      for (const name of names) writeFileSync(join(images, sessionId, name), 'a pixel')
    }
    plant(kept.sessionId, ['img-1.png'])
    plant(deleted.sessionId, ['img-2.png', 'img-3.jpg'])
    plant('ses_crashed_run', ['img-4.png'])

    const before = readdirSync(images).toSorted()
    await client.sessions.delete({sessionId: deleted.sessionId})
    const afterDelete = readdirSync(images).toSorted()
    await client.sessions.restore({sessionId: deleted.sessionId})
    const afterRestore = readdirSync(join(images, deleted.sessionId)).toSorted()
    await client.sessions.delete({sessionId: deleted.sessionId})
    await engine.restart()
    const withinRetention = readdirSync(images).toSorted()
    fakeTimers({toFake: ['Date'], now: Date.now() + 2 * 60_000})
    await engine.restart()
    const pastRetention = readdirSync(images).toSorted()

    expect(before).toEqual([deleted.sessionId, kept.sessionId, 'ses_crashed_run'].toSorted())
    expect(afterDelete).toEqual([deleted.sessionId, kept.sessionId, 'ses_crashed_run'].toSorted())
    expect(afterRestore).toEqual(['img-2.png', 'img-3.jpg'])
    expect(withinRetention).toEqual([deleted.sessionId, kept.sessionId].toSorted())
    expect(pastRetention).toEqual([kept.sessionId])
    expect(readdirSync(join(images, kept.sessionId))).toEqual(['img-1.png'])
  })
})

describe.concurrent('native sessions', () => {
  test('a past CLI session is found by what was said in it, with the command that resumes it, and a folder spelled through a symlink or by a gone path, opened before the first search everywhere, is one folder, so a session of this project spelled through its link is found like any other of it', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const otherProject = tempDir('other-project-')
    const project = realpathSync(tempDir('linked-project-'))
    const projectLink = join(tempDir('project-link-'), 'project')
    symlinkSync(project, projectLink)
    const covered = realpathSync(tempDir('covered-folder-'))
    const coveredLink = join(tempDir('covered-link-'), 'covered')
    symlinkSync(covered, coveredLink)
    const gone = join(tempDir('gone-parent-'), 'gone')
    const unrelated = tempDir('unrelated-folder-')
    const said = (id: string, content: string): ChatMessage[] => [{id, role: 'user', parts: [{type: 'text', content}]}]
    const session = (id: string, cwd: string, derivedTitle: string, content: string) => ({
      id,
      cwd,
      derivedTitle,
      updatedAt: 1_000,
      messages: said(`${id}-message`, content),
    })
    const engine = await createEngine(
      {},
      {
        directory: project,
        harnesses: [
          {
            id: 'engine',
            sessions: [
              {
                id: 'past-login',
                cwd: otherProject,
                derivedTitle: 'Fix the login form',
                updatedAt: 1_000,
                messages: [
                  {id: 'm1', role: 'user', parts: [{type: 'text', content: 'the submit button throws a stacktrace'}]},
                  {id: 'm2', role: 'assistant', parts: [{type: 'text', content: 'The token expired'}]},
                ],
              },
              session('through-project-link', projectLink, 'Walrus through the project link', 'linked'),
              session('covered-by-link', coveredLink, 'Opened by its link', 'opened'),
              session('covered-real-path', covered, 'Walrus at the covered real path', 'real'),
              session('gone-covered', gone, 'Opened where it is gone', 'opened'),
              session('gone-trailing-slash', `${gone}/`, 'Walrus where it is gone, with a slash', 'slash'),
              session('unrelated', unrelated, 'Walrus in an unrelated folder', 'unrelated'),
            ],
          },
          {
            id: 'second',
            sessions: [session('second-unrelated', unrelated, 'Walrus from the second harness', 'second')],
          },
        ],
      },
    )
    const client = connect(engine)
    const versions = (await client.sessions.changes())[Symbol.asyncIterator]()
    await versions.next()
    const page = {before: null, limit: 10}
    const readFound = async (): Promise<Awaited<ReturnType<typeof client.sessions.search>>> => {
      await versions.next()
      const found = await client.sessions.search({term: 'stacktrace', everywhere: true})
      return found.sessions.length > 0 ? found : readFound()
    }

    await client.sessions.list({})
    await client.sessions.preview({...page, harness: 'engine', nativeId: 'covered-by-link', cwd: coveredLink})
    await client.sessions.preview({...page, harness: 'engine', nativeId: 'gone-covered', cwd: gone})
    const walrus = await client.sessions.search({term: 'walrus', everywhere: true})
    expect(walrus.sessions.map((hit) => hit.title).toSorted()).toEqual([
      'Walrus from the second harness',
      'Walrus in an unrelated folder',
      'Walrus through the project link',
    ])

    const found = await readFound()
    expect(found.sessions).toEqual([
      expect.objectContaining({
        title: 'Fix the login form',
        excerpt: expect.stringContaining('stacktrace'),
        resume: `cd '${otherProject}' && 'engine' 'past-login'`,
      }),
    ])
  })
})
