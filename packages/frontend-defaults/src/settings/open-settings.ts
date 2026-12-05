import {useRouter, useSearch} from '@tanstack/solid-router'
import {Route as SettingsRoute} from '../routes/panel._authed.$sessionId.settings.js'

export function useOpenSettings(): (input: {sessionId: string; from: string}) => void {
  const router = useRouter()
  const search = useSearch({strict: false})
  return ({sessionId, from}) => {
    const stored = search().settingsAt
    const matches = stored === undefined ? [] : router.matchRoutes(stored)
    const left = matches.some((match) => match.routeId === SettingsRoute.id) ? matches.at(-1) : undefined
    if (left === undefined)
      return void router.navigate({to: '/panel/$sessionId/settings', params: {sessionId}, search: {from}})
    void router.navigate({to: router.routesById[left.routeId].to, params: {...left.params, sessionId}, search: {from}})
  }
}
