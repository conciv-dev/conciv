import {describe, expect, test} from 'vitest'
import {defaultEngineConnectionTimings, reconnectDelay} from '../../src/promise/connection/timings.js'

describe('how long the panel waits before trying the engine again', () => {
  const waits: {tries: number; waitsMs: number}[] = [
    {tries: 0, waitsMs: 0},
    {tries: 1, waitsMs: 250},
    {tries: 2, waitsMs: 325},
    {tries: 3, waitsMs: 422.5},
    {tries: 4, waitsMs: 549.25},
    {tries: 5, waitsMs: 714.025},
    {tries: 6, waitsMs: 928.2325},
    {tries: 7, waitsMs: 1206.70225},
    {tries: 8, waitsMs: 1568.712925},
    {tries: 9, waitsMs: 2000},
    {tries: 10, waitsMs: 2000},
  ]

  test.for(waits)('after $tries tries it waits $waitsMs ms', ({tries, waitsMs}) => {
    expect(reconnectDelay(tries, defaultEngineConnectionTimings)).toBeCloseTo(waitsMs, 3)
  })
})
