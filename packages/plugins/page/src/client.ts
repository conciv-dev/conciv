import type {GroupEntry} from '@conciv/ui-kit-chat'
import {PAGE_SESSION_GROUP_KEY} from './page-session.js'
import {PageSessionCard} from './cards.js'

export {showToast} from './toast.js'
export {createPageSessionGrouper} from './page-session.js'

export const pageSessionEntry: GroupEntry = {key: PAGE_SESSION_GROUP_KEY, render: PageSessionCard}
