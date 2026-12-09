import Color from 'colorjs.io'
import {TEXT_STEP_ANCHORS, schemePairValue, textStepName, type Skin} from '../skin-contract.ts'

const TEXT_STEP_MAX_LIGHTNESS = 0.48

export function textStep(hex: string): string {
  const color = new Color(hex).to('oklch')
  color.set('l', (lightness: number) => Math.min(lightness, TEXT_STEP_MAX_LIGHTNESS))
  return color.toGamut({space: 'srgb'}).to('srgb').toString({format: 'hex', collapse: false}).toLowerCase()
}

export function textStepEntries(skin: Skin): [string, string][] {
  return TEXT_STEP_ANCHORS.map((anchor): [string, string] => {
    const pair = skin.pairs[anchor]
    return [textStepName(anchor), schemePairValue({light: textStep(pair.light), dark: pair.dark})]
  })
}
