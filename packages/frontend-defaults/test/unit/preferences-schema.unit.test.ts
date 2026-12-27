// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {latest} from '@conciv/client'
import {decodePreferences} from '@conciv/types/preferences'
import {DEFAULT_SKIN_NAME, SKIN_NAMES} from '@conciv/ui-kit-system'

describe('the settings screen reads a stored skin and stored shortcuts', () => {
  const CHOSEN = {
    colorScheme: 'dark',
    skin: 'terminal',
    chatWidth: 'wide',
    launcher: 'hidden',
    openOnLoad: true,
    closeOnOutsideClick: true,
    inspectable: true,
    commandShortcuts: {togglePanel: ['Mod+K']},
  }

  it.each(SKIN_NAMES.filter((skin) => skin !== DEFAULT_SKIN_NAME))(
    'a stored skin %s that conciv ships is kept',
    (skin) => {
      expect(decodePreferences({...CHOSEN, skin})).toEqual({...CHOSEN, skin})
    },
  )

  it.each(['neon', 'toString', 'constructor'])(
    'a stored skin %s that conciv does not ship falls back to the default skin and keeps the other choices',
    (skin) => {
      const layers = (project: Record<string, unknown>, global: Record<string, unknown>) => [
        decodePreferences(global),
        decodePreferences(project),
      ]
      expect([
        latest(layers({...CHOSEN, skin}, {}), 'skin'),
        latest(layers({...CHOSEN, skin}, {}), 'inspectable'),
        latest(layers({}, {inspectable: true}), 'inspectable'),
        latest(layers({inspectable: false}, {inspectable: true}), 'inspectable'),
        latest(layers({inspectable: 'yes'}, {}), 'inspectable'),
      ]).toEqual([DEFAULT_SKIN_NAME, true, true, false, false])
    },
  )
})
