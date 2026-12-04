import {createFileRoute, redirect} from '@tanstack/solid-router'

export const Route = createFileRoute('/')({
  beforeLoad: ({search}) => {
    if (search.open === true) throw redirect({to: '/panel', search: true, replace: true})
  },
})
