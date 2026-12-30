import {canvasErrors} from './errors/canvas-errors.js'
import {type ChatCover, type CommentsModel, createCommentsModel} from './comments-model.js'
import {type Accessor, createContext, type JSX, onCleanup, untrack, useContext} from 'solid-js'

const CommentsContext = createContext<CommentsModel>()

export function CommentsProvider(props: {
  room: Accessor<string>
  bindComments: (comments: ChatCover | undefined) => void
  children: JSX.Element
}): JSX.Element {
  const model = untrack(() => createCommentsModel(props.room))
  untrack(() =>
    props.bindComments({
      room: props.room(),
      threadOpen: model.threadOpen,
      inboxOpen: model.inboxOpen,
      prompting: model.prompting,
      addComment: model.addComment,
    }),
  )
  onCleanup(() => props.bindComments(undefined))
  return <CommentsContext.Provider value={model}>{props.children}</CommentsContext.Provider>
}

export function useComments(): CommentsModel {
  const model = useContext(CommentsContext)
  if (!model) throw canvasErrors.COMMENTS_MISSING()
  return model
}
