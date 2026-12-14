import {useLog} from '@conciv/frontend-plugin-api/host'
import {
  batch,
  createEffect,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  getOwner,
  on,
  onCleanup,
  untrack,
  type Accessor,
} from 'solid-js'
import type {Composer, MountedSession, SessionScreen} from '@conciv/frontend-plugin-api'
import type {DraftItem} from '@conciv/types/chat-types'
import {AbsolutePath} from '@conciv/protocol/schema'
import {useQuery} from '@conciv/client'
import {useConnected, useLiveSessions} from '../../app/context'
import {useEngine} from '../../app/engine-provider.js'
import {createSessionRun} from '../../app/live-sessions.js'
import {usePluginAttachment} from './attachment'
import {decodeNotes, NoteContextItem, noteItem, noteValue} from '../../composer/note-schema'
import type {ComposerBinding} from './host-apis'
import {useDrafts} from '../../app/drafts-provider.js'
import type {Draft} from '../../app/session-draft.js'

type ObjectRoot = {dispose?: () => void}

type ComposerTarget = {
  readonly text: Accessor<string>
  readonly setText: (value: string) => void
  readonly insert: (text: string) => void
  readonly items: Accessor<DraftItem[]>
  readonly addItem: (item: DraftItem) => void
  readonly updateItem: (key: string, value: DraftItem['value']) => void
  readonly removeItem: (key: string) => void
}

const commentNotes = (items: readonly DraftItem[], commentId: string) =>
  decodeNotes(items).filter((entry) => entry.note.commentId === commentId)

type BoundComposer = {readonly sessionId: string; readonly binding: ComposerBinding}

function withComposerChange(draft: Draft, change: (target: ComposerTarget) => void): Draft {
  const edited = {draft}
  const place = (text: string, caret: number) => {
    edited.draft = {...edited.draft, draft: text, selection: {start: caret, end: caret}}
  }
  const setItems = (items: DraftItem[]) => {
    edited.draft = {...edited.draft, items}
  }

  change({
    text: () => edited.draft.draft,
    setText: (value) => place(value, value.length),
    insert(text) {
      const {start, end} = edited.draft.selection

      place(edited.draft.draft.slice(0, start) + text + edited.draft.draft.slice(end), start + text.length)
    },
    items: () => [...edited.draft.items],
    addItem(item) {
      if (!edited.draft.items.some((entry) => entry.key === item.key)) setItems([...edited.draft.items, item])
    },
    updateItem: (key, value) => setItems(edited.draft.items.map((entry) => (entry.key === key ? {key, value} : entry))),
    removeItem: (key) => setItems(edited.draft.items.filter((entry) => entry.key !== key)),
  })

  return edited.draft
}

export function createMountedSession(session: {readonly id: Accessor<string>}) {
  const log = useLog()
  const {utils} = useEngine()
  const drafts = useDrafts()
  const connection = useConnected()
  const liveSessions = useLiveSessions()
  const attachment = usePluginAttachment()
  const engine = attachment.engine
  const listed = useQuery(() => ({...utils.meta.project.queryOptions(), enabled: connection()}))
  const owner = getOwner()
  const [binding, setBinding] = createSignal<BoundComposer>()
  const draft = createMemo(() => drafts.of(session.id()))

  const shownInput = () =>
    untrack(() => {
      const bound = binding()
      return bound?.sessionId === session.id() ? bound.binding.input() : undefined
    })

  const write = (change: (target: ComposerTarget) => void) => {
    drafts.of(untrack(session.id)).set((current) => withComposerChange(current, change))
  }

  const composerRef: Composer = {
    text: () => draft().value().draft,
    insert(text) {
      const value = text.replace(/\r\n?/g, '\n')

      if (!value) return
      const input = shownInput()
      if (input) return input.insert(value)
      write((draft) => draft.insert(value))
    },
    setText: (value) => write((draft) => draft.setText(value.replace(/\r\n?/g, '\n'))),
    model: () => undefined,
    setModel: () => false,
    setVariant: () => false,
    attach(part) {
      if (part.type !== 'note') {
        log.error({
          message: 'Composer.attach is not implemented yet',
          action: 'plugin',
          part: part.type,
          sessionId: session.id(),
        })
        return
      }

      const item = noteItem(NoteContextItem.parse(part))

      write((draft) => draft.addItem(item))
    },
    quotable: undefined,
    focus(commentId) {
      if (commentId === undefined) return binding()?.binding.prompt.focus()
    },
    update(id, patch) {
      const comment = patch.comment

      if (comment === undefined) return

      write((draft) =>
        commentNotes(draft.items(), id).forEach((entry) =>
          draft.updateItem(entry.key, noteValue({...entry.note, comment})),
        ),
      )
    },
    detach: (id) => write((draft) => commentNotes(draft.items(), id).forEach((entry) => draft.removeItem(entry.key))),
    focused: undefined,
  }

  const create = (input: {id: string; directory: string; tab: string; visit: object}): MountedSession => {
    const id = input.id
    const directory = input.directory

    const view: MountedSession = Object.freeze({
      key: `${engine.id}\n${id}`,
      id,
      tab: input.tab,
      browserTab: attachment.browserTab,
      visit: input.visit,
      server: engine,
      pending: false,
      location: {directory: AbsolutePath.make(directory)},
      directory,
      local: undefined,
      run: createSessionRun(liveSessions, id),
    })

    return view
  }

  const screen: SessionScreen = Object.freeze({composer: composerRef})

  const root: ObjectRoot = {}

  onCleanup(() => root.dispose?.())

  const mounted = createMemo<MountedSession | undefined>((previous) => {
    const id = session.id()
    const directory = listed.isSuccess ? listed.data?.root : undefined
    const tab = id

    if (directory === undefined) return

    if (previous && previous.id === id && previous.directory === directory && previous.tab === tab) return previous

    const visit = previous?.id === id ? previous.visit : {}

    return untrack(() =>
      createRoot((dispose) => {
        root.dispose?.()
        root.dispose = dispose

        return create({id, directory, tab, visit})
      }, owner),
    )
  })

  createRenderEffect(
    on(mounted, (view) => {
      if (view) attachment.preload(view)
    }),
  )
  const binder = {
    sessionId: session.id,
    bind(value: ComposerBinding) {
      const entry = {sessionId: untrack(session.id), binding: value}

      setBinding(entry)

      return () => {
        if (untrack(binding) === entry) setBinding(undefined)
      }
    },
  }

  createEffect(() =>
    batch(() => {
      onCleanup(attachment.screen(screen))
      onCleanup(attachment.mount(mounted))
      onCleanup(attachment.bindComposer(binder))
    }),
  )

  return {screen, view: mounted}
}
