import {describe, expect, it} from 'vitest'
import {aiErrors, NO_PAGE_OPEN_GUIDANCE} from '../../src/ai.js'

describe('the refusal an agent reads when its call has no page', () => {
  it('states the facts in its message, and its fix names both ways to get a page: the link an agent mints itself and the user opening the app', () => {
    const named = aiErrors.NO_PAGE_OPEN({root: '/work/app', address: 'http://localhost:3000/'})
    expect(named.message).toContain('/work/app')
    expect(named.message).toContain('http://localhost:3000/')
    expect(named.message).not.toContain(NO_PAGE_OPEN_GUIDANCE)
    expect(named.fix).toBe(NO_PAGE_OPEN_GUIDANCE)
    expect(named.fix).toContain('conciv auth link')
    expect(named.fix).toContain('expires')
    expect(aiErrors.TAB_NOT_AUTHORIZED({href: 'http://localhost:3000/'}).fix).toContain('conciv auth link')

    const bare = aiErrors.NO_PAGE_OPEN({root: '/work/app', address: null})
    expect(bare.message).toContain('/work/app')
    expect(bare.message).not.toContain('null')
    expect(bare.message).toContain('It cannot name an address to open the app at.')
    expect(bare.fix).toBe(NO_PAGE_OPEN_GUIDANCE)

    const unnamed = aiErrors.TAB_NOT_NAMED({tabs: 'tab_a, tab_b'})
    expect(unnamed.message).toContain('tab_a, tab_b')
    expect(unnamed.fix).not.toContain('tab_a')
  })
})
