import {describe, expect, it} from 'vitest'
import {aiErrors, NO_PAGE_OPEN_GUIDANCE} from '../../src/ai.js'

describe('the refusal an agent reads when its call has no page', () => {
  it('names the dev server, the address to open, and that a pageless tool already runs', () => {
    const named = aiErrors.NO_PAGE_OPEN({root: '/work/app', address: 'http://localhost:3000/'})
    expect(named.message).toContain('/work/app')
    expect(named.message).toContain('http://localhost:3000/')
    expect(named.message).toContain('A tool that needs no page runs in this call already')
    expect(named.fix).toBe(NO_PAGE_OPEN_GUIDANCE)

    const bare = aiErrors.NO_PAGE_OPEN({root: '/work/app', address: null})
    expect(bare.message).toContain('/work/app')
    expect(bare.message).not.toContain('null')
    expect(bare.message).toContain('no bundler is attached to it')

    expect(aiErrors.TAB_NOT_NAMED({tabs: 'tab_a, tab_b'}).message).toContain('tab_a, tab_b')
  })
})
