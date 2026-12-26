import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {RichTextField} from '../../src/index.js'

describe('a field whose host joins a shadow tree', () => {
  test('becomes editable, with nothing else touching the document', async () => {
    const shadowHost = document.body.appendChild(document.createElement('div'))
    const shadow = shadowHost.attachShadow({mode: 'open'})
    const container = document.createElement('div')
    render(() => <RichTextField label="Shadow note" value="" onValueChange={() => undefined} />, {container})
    shadow.append(container)
    await expect.element(page.getByRole('textbox', {name: 'Shadow note'})).toBeVisible()
  })
})
