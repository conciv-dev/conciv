import {createFileRoute, redirect} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings/')({
  beforeLoad: ({params}) => {
    throw redirect({to: '/panel/$sessionId/settings/general', params, replace: true})
  },
})
