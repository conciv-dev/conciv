import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/')({
  beforeLoad: ({params}) => {
    throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId/settings/general', params})
  },
})
