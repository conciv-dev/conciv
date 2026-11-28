import {Link, Outlet, createLazyRoute} from '@tanstack/solid-router'
import {For, type JSX} from 'solid-js'
import {useMutation} from '@conciv/client'
import RotateCcw from 'lucide-solid/icons/rotate-ccw'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {useAnnounce, usePreferences} from '../app/context.js'
import type {PreferenceKey} from '../settings/preferences-schema.js'
import {ActionRow, Group} from '@internal/frontend-app-api/plugin/settings-layout'
import {BUTTON_DANGER_FILL, BUTTON_WARN} from '../settings/settings-ui.js'
import {SCOPE_NAMES} from '../settings/scope-names.js'
import {Route as AdvancedRoute} from '../routes/panel.$sessionId_.settings.advanced.js'

const RESETS: {label: string; hint: string; action: string; keys: PreferenceKey[]}[] = [
  {label: 'Shortcuts', hint: 'Back to the default keys.', action: 'Reset shortcuts', keys: ['commandShortcuts']},
]

export const SettingsAdvancedRoute = createLazyRoute('/panel/$sessionId_/settings/advanced')({
  component: AdvancedSettings,
})

function AdvancedSettings(): JSX.Element {
  const preferences = usePreferences()
  const announce = useAnnounce()
  const search = SettingsAdvancedRoute.useSearch()
  const reset = useMutation(() => ({
    mutationFn: (keys: PreferenceKey[]) => preferences.reset(search().scope, keys),
    onSuccess: () => announce('Settings reset'),
    onError: () => announce('Could not reset the settings', true),
  }))
  return (
    <div class="flex flex-col gap-3.5">
      <Group title="Reset" description="Put one part back to its defaults">
        <For each={RESETS}>
          {(entry) => (
            <ActionRow label={entry.label} hint={entry.hint}>
              <button
                type="button"
                class={BUTTON_WARN}
                disabled={reset.isPending}
                onClick={() => reset.mutate(entry.keys)}
              >
                <RotateCcw class="size-3.25" aria-hidden="true" />
                {entry.action}
              </button>
            </ActionRow>
          )}
        </For>
      </Group>
      <Group
        danger
        title={
          <>
            <TriangleAlert class="size-3.75" aria-hidden="true" />
            Danger zone
          </>
        }
        description="Cannot be undone"
      >
        <ActionRow
          label="Reset all settings"
          hint={`Every setting ${SCOPE_NAMES[search().scope]}. Chats and history are kept.`}
        >
          <Link from={AdvancedRoute.fullPath} to="./reset" class={BUTTON_DANGER_FILL}>
            Reset all
          </Link>
        </ActionRow>
      </Group>
      <Outlet />
    </div>
  )
}
