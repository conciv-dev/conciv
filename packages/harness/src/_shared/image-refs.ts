import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {Effect, FileSystem} from 'effect'
import {lastUserImages} from './text-adapter.js'
import {causeFrom, harnessErrors} from '@conciv/errors'
import type {HarnessImage} from '@conciv/types/harness-types'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {concivStateDir, ensureStateDirectory} from '@conciv/home/state-dir'

const FILE_REF_PREFIX = '\n\nAttached image files (open and look at them before answering):'

const IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
}

const writeImageFiles = Effect.fn('core.harness.imageFiles')(function* (
  harness: string,
  images: HarnessImage[],
  cwd: string,
) {
  const tmpDir = join(yield* ensureStateDirectory(concivStateDir(cwd)), 'tmp')
  const fs = yield* FileSystem.FileSystem
  const failed = (cause: unknown) => harnessErrors.IMAGE_FILES_FAILED({harness, ...causeFrom(cause)})
  yield* fs.makeDirectory(tmpDir, {recursive: true}).pipe(Effect.mapError(failed))
  return yield* Effect.forEach(
    images,
    (image) => {
      const path = join(tmpDir, `img-${randomUUID()}.${IMAGE_EXT[image.mediaType] ?? 'png'}`)
      return fs.writeFile(path, Buffer.from(image.dataBase64, 'base64')).pipe(Effect.mapError(failed), Effect.as(path))
    },
    {concurrency: 'unbounded'},
  )
}, Effect.provide(NodeFileSystem.layer))

export const withImageFileRefs = Effect.fn('core.harness.withImageFileRefs')(function* (
  harness: string,
  messages: ModelMessage[],
  cwd: string,
) {
  const images = lastUserImages(messages)
  if (!images.length) return messages
  const refsText = `${FILE_REF_PREFIX} ${(yield* writeImageFiles(harness, images, cwd)).join(' ')}`
  const lastUserIndex = messages.findLastIndex((message) => message.role === 'user')
  return messages.map((message, index): ModelMessage => {
    if (index !== lastUserIndex) return message
    if (typeof message.content === 'string' || message.content === null) {
      return {...message, content: `${message.content ?? ''}${refsText}`}
    }
    return {...message, content: [...message.content, {type: 'text', content: refsText}]}
  })
})
