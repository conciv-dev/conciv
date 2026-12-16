import {description, name, option, schema} from '@bomb.sh/router'
import {BrowserTabId, SessionId} from '@conciv/types/chat-types'

export const tabFlag = option(
  name('tab'),
  description('act on this open page (a tab id from conciv tools tabs), on whichever dev server holds it'),
  schema(BrowserTabId.optional()),
)

export const sessionFlag = option(
  name('session'),
  description('run in this conciv session (a session id from conciv tools tabs) instead of your own'),
  schema(SessionId.optional()),
)
