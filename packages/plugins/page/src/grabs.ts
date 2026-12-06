import {Effect} from 'effect'
import {CONCIV_STATE_DIR} from '@conciv/types/state-types'
import {PromptPresentationSchema} from '@conciv/types/chat-message-types'
import type {SessionPrompt} from '@conciv/backend-plugin-api/effect/session'
import {GRAB_NOTE_ORIGIN, readGrabId} from './page-helpers.js'
import {GrabId, StoredGrab} from '@conciv/protocol/page'
import type {Disk} from './files.js'

export type GrabStore = ReturnType<typeof makeGrabStore>

export function makeGrabStore({fileSystem, path, root}: Disk) {
  const directory = path.join(root, CONCIV_STATE_DIR, 'page', 'grabs')
  const file = (id: GrabId) => path.join(directory, `${id}.json`)

  const save = Effect.fn('page.grabs.save')(function* (grab: StoredGrab) {
    const id = GrabId.parse(`grab_${crypto.randomUUID()}`)
    yield* fileSystem.makeDirectory(directory, {recursive: true})
    yield* fileSystem.writeFileString(`${file(id)}.tmp`, JSON.stringify(grab), {flag: 'wx'})
    yield* fileSystem.rename(`${file(id)}.tmp`, file(id))
    return id
  })

  const get = (id: GrabId) =>
    fileSystem.readFileString(file(id)).pipe(
      Effect.flatMap((text) => Effect.try(() => StoredGrab.parse(JSON.parse(text)))),
      Effect.orElseSucceed(() => null),
    )

  return {save, get}
}

export function addPictures(store: GrabStore) {
  return Effect.fn('page.grabs.addPictures')(function* (input: SessionPrompt) {
    const notes = PromptPresentationSchema.safeParse(input.metadata).data?.comments ?? []
    const ids = notes.flatMap((note) => (note.origin === GRAB_NOTE_ORIGIN ? readGrabId(note.href) : []))
    for (const id of ids) {
      const grab = yield* store.get(id)
      if (grab?.preview?.kind !== 'image') continue
      input.prompt.files = [...(input.prompt.files ?? []), {uri: grab.preview.dataUrl}]
    }
  })
}
