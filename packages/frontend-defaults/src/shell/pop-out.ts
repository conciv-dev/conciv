import {linkOptions, useRouter} from '@tanstack/solid-router'
import {openPipTarget} from './pip.js'

export function usePopOut(sessionId: () => string) {
  const router = useRouter()
  const link = () => linkOptions({to: '/pip/$sessionId', params: {sessionId: sessionId()}})
  const lost = () =>
    linkOptions({
      to: '/panel/$sessionId',
      params: {sessionId: sessionId()},
      search: {popOut: 'lost', open: true},
      replace: true,
    })
  const click = (event: MouseEvent) => {
    if (openPipTarget()) return
    event.preventDefault()
    void router.navigate(lost())
  }
  const run = () => void router.navigate(openPipTarget() ? link() : lost())
  return {link, click, run}
}
