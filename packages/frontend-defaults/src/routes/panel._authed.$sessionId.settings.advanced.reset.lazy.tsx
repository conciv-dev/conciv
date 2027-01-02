import type {JSX} from 'solid-js'
import {Link} from '../lib/link.js'
import {useMutation} from '@conciv/client/solid'
import {useWidgetAddress} from '../lib/navigate.js'
import {useAnnounce} from '../shell/notice-context.js'
import {SCOPE_NAMES} from '../settings/scope-names.js'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {usePreferences} from '../app/preferences-provider.js'
import {ButtonLabel, ConfirmDialog} from '@conciv/ui-kit-system'
import {Route as ResetRoute} from './panel._authed.$sessionId.settings.advanced.reset'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/advanced/reset')({
  component: ResetAllDialog,
})

function ResetAllDialog(): JSX.Element {
  const preferences = usePreferences()
  const announce = useAnnounce()
  const {navigate} = useWidgetAddress('settings-reset')

  const search = Route.useSearch()
  const reset = useMutation(() => ({
    mutationFn: () => preferences.clear(search().scope),
    onSuccess: () => announce('Settings reset'),
    onError: () => announce('Could not reset the settings', true),
  }))
  const leave = (open: boolean) => {
    if (open) return
    navigate({from: ResetRoute.fullPath, to: '..'})
  }
  return (
    <ConfirmDialog
      open
      onOpenChange={leave}
      title="Reset all settings?"
      description={`Every conciv setting ${SCOPE_NAMES[search().scope]} goes back to its default. Chats and history are kept.`}
      confirmLabel="Reset everything"
      onConfirm={() => reset.mutate()}
      cancel={(cancelProps) => (
        <Link from={ResetRoute.fullPath} to=".." class={cancelProps().class} ref={cancelProps().ref}>
          <ButtonLabel>{cancelProps().children}</ButtonLabel>
        </Link>
      )}
    />
  )
}
