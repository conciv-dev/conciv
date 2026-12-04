import {createFileRoute, redirect} from '@tanstack/solid-router'
import {isPluginView} from '@internal/frontend-app-api/plugin/panel-keys'

export const Route = createFileRoute('/panel/_authed/$sessionId/$view')({
  beforeLoad: ({context, params}) => {
    if (
      isPluginView(params.view) &&
      context.pluginPanels.status({sessionId: params.sessionId, key: params.view}) !== 'unlisted'
    )
      return
    throw redirect({to: '/panel/$sessionId', params: {sessionId: params.sessionId}, replace: true})
  },
})
