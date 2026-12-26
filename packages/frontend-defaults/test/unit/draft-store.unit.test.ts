// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {createDraftStore, type DraftStore} from '../../src/runtime/persistence/drafts.js'

describe('the local draft store keeps the draft it last stored whole', () => {
  const LONG_DRAFT = `long ${'draft '.repeat(12000)}tail`

  const SECOND_DRAFT = `second ${'draft '.repeat(12000)}tail`

  const WITHOUT_BYTES = 'img_without_bytes'

  const referenced = (value: string) => {
    const ids = new Set<string>()
    JSON.parse(value, (_key, item: unknown) => {
      const blob = typeof item === 'object' && item !== null ? Reflect.get(item, 'blob') : undefined
      if (typeof blob !== 'object' || blob === null) return item
      const id = Reflect.get(blob, 'id')
      if (typeof id === 'string') ids.add(id)
      const pieces = Reflect.get(blob, 'ids')
      if (Array.isArray(pieces)) pieces.forEach((piece) => ids.add(String(piece)))
      return item
    })
    return [...ids]
  }

  const contentId = async (blob: Blob) =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')

  const swept = () => {
    const documents = new Map<string, string>()
    const blobs = new Map<string, Blob>()
    let taking = false
    const open = (): DraftStore =>
      createDraftStore({
        get: async (key) => documents.get(key) ?? null,
        set: async (key, value, permitted) => {
          const missing = referenced(value).filter((id) => !blobs.has(id))
          if (missing.every((id) => permitted.includes(id))) documents.set(key, value)
          return missing
        },
        remove: async (key) => {
          documents.delete(key)
        },
        keys: async () => [...documents.keys()],
        clear: async () => {
          documents.clear()
          blobs.clear()
        },
        putBlob: async (blob) => {
          const id = await contentId(blob)
          blobs.set(id, blob)
          if (taking) blobs.delete(id)
          return id
        },
        getBlob: async (id) => blobs.get(id) ?? null,
      })
    const sweepLooseBlobs = () => {
      const used = new Set([...documents.values()].flatMap(referenced))
      ;[...blobs.keys()].filter((id) => !used.has(id)).forEach((id) => blobs.delete(id))
    }
    const takeNewBlobs = (taken: boolean) => {
      taking = taken
    }
    return {open, documents, sweepLooseBlobs, takeNewBlobs}
  }

  it('where a sweep takes the bytes of the next one, so a reader who was not there to see it typed reads the draft it had, an image whose bytes are gone buys no licence to discard the text beside it, the next save lands once the sweeping stops, and a store that has been disposed hands out neither a url nor the text it was holding', async () => {
    const kept = swept()
    const typing = kept.open()
    await typing.setDocument('ses_swept', {text: LONG_DRAFT})
    const whole = kept.documents.get('ses_swept') ?? ''
    expect(JSON.parse(whole)).toEqual({text: {blob: {kind: 'text', ids: referenced(whole)}}})
    expect(referenced(whole).length, 'the pieces the long draft is stored in').toBeGreaterThan(1)

    kept.sweepLooseBlobs()
    kept.takeNewBlobs(true)
    await expect(typing.setDocument('ses_swept', {text: SECOND_DRAFT})).rejects.toThrow(
      'ses_swept could not be stored in this browser',
    )

    expect(kept.documents.get('ses_swept')).toBe(whole)

    await expect(
      typing.setDocument('ses_swept', {text: SECOND_DRAFT, items: [{blob: {id: WITHOUT_BYTES}}]}),
    ).rejects.toThrow('ses_swept could not be stored in this browser')

    expect(kept.documents.get('ses_swept')).toBe(whole)
    expect(await kept.open().getItem('ses_swept')).toBe(JSON.stringify({text: LONG_DRAFT}))

    kept.takeNewBlobs(false)
    await typing.setDocument('ses_swept', {text: SECOND_DRAFT})
    expect(await kept.open().getItem('ses_swept')).toBe(JSON.stringify({text: SECOND_DRAFT}))

    const left = swept()
    const leaving = left.open()
    const image = (await leaving.putBlob(new Blob(['bytes']))) ?? {id: '', url: ''}
    expect(image.url).toMatch(/^blob:/)
    expect(await leaving.resolveBlobUrl(image)).toBe(image.url)

    await left.open().setDocument('ses_left', {text: LONG_DRAFT})
    left.takeNewBlobs(true)
    const saving = leaving.setDocument('ses_left', {text: LONG_DRAFT})
    leaving.dispose()
    await expect(saving).rejects.toThrow('ses_left could not be stored in this browser')

    left.takeNewBlobs(false)
    expect(await leaving.resolveBlobUrl(image)).toBeUndefined()
    expect(await leaving.getItem('ses_left')).toBe(JSON.stringify({text: ''}))
  })
})
