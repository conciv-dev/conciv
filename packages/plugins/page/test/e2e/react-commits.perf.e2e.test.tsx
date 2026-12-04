import {describe, expect} from 'vitest'
import {cleanup, screen} from '@solidjs/testing-library'
import {test} from '@conciv/backend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '../../src/test-utils.js'
import rootsReader from '../fixtures/plugins/roots-reader.js'

describe('the React app commits while the page plugin follows its roots', () => {
  test('2,000 commits that keep the same roots add at most 0.05ms each with the page plugin on', async ({
    createEngine,
    annotate,
  }) => {
    const warmUpCommits = 500
    const measuredCommits = 2_000
    const addedPerCommitBudgetMs = 0.05
    const engine = await createEngine({}, {plugins: ['@internal/plugin-page']})
    await renderTestApp({engine, plugins: [pageTestPlugin, {id: 'roots-reader', plugin: rootsReader}]})
    expect(await screen.findByText('Roots reader ready')).toBeVisible()
    const {createRoot} = await import('react-dom/client')
    const {flushSync} = await import('react-dom')
    const {createElement} = await import('react')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const commits = (count: number) => {
      const start = performance.now()
      Array.from({length: count}).forEach((_, index) =>
        flushSync(() => root.render(createElement('p', null, `commit ${index}`))),
      )
      return performance.now() - start
    }

    commits(warmUpCommits)
    expect(screen.getByText(`commit ${warmUpCommits - 1}`)).toBeVisible()
    const on = commits(measuredCommits)
    cleanup()
    expect(screen.queryByText('Roots reader ready')).not.toBeInTheDocument()
    const off = commits(measuredCommits)
    const addedPerCommit = (on - off) / measuredCommits
    await annotate(
      `${measuredCommits} commits: page plugin on ${on.toFixed(1)}ms, off ${off.toFixed(1)}ms, ${(addedPerCommit * 1000).toFixed(1)}µs added per commit`,
    )

    expect(addedPerCommit).toBeLessThanOrEqual(addedPerCommitBudgetMs)
    root.unmount()
    container.remove()
  })
})
