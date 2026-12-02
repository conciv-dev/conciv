import {createFileRoute, redirect} from '@tanstack/solid-router'
import {findPage, firstPage} from '@internal/frontend-app-api/plugin/view-page'
import {writeViewAddress} from '../shell/view-address.js'

export const Route = createFileRoute('/panel/$sessionId/$view/{-$page}/{-$param}')({
  beforeLoad: ({context, params}) => {
    const pages = context.pluginPanels.pages(params.view)

    if (pages === undefined) return
    const first = firstPage(pages)

    if (findPage(pages, params) !== undefined) return
    if (params.page === undefined && params.param === undefined && first === undefined) return
    throw redirect({
      to: '/panel/$sessionId/$view/{-$page}/{-$param}',
      params: {sessionId: params.sessionId, view: params.view, page: first, param: undefined},
      search: true,
      replace: true,
    })
  },
  onEnter: (match) => writeViewAddress(match.params.sessionId, match.params.view, match.params, match.search),
  onStay: (match) => writeViewAddress(match.params.sessionId, match.params.view, match.params, match.search),
})
