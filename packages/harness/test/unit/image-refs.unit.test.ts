import {log} from 'evlog'
import {join} from 'node:path'
import {ConfigProvider} from 'effect'
import {codex} from '../../src/codex.js'
import {describe, expect, it} from 'vitest'
import {opencode} from '../../src/opencode.js'
import {readdirSync, readFileSync} from 'node:fs'
import {SessionId} from '@conciv/types/chat-types'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {HarnessChatDeps} from '@conciv/types/harness-types'
import type {ModelMessage} from '@conciv/types/chat-message-types'

describe('attaching an image to a harness that takes file references', () => {
  it('codex and opencode each write the attached image into the images folder of its session, never inside the tmp the engine shares, and name its path in the last user message', async () => {
    const pixel = Buffer.from('a png pixel')
    const attached = (): ModelMessage[] => [
      {
        role: 'user',
        content: [
          {type: 'text', content: 'What is wrong here?'},
          {type: 'image', source: {type: 'data', mimeType: 'image/png', value: pixel.toString('base64')}},
        ],
      },
    ]
    const sessionImages = (project: string): string => join(project, '.conciv', 'images', 'ses_session_1')
    const refPath = (prepared: ModelMessage[] | undefined, project: string): string => {
      const content = prepared?.at(-1)?.content
      const part = Array.isArray(content) ? content.at(-1) : undefined
      expect(part?.type).toBe('text')
      if (part?.type !== 'text') return ''
      const written = part.content.indexOf(join(sessionImages(project), 'img-'))
      expect(written).toBeGreaterThan(-1)
      return part.content.slice(written).trim()
    }
    const deps = (cwd: string): HarnessChatDeps => ({
      cwd,
      sessionId: SessionId.parse('ses_session_1'),
      askPermission: async () => ({allowed: true}),
      resumeSessionId: null,
      env: {},
      kind: 'chat',
    })
    const codexProject = tempDir('codex-image-')
    const opencodeProject = tempDir('opencode-image-')

    const codexHarness = codex(ConfigProvider.fromEnvRecord({CODEX_HOME: tempDir('codex-home-')}), log)
    const opencodeHarness = opencode(ConfigProvider.fromEnvRecord({XDG_DATA_HOME: tempDir('opencode-data-')}))
    const codexTurn = await codexHarness.chatConfig(deps(codexProject))
    const opencodeTurn = await opencodeHarness.chatConfig(deps(opencodeProject))
    const codexPrepared = await codexTurn.prepareMessages?.(attached())
    const opencodePrepared = await opencodeTurn.prepareMessages?.(attached())
    const textOnly = await codexTurn.prepareMessages?.([{role: 'user', content: 'No image here'}])

    expect(readFileSync(refPath(codexPrepared, codexProject))).toEqual(pixel)
    expect(readFileSync(refPath(opencodePrepared, opencodeProject))).toEqual(pixel)
    expect(readdirSync(join(codexProject, '.conciv')).toSorted()).toEqual(['.gitignore', 'images'])
    expect(readdirSync(join(opencodeProject, '.conciv')).toSorted()).toEqual(['.gitignore', 'images'])
    expect(textOnly).toEqual([{role: 'user', content: 'No image here'}])
    expect(codexHarness.capabilities.imageInput).toBe('fileRef')
    expect(opencodeHarness.capabilities.imageInput).toBe('fileRef')
  })
})
