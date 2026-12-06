import {describe, expect, it} from 'vitest'
import {SKIN_NAMES, skinDefinition} from '../../src/skins.js'

describe('faint ink on a panel', () => {
  const bodyTextMinimum = 4.5

  const channelLuminance = (channel: number): number => {
    const unit = channel / 255
    return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
  }

  const relativeLuminance = (hex: string): number => {
    const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) =>
      channelLuminance(Number.parseInt(hex.slice(start, start + 2), 16)),
    )
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }

  const contrastRatio = (foreground: string, background: string): number => {
    const [lighter = 0, darker = 0] = [relativeLuminance(foreground), relativeLuminance(background)].toSorted(
      (left, right) => right - left,
    )
    return (lighter + 0.05) / (darker + 0.05)
  }

  const cases = SKIN_NAMES.flatMap((skin) =>
    (['light', 'dark'] as const).flatMap((scheme) =>
      (['chat-panel', 'chat-ground'] as const).map((surface) => ({skin, scheme, surface})),
    ),
  )

  it.for(cases)('$skin $scheme chat-text-3 on $surface reads as body text', ({skin, scheme, surface}) => {
    const pairs = skinDefinition(skin).pairs
    expect(contrastRatio(pairs['chat-text-3'][scheme], pairs[surface][scheme])).toBeGreaterThanOrEqual(bodyTextMinimum)
  })
})
