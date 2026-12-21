import {describe, expect, it} from 'vitest'
import {createPanelProxy} from '../../src/widget.js'

describe('the panel proxy', () => {
  it('runs one command at a time, whether the widget was mounted when the host sent them or not', async () => {
    const settle = async (): Promise<void> => {
      for (let turn = 0; turn < 8; turn += 1) await Promise.resolve()
    }
    const recorder = () => {
      const steps: string[] = []
      const opened = Promise.withResolvers<void>()
      const step = (name: string, held?: Promise<void>) => async () => {
        steps.push(`${name}-start`)
        if (held) await held
        steps.push(`${name}-finish`)
      }
      return {
        steps,
        releaseOpen: () => opened.resolve(),
        target: {open: step('open', opened.promise), close: step('close'), toggle: step('toggle')},
      }
    }

    const live = recorder()
    const widget = createPanelProxy()
    widget.setTarget(live.target)
    const opening = widget.run('open')
    const closing = widget.run('close')
    await settle()
    expect(live.steps).toEqual(['open-start'])
    live.releaseOpen()
    await Promise.all([opening, closing])
    expect(live.steps).toEqual(['open-start', 'open-finish', 'close-start', 'close-finish'])

    const kept = recorder()
    const early = createPanelProxy()
    await early.run('open')
    await early.run('close')
    expect(kept.steps).toEqual([])
    early.setTarget(kept.target)
    await settle()
    expect(kept.steps).toEqual(['open-start'])
    kept.releaseOpen()
    await settle()
    expect(kept.steps).toEqual(['open-start', 'open-finish', 'close-start', 'close-finish'])
  })
})
