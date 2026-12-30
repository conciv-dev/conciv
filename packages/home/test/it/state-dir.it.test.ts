import {Effect} from 'effect'
import type {FileSystem} from 'effect'
import {basename, join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {removeSessionImages, sweepSessionImages} from '../../src/state-dir.js'
import {existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'

describe('the attached images of a project', () => {
  function run<A>(effect: Effect.Effect<A, never, FileSystem.FileSystem>): Promise<A> {
    return Effect.runPromise(effect.pipe(Effect.provide(NodeFileSystem.layer)))
  }

  it('are swept only inside the project, so an images folder that is a symbolic link, and one reached through a linked state folder, keep every entry they point at', async () => {
    const root = tempDir('images-linked-')
    const outside = tempDir('images-outside-')
    mkdirSync(join(outside, 'ses_elsewhere'))
    writeFileSync(join(outside, 'ses_elsewhere', 'img-1.png'), 'a pixel')
    writeFileSync(join(outside, 'developer-file'), 'not conciv')
    mkdirSync(join(root, '.conciv'))
    symlinkSync(outside, join(root, '.conciv', 'images'))

    await run(sweepSessionImages(root, new Set()))
    const pastLinkedImages = readdirSync(outside).toSorted()

    const elsewhere = tempDir('images-elsewhere-')
    mkdirSync(join(elsewhere, 'images', 'ses_elsewhere'), {recursive: true})
    writeFileSync(join(elsewhere, 'images', 'ses_elsewhere', 'img-2.png'), 'a pixel')
    writeFileSync(join(elsewhere, 'images', 'developer-file'), 'not conciv')
    rmSync(join(root, '.conciv'), {recursive: true, force: true})
    symlinkSync(elsewhere, join(root, '.conciv'))

    await run(sweepSessionImages(root, new Set()))

    expect(pastLinkedImages).toEqual(['developer-file', 'ses_elsewhere'])
    expect(readdirSync(join(elsewhere, 'images')).toSorted()).toEqual(['developer-file', 'ses_elsewhere'])
  })

  it('are released only for a name that is a session id, so a recorded id spelled as a path keeps the folder it points at, the images folder itself and the engine temporary folder', async () => {
    const root = tempDir('images-named-')
    const outside = tempDir('images-outside-')
    const images = join(root, '.conciv', 'images')
    writeFileSync(join(outside, 'developer-file'), 'not conciv')
    mkdirSync(join(images, 'ses_kept'), {recursive: true})
    mkdirSync(join(images, 'ses_gone'))
    writeFileSync(join(images, 'ses_gone', 'img-1.png'), 'a pixel')
    mkdirSync(join(root, '.conciv', 'tmp'))
    writeFileSync(join(root, '.conciv', 'tmp', 'engine-temp'), 'a temporary file')

    const released = await run(
      removeSessionImages(root, [`../../../${basename(outside)}`, '..', '', 'ses_gone', 'ses_kept/../../tmp']),
    )

    expect(existsSync(join(outside, 'developer-file'))).toBe(true)
    expect(existsSync(join(root, '.conciv', 'tmp', 'engine-temp'))).toBe(true)
    expect(existsSync(images)).toBe(true)
    expect(readdirSync(images)).toEqual(['ses_kept'])
    expect(released).toBe(1)
  })
})
