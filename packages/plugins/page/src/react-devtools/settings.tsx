import {Show, type JSX} from 'solid-js'
import {usePlugin} from '@conciv/frontend-plugin-api'

export const DEVTOOLS_ROW = 'react-devtools-panel'

export const DEVTOOLS_LABEL = 'React DevTools panel'

export type SettingsRowProps = {
  readonly enabled: () => boolean
  readonly installed: () => boolean
  readonly choose: (enabled: boolean) => void
}

export function ReactDevtoolsRow(props: SettingsRowProps): JSX.Element {
  const ui = usePlugin().ui
  const stale = () => !props.enabled() && props.installed()

  return (
    <ui.SettingsRow
      id={DEVTOOLS_ROW}
      title={DEVTOOLS_LABEL}
      description="On, conciv shows a React tab beside Chat and Terminal, and opening it installs the React DevTools hook on this page. Off, none of it runs: no hook touched, no backend loaded and no tab."
    >
      <div class="flex gap-2 items-center">
        <Show when={stale()}>
          <span class="text-sm color-muted">The hook it installed stays until this page reloads</span>
          <ui.Button variant="neutral" onClick={() => window.location.reload()}>
            Reload now
          </ui.Button>
        </Show>
        <ui.Switch
          label={DEVTOOLS_LABEL}
          hideLabel
          checked={props.enabled()}
          onChange={(checked: boolean) => props.choose(checked)}
        />
      </div>
    </ui.SettingsRow>
  )
}
