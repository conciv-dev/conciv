import {describe, expect, test} from 'vitest'
import {playgroundScripts} from '../../src/playground/playground-scripts'
import {
  playgroundSteps,
  startProgress,
  type PlaygroundProgress,
  type PlaygroundScript,
} from '../../src/playground/script'
import {readPlaygroundStats} from '../../src/playground/stats'

describe('the stats a demo shows while it plays', () => {
  type StatNumbers = {readonly label: string; readonly value: number | undefined; readonly total: number | undefined}

  const ended = (script: PlaygroundScript): PlaygroundProgress => ({
    ...startProgress(script),
    step: playgroundSteps(script).length - 1,
    turn: script.turns.length,
    ended: true,
  })

  const watched = (script: PlaygroundScript): readonly PlaygroundProgress[] => {
    const start = startProgress(script)
    const steps = playgroundSteps(script).map((step, index) => ({...start, step: index, turn: step.turn + 1}))
    return [start, ...steps, ended(script)]
  }

  const readNumbers = (
    script: PlaygroundScript,
    progress: PlaygroundProgress,
    seconds: number,
  ): readonly StatNumbers[] =>
    readPlaygroundStats({script, progress, seconds}).map(({label, value}) => ({
      label,
      value: Number.isFinite(Number(value.text)) ? Number(value.text) : undefined,
      total: value.total,
    }))

  test.each(Object.entries(playgroundScripts))(
    '%s counts up as the reader watches, and ends with every count at its total',
    (_id, script) => {
      watched(script).reduce<readonly StatNumbers[] | undefined>((before, progress, index) => {
        const now = readNumbers(script, progress, index)
        now.forEach((stat, place) => {
          const earlier = before?.[place]
          if (earlier === undefined) return
          expect(stat.total, `the total behind ${stat.label} changed mid-run`).toBe(earlier.total)
          if (stat.value === undefined || earlier.value === undefined) return
          expect(
            stat.value,
            `${stat.label} read lower at step ${progress.step} than it did a step earlier`,
          ).toBeGreaterThanOrEqual(earlier.value)
        })
        return now
      }, undefined)
      readNumbers(script, ended(script), playgroundSteps(script).length).forEach((stat) => {
        if (stat.total === undefined) return
        expect(stat.value, `${stat.label} ended short of its total`).toBe(stat.total)
      })
    },
  )
})
