import {description, name, option, schema} from '@bomb.sh/router'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'

export const tabFlag = option(
  name('tab'),
  description(
    'act on this open browser tab (a browser tab id from conciv tools tabs), on whichever dev server holds it',
  ),
  schema(BrowserTabId.optional()),
)
