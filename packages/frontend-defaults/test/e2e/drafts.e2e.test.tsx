import {describe, expect, test as baseTest} from 'vitest'
import {z} from 'zod'
import {openBrowserDraftStore, type DraftStore} from '../../src/frontend-defaults.js'

describe('the browser draft store keeps writes across close', () => {
  const test = baseTest.extend<{openStore: () => DraftStore}>({
    openStore: async ({task: _task}, use) => {
      const opened: DraftStore[] = []
      const openStore = () => {
        const store = openBrowserDraftStore(() => true)
        if (store === undefined) throw new Error('expected browser draft store to open')
        opened.push(store)
        return store
      }
      await use(openStore)
      for (const store of opened) store.close()
      const cleanup = openBrowserDraftStore(() => true)
      if (cleanup !== undefined) {
        await cleanup.clear()
        cleanup.close()
      }
    },
  })

  test('a draft and its image saved while the widget closes are there when it opens again', async ({openStore}) => {
    const SavedDraftSchema = z.object({
      text: z.string(),
      attachments: z.array(z.object({blob: z.object({id: z.string()})})),
    })

    const first = openStore()
    const firstBlob = new Blob(['first-image-bytes'], {type: 'text/plain'})
    const firstPut = first.putBlob(firstBlob)
    const firstSave = firstPut.then((ref) =>
      first.setDocument('ses_closing', {text: 'saved while closing', attachments: [{blob: ref}]}),
    )
    first.close()
    const [firstRef] = await Promise.all([firstPut, firstSave])

    const reopened = openStore()
    const firstRaw = await reopened.getItem('ses_closing')
    expect(firstRaw).not.toBeNull()
    const firstDoc = SavedDraftSchema.parse(JSON.parse(firstRaw ?? ''))
    expect(firstDoc.text).toBe('saved while closing')
    expect(firstDoc.attachments[0]?.blob.id).toBe(firstRef.id)
    const firstUrl = await reopened.resolveBlobUrl({id: firstRef.id})
    expect(firstUrl).toMatch(/^blob:/)
    expect(await fetch(firstUrl ?? '').then((response) => response.text())).toBe('first-image-bytes')

    const secondBlob = new Blob(['after-close-bytes'], {type: 'text/plain'})
    const secondPut = first.putBlob(secondBlob)
    const secondSave = secondPut.then((ref) =>
      first.setDocument('ses_after_close', {text: 'saved after close', attachments: [{blob: ref}]}),
    )
    const [secondRef] = await Promise.all([secondPut, secondSave])

    const third = openStore()
    const secondRaw = await third.getItem('ses_after_close')
    expect(secondRaw).not.toBeNull()
    const secondDoc = SavedDraftSchema.parse(JSON.parse(secondRaw ?? ''))
    expect(secondDoc.text).toBe('saved after close')
    expect(secondDoc.attachments[0]?.blob.id).toBe(secondRef.id)
    const secondUrl = await third.resolveBlobUrl({id: secondRef.id})
    expect(secondUrl).toMatch(/^blob:/)
    expect(await fetch(secondUrl ?? '').then((response) => response.text())).toBe('after-close-bytes')
  })
})
