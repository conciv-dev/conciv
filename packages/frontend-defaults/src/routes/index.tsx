import {SYSTEM_MOVE} from '@internal/storage-history'
import {createFileRoute, redirect} from '@tanstack/solid-router'

export const Route = createFileRoute('/')({
  staticData: {shell: 'closed'},
  beforeLoad: ({search}) => {
    if (search.open) throw redirect({state: SYSTEM_MOVE, to: '/panel', search: true})
  },
})
