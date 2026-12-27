import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/no-geometry-in-tests.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester()

tester.run('no-geometry-in-tests', rule, {
  valid: [
    {name: 'a role query', code: 'expect(screen.getByRole("button", {name: "Send"})).toBeVisible()'},
    {name: 'an attribute the component states', code: 'await expect.element(tab).toHaveAttribute("data-edge", "top")'},
    {name: 'a computed member named like a rect read', code: 'const box = node[getBoundingClientRect]()'},
    {name: 'a height that is not a box read', code: 'expect(rows.height).toBe(18)'},
  ],
  invalid: [
    {
      name: 'a rect compared with a literal',
      code: 'expect(tab.getBoundingClientRect().height).toBe(18)',
      errors: [{messageId: 'token', data: {matcher: 'toBe'}}],
    },
    {
      name: 'a rect standing in for presence',
      code: 'expect(menu.getBoundingClientRect().width).toBeGreaterThan(0)',
      errors: [{messageId: 'presence'}],
    },
    {
      name: 'a rect compared against another rect',
      code: 'expect(menu.getBoundingClientRect().bottom).toBeLessThanOrEqual(trigger.getBoundingClientRect().top)',
      errors: [{messageId: 'relationship'}, {messageId: 'relationship'}],
    },
    {
      name: 'a bare rect read',
      code: 'const before = reply.getBoundingClientRect()',
      errors: [{messageId: 'rect'}],
    },
    {
      name: 'hit testing a coordinate',
      code: 'expect(document.elementFromPoint(42, 42)).toBe(launcher)',
      errors: [{messageId: 'hitTest', data: {read: 'elementFromPoint()'}}],
    },
    {
      name: 'an overflow read',
      code: 'expect(area.scrollHeight).toBeLessThanOrEqual(area.clientHeight)',
      errors: [
        {messageId: 'overflow', data: {read: 'scrollHeight'}},
        {messageId: 'overflow', data: {read: 'clientHeight'}},
      ],
    },
    {
      name: 'an offset box read',
      code: 'expect(row.offsetTop).toBe(0)',
      errors: [{messageId: 'box', data: {read: 'offsetTop'}}],
    },
  ],
})
