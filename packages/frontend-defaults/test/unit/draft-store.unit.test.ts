// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {createDraftStore, type DraftStore} from '../../src/runtime/persistence/drafts.js'

describe('the local draft store keeps the draft it last stored whole', () => {
  const LONG_DRAFT = `long ${'draft '.repeat(4000)}tail`

  const SECOND_DRAFT = `second ${'draft '.repeat(4000)}tail`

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

  const swept = () => {
    const documents = new Map<string, string>()
    const blobs = new Map<string, Blob>()
    let sweeping = false
    const open = (): DraftStore =>
      createDraftStore({
        get: async (key) => documents.get(key) ?? null,
        set: async (key, value, strict) => {
          const missing = referenced(value).filter((id) => !blobs.has(id))
          if (!strict || missing.length === 0) documents.set(key, value)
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
          const id = crypto.randomUUID()
          blobs.set(id, blob)
          if (sweeping) blobs.delete(id)
          return id
        },
        getBlob: async (id) => blobs.get(id) ?? null,
      })
    const sweepLooseBlobs = () => {
      const used = new Set([...documents.values()].flatMap(referenced))
      ;[...blobs.keys()].filter((id) => !used.has(id)).forEach((id) => blobs.delete(id))
      sweeping = true
    }
    return {open, documents, sweepLooseBlobs}
  }

  it('where a sweep takes the bytes of the next one, so a reader who was not there to see it typed reads the draft it had, and hands out no url for a blob once it has been disposed', async () => {
    const kept = swept()
    const typing = kept.open()
    await typing.setDocument('ses_swept', {text: LONG_DRAFT})
    const whole = kept.documents.get('ses_swept') ?? ''
    expect(JSON.parse(whole)).toEqual({text: {blob: {kind: 'text', ids: referenced(whole)}}})
    expect(referenced(whole).length).toBeGreaterThan(0)

    kept.sweepLooseBlobs()
    await expect(typing.setDocument('ses_swept', {text: SECOND_DRAFT})).rejects.toThrow(
      'ses_swept could not be stored in this browser',
    )

    expect(kept.documents.get('ses_swept')).toBe(whole)
    expect(await kept.open().getItem('ses_swept')).toBe(JSON.stringify({text: LONG_DRAFT}))

    const left = swept().open()
    const image = (await left.putBlob(new Blob(['bytes']))) ?? {id: '', url: ''}
    expect(image.url).toMatch(/^blob:/)
    expect(await left.resolveBlobUrl(image)).toBe(image.url)
    left.dispose()
    expect(await left.resolveBlobUrl(image)).toBeUndefined()
  })
})
