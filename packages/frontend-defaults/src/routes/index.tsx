import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {shellScreen} from '../lib/shell-screen.js'

export const Route = createFileRoute('/')({
  beforeLoad: ({search}) => {
    if (search.open === true) throw redirect({state: SYSTEM_MOVE, to: '/panel', search: true})
    return shellScreen('closed')
  },
})
