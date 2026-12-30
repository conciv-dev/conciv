import {SYSTEM_MOVE} from '@internal/storage-history'
import {createFileRoute, redirect} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/')({
  beforeLoad: ({params}) => {
    throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId/settings/general', params})
  },
})
