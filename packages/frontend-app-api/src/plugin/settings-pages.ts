import {createMemo} from 'solid-js'
import {usePluginHost} from './host'
import {SettingsPage} from '@conciv/frontend-plugin-api'

export function createSettingsPages() {
  const host = usePluginHost()
  const items = createMemo(() => host.items(SettingsPage))

  const pages = createMemo(() => items().filter((item) => !item.value.page))
  const tabs = createMemo<ReadonlySet<string>>(() => new Set(pages().map((item) => item.value.id)))

  return {
    items,
    pages,
    tabs,
    sections: (page: 'general', section?: 'general') =>
      items().filter((item) => item.value.page === page && item.value.section === section),
  }
}
