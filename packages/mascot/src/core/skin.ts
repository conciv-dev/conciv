import {robotLayers} from '../layers.gen.js'

type SkinLayers = {head: string; eyes: string; antenna: string}

type SkinFraction = {x: number; y: number}

export type MascotSkin = {
  layers: SkinLayers
  transformOrigins: SkinLayers
  originFractions: SkinFraction
  tipFractions: SkinFraction
  headFractions: {top: number; bottom: number}
  awakeEyeRestScaleY: number
  awakeHeadYPercent: number
  awakeAntennaRotationDeg: number
  referenceAntennaPx: number
}

const ROBOT_ORIGIN_FRACTIONS: SkinFraction = {x: 0.5, y: 0.328}

export const robotSkin: MascotSkin = {
  layers: robotLayers,
  transformOrigins: {
    head: '50% 80%',
    eyes: '49.6% 58.6%',
    antenna: `${ROBOT_ORIGIN_FRACTIONS.x * 100}% ${ROBOT_ORIGIN_FRACTIONS.y * 100}%`,
  },
  originFractions: ROBOT_ORIGIN_FRACTIONS,
  tipFractions: {x: 0.5, y: 0.15625},
  headFractions: {top: 42 / 128, bottom: 115 / 128},
  awakeEyeRestScaleY: 1.06,
  awakeHeadYPercent: -2,
  awakeAntennaRotationDeg: -4,
  referenceAntennaPx: 44,
}
