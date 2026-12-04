import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {createSignal, splitProps} from 'solid-js'
import {OpaqueUi} from '../../src/frontend-app-api.js'
import {ui} from '../../src/plugin/ui.js'

describe('a plugin draws tabs with the plugin ui', () => {
  const internal = OpaqueUi.toInternal(ui)

  function LogTabs(props: {label: string; lazyMount?: boolean; unmountOnExit?: boolean}) {
    const [own, kit] = splitProps(props, ['label'])
    const [value, setValue] = createSignal<'logs' | 'runs'>('logs')
    return (
      <internal.Tabs
        {...kit}
        label={own.label}
        value={value()}
        onValueChange={setValue}
        tabs={[
          {value: 'logs', label: `${own.label} logs`, content: () => <p>{own.label} log lines</p>},
          {value: 'runs', label: `${own.label} runs`, content: () => <p>{own.label} run list</p>},
        ]}
      />
    )
  }

  test('an inactive tab is left out by default, and a plugin that passes the kit props keeps it in the document, hidden', async () => {
    render(() => (
      <>
        <LogTabs label="Default" />
        <LogTabs label="Kept" lazyMount={false} unmountOnExit={false} />
      </>
    ))
    await expect.element(page.getByText('Default log lines')).toBeVisible()
    await expect.element(page.getByText('Default run list')).not.toBeInTheDocument()
    await expect.element(page.getByText('Kept log lines')).toBeVisible()
    await expect.element(page.getByText('Kept run list')).toBeInTheDocument()
    await expect.element(page.getByText('Kept run list')).not.toBeVisible()
    await userEvent.click(page.getByRole('tab', {name: 'Default runs'}))
    await expect.element(page.getByText('Default run list')).toBeVisible()
    await expect.element(page.getByText('Default log lines')).not.toBeInTheDocument()
    await userEvent.click(page.getByRole('tab', {name: 'Kept runs'}))
    await expect.element(page.getByText('Kept run list')).toBeVisible()
    await expect.element(page.getByText('Kept log lines')).not.toBeVisible()
  })
})
