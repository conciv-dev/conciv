import {expect, test} from 'vitest'
import type {Tool} from '@conciv/backend-plugin-api'
import {isPageTool} from '../../src/page-tools.js'

test.for<[string, Tool.Info['options'], boolean]>([
  ['a root page tool', {namespace: 'page', permission: 'page', codemode: true}, true],
  ['a nested page tool', {namespace: 'page.tabs', permission: 'page', codemode: true}, true],
  ['a tool gated by the page permission alone', {permission: 'page', codemode: false}, true],
  ['a tool in the page namespace alone', {namespace: 'page', codemode: true}, true],
  ['a namespace that only starts like page', {namespace: 'pages', codemode: true}, false],
  ['a namespace nested under another root', {namespace: 'ios.page', codemode: true}, false],
  ['the variant page_query tool', {codemode: false}, false],
  ['a tool with no options', undefined, false],
])('%s is page tool: %s', ([, options, expected]) => {
  expect(isPageTool({options})).toBe(expected)
})
