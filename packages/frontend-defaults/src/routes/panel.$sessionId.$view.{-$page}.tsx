import {createFileRoute, redirect} from '@tanstack/solid-router'
import {writeViewAddress} from '../shell/view-address.js'

export const Route = createFileRoute('/panel/$sessionId/$view/{-$page}')({
  beforeLoad: ({context, params}) => {
    const pages = context.pluginPanels.pages(params.view)

    if (pages === undefined) return
    if (params.page === undefined ? pages.length === 0 : pages.includes(params.page)) return
    throw redirect({
      to: '/panel/$sessionId/$view/{-$page}',
      params: {sessionId: params.sessionId, view: params.view, page: pages[0]},
      search: true,
      replace: true,
    })
  },
  onEnter: (match) => writeViewAddress(match.params.sessionId, match.params.view, match.params.page, match.search),
  onStay: (match) => writeViewAddress(match.params.sessionId, match.params.view, match.params.page, match.search),
})
