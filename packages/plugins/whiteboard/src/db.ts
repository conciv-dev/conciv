import {onCleanup} from 'solid-js'
import {createWhiteboardDb} from './whiteboard-db.js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'

export const {use: useWhiteboardDb, provider: WhiteboardDbProvider} = createSimpleContext({
  name: 'WhiteboardDb',
  init: () => {
    const db = createWhiteboardDb()
    onCleanup(() => db.dispose())
    return db
  },
})
