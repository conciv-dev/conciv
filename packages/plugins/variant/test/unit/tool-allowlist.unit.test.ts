import {expect, test} from 'vitest'
import {isAllowedInVariantMode, VARIANT_TOOL_ALLOWLIST} from '../../src/tool-allowlist.js'

test.for<[string, string, boolean]>([
  ['a code-mode entry tool', 'execute_typescript', true],
  ['the discovery tool', 'discover_tools', true],
  ['the skill tool', 'skill', true],
  ['the overlay preview tool', 'overlay_preview', true],
  ['the variant page query tool', 'page_query', true],
  ['the napl spec_context tool', 'spec_context', true],
  ['the napl spec_record tool', 'spec_record', true],
  ['a page tool', 'page_click', false],
  ['a tool in a nested page namespace', 'page_tabs_list', false],
  ['a recording tool', 'recording_start', false],
  ['a whiteboard tool', 'whiteboard_element_add', false],
  ['a name that only starts like an allowed one', 'skill_extra', false],
  ['a name that only ends like an allowed one', 'my_page_query', false],
  ['the empty id', '', false],
])('%s is allowed in Variant mode: %s', ([, id, expected]) => {
  expect(isAllowedInVariantMode(id)).toBe(expected)
})

test('the allowlist is the eight tools the contract names', () => {
  expect([...VARIANT_TOOL_ALLOWLIST].toSorted()).toEqual([
    'discover_tools',
    'execute_typescript',
    'overlay_preview',
    'page_query',
    'skill',
    'spec_context',
    'spec_record',
    'wait_jobs',
  ])
})
