import {describe, expect, test} from 'vitest'
import {render, screen} from '@solidjs/testing-library'
import {Markdown} from '../../src/ui-kit-chat.js'

describe('a mermaid diagram in a reply', () => {
  test('draws on a page that declares no diagram font', async () => {
    render(() => <Markdown content={'```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```'} />)

    expect(await screen.findByRole('graphics-document')).toBeVisible()
  })
})
