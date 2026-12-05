import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {SETTINGS_TAB_ROUTES, readLastTab} from '../settings/last-tab.js'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/')({
  beforeLoad: ({params}) => {
    throw redirect({state: SYSTEM_MOVE, to: SETTINGS_TAB_ROUTES[readLastTab()], params, replace: true})
  },
})
