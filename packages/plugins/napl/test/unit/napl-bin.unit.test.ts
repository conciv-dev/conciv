import {describe, expect, test} from 'vitest'
import {requireNaplBin} from '../utils/napl-bin.js'

describe('the napl binary the suite runs against', () => {
  test.for([
    ['is not set', {}],
    ['is empty', {NAPL_BIN: ''}],
    ['names a file that does not exist', {NAPL_BIN: '/nonexistent/napl'}],
  ] as const)('fails the suite with NAPL_BIN missing when it %s', ([, env]) => {
    expect(() => requireNaplBin(env)).toThrow('NAPL_BIN missing')
  })

  test('is returned when it names a file', () => {
    expect(requireNaplBin({NAPL_BIN: process.execPath})).toBe(process.execPath)
  })
})
