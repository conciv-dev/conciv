import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {render, screen} from '@solidjs/testing-library'
import {For} from 'solid-js'
import type {SessionStatus} from '@conciv/ui-kit-chat'
import {viewTabPanelAttributes} from '@internal/frontend-app-api/lib/view-tab-ids'
import {StatusBar, StatusBarTab, type StatusBarView} from '../../src/pane/status-bar.js'

describe('a session view tab revealed in a page that scrolls', () => {
  test('the widget opens on its last view without moving the page it is embedded in', async () => {
    const views: readonly StatusBarView[] = [
      'Chat',
      'Activity',
      'Terminal',
      'Preview',
      'Tests',
      'Diff',
      'Logs',
      'Notes',
    ].map((label) => ({id: label.toLowerCase(), label}))
    const openedOn = 'Notes'
    const running: SessionStatus = {kind: 'running', label: 'RUNNING'}
    render(() => (
      <div role="region" aria-label="Host page" style={{height: '14rem', width: '14rem', overflow: 'auto'}}>
        <div style={{height: '40rem'}} />
        <StatusBar
          status={running}
          elapsedLabel="02:14"
          diff={{files: 0, adds: 0, dels: 0}}
          activeView={openedOn.toLowerCase()}
          onSelectView={() => {}}
        >
          <For each={views}>{(view, index) => <StatusBarTab view={view} index={index()} />}</For>
        </StatusBar>
        <div {...viewTabPanelAttributes(openedOn.toLowerCase())} />
      </div>
    ))

    await expect.element(page.getByRole('tab', {name: openedOn})).toHaveAttribute('aria-selected', 'true')
    const host = screen.getByRole('region', {name: 'Host page'})
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- where the reader's page sits is the subject here: the reveal of a tab inside the widget must leave the embedding page exactly where the reader left it, and only its own scroll position says so
    expect(host.scrollTop).toBe(0)
  })
})
