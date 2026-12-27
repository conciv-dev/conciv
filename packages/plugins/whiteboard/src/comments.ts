import {onCleanup} from 'solid-js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import {createCommentsModel} from './comments-model.js'
import {useCommentCompose} from './comment-compose.js'
import {useWhiteboardRoom} from './room.js'

export const {use: useComments, provider: CommentsProvider} = createSimpleContext({
  name: 'Comments',
  init: () => {
    const {room} = useWhiteboardRoom()
    const model = createCommentsModel()
    const compose = useCommentCompose()
    compose.bind({
      room,
      threadOpen: model.threadOpen,
      inboxOpen: model.inboxOpen,
      prompting: model.prompting,
      addComment: model.addComment,
    })
    onCleanup(() => compose.bind(undefined))
    return model
  },
})
