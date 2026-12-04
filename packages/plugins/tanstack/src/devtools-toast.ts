import type {Context, IconName} from '@conciv/frontend-plugin-api'
import type {Devtool} from './devtools-flight-machine.js'
import type {Tab} from './devtools-flight-animation.js'

const NAMES: Record<Devtool, string> = {router: 'Router devtools', query: 'Query devtools', unified: 'Devtools'}

const TAB_TITLES: Record<Tab, string> = {router: 'Router', query: 'Query'}

function toastDescription(id: Devtool, listed: readonly Tab[]): string {
  const tabs = listed.map((tab) => TAB_TITLES[tab])
  return `TanStack's floating ${NAMES[id]} button is hidden on the page. Open it from conciv's ${tabs.join(' and ')} ${tabs.length > 1 ? 'tabs' : 'tab'}.`
}

export function showMovedToast(
  ctx: Context,
  logo: IconName,
  id: Devtool,
  listed: readonly Tab[],
  showButton: () => void,
): void {
  ctx.toast.show({
    title: `TanStack ${NAMES[id]} moved into conciv`,
    description: toastDescription(id, listed),
    icon: logo,
    actions: [{label: "Show TanStack's button", run: showButton}],
  })
}
