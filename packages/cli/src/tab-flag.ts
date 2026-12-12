import {description, name, option, schema} from '@bomb.sh/router'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'

export const tabFlag = option(
  name('tab'),
  description(
    'act on this open tab (an id from conciv tools tabs), on whichever dev server holds it; a page command run without it acts in the one tab open for this project',
  ),
  schema(BrowserTabId.optional()),
)
