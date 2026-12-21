import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'

export const Route = createFileRoute('/')({
  staticData: {shell: 'closed'},
  beforeLoad: ({search}) => {
    if (search.open === true) throw redirect({state: SYSTEM_MOVE, to: '/panel', search: true})
  },
})
