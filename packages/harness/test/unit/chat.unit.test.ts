import {readFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {SessionId} from '@conciv/types/chat-types'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {claudeChatConfig, claudeExecutable} from '../../src/claude/chat.js'
import {FILE_REF_PREFIX, type HarnessChatDeps} from '@conciv/types/harness-types'

describe('preparing a turn', () => {
  it('Compact sends /compact, every image part of a turn becomes an @file ref to a file written in the images folder of the session, the CLI only pre-allows the conciv bridge and never offers its own AskUserQuestion, MCP calls get an hour unless the caller says otherwise, and a CLI path with whitespace is refused', async () => {
    const project = tempDir('claude-chat-')
    const deps: HarnessChatDeps = {
      cwd: project,
      sessionId: SessionId.parse('ses_session_1'),
      askPermission: async () => ({allowed: true}),
      resumeSessionId: null,
      env: {},
      kind: 'chat',
    }
    const pixel = Buffer.from('a png pixel')
    const photo = Buffer.from('a jpeg photo')

    const compacted = await (
      await claudeChatConfig({...deps, kind: 'compact'})
    ).prepareMessages?.([
      {role: 'user', content: 'Fix the login button'},
      {role: 'assistant', content: 'The button now submits'},
      {role: 'user', content: 'Summarise'},
    ])
    const attached = await (
      await claudeChatConfig(deps)
    ).prepareMessages?.([
      {
        role: 'user',
        content: [
          {type: 'text', content: 'What is wrong here?'},
          {type: 'image', source: {type: 'data', mimeType: 'image/png', value: pixel.toString('base64')}},
          {type: 'image', source: {type: 'data', mimeType: 'image/jpeg', value: photo.toString('base64')}},
        ],
      },
    ])
    const refs = attached?.at(-1)?.content
    const refText = Array.isArray(refs) ? refs.at(-1) : undefined
    const refPaths =
      refText?.type === 'text'
        ? refText.content
            .slice(`${FILE_REF_PREFIX} `.length)
            .split(' ')
            .map((ref) => ref.slice(1))
        : []
    const images = join(project, '.conciv', 'tmp', 'images', 'ses_session_1')

    expect(compacted).toEqual([
      {role: 'user', content: 'Fix the login button'},
      {role: 'assistant', content: 'The button now submits'},
      {role: 'user', content: '/compact'},
    ])
    expect(refText).toEqual({
      type: 'text',
      content: expect.stringMatching(
        new RegExp(
          `^${RegExp.escape(`${FILE_REF_PREFIX} @${join(images, 'img-')}`)}[0-9a-f-]+\\.png @${RegExp.escape(join(images, 'img-'))}[0-9a-f-]+\\.jpg$`,
        ),
      ),
    })
    expect(refPaths.map((path) => dirname(path))).toEqual([images, images])
    expect(refPaths.map((path) => readFileSync(path))).toEqual([pixel, photo])
    expect(Reflect.get((await claudeChatConfig(deps)).adapter, 'adapterConfig')).toMatchObject({
      allowedTools: ['mcp__tanstack'],
      disallowedTools: ['AskUserQuestion'],
      env: {MCP_TOOL_TIMEOUT: '3600000', CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '0'},
    })
    expect(
      Reflect.get((await claudeChatConfig({...deps, env: {MCP_TOOL_TIMEOUT: '999000'}})).adapter, 'adapterConfig'),
    ).toMatchObject({env: {MCP_TOOL_TIMEOUT: '999000'}})
    expect(() => claudeExecutable('/x/plug ins')).toThrow('contains whitespace')
    expect(() => claudeExecutable(null, '/t/my settings.json')).toThrow('contains whitespace')
  })
})
