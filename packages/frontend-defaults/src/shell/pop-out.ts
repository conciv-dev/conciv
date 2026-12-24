import {linkOptions} from '@tanstack/solid-router'
import {opensElsewhere} from '../lib/modified-click.js'
import {openPipTarget} from './pip.js'
import {useWidgetAddress} from '../lib/navigate.js'

function followedInPlace(event: MouseEvent): boolean {
  return !opensElsewhere(event) && !event.defaultPrevented
}

export function usePopOut(sessionId: () => string) {
  const {navigate} = useWidgetAddress('pop-out')
  const link = () => linkOptions({to: '/pip/$sessionId', params: {sessionId: sessionId()}, search: {open: false}})
  const lost = () =>
    linkOptions({
      to: '/panel/$sessionId',
      params: {sessionId: sessionId()},
      search: {popOut: 'lost', open: true},
      replace: true,
    })
  const click = (event: MouseEvent) => {
    if (!followedInPlace(event) || openPipTarget()) return
    event.preventDefault()
    navigate(lost())
  }
  return {link, click}
}
