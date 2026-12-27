import {MascotAntenna} from './solid/mascot-antenna.js'
import {MascotBinary} from './solid/mascot-binary.js'
import {MascotEffect} from './solid/mascot-effect.js'
import {MascotEyes} from './solid/mascot-eyes.js'
import {MascotHead} from './solid/mascot-head.js'
import {MascotRoot} from './solid/mascot-root.js'

export type {MascotContextValue, MascotPartName} from './solid/mascot-context.js'
export {useMascotContext} from './solid/mascot-context.js'
export type {MascotEffectProps} from './solid/mascot-effect.js'
export type {MascotBinaryProps, MascotFollowPartProps, MascotLayerProps, MascotProps} from './solid/mascot-props.js'
export type {
  ActivityChannels,
  CurveStyle,
  EmitterRect,
  FollowChannels,
  MascotActivity,
  MascotConfig,
  MascotFollow,
  MascotSkin,
  MascotState,
} from './index.js'
export {robotLayers, robotSkin} from './index.js'

export const Mascot = Object.assign(MascotRoot, {
  Head: MascotHead,
  Eyes: MascotEyes,
  Antenna: MascotAntenna,
  Binary: MascotBinary,
  Effect: MascotEffect,
})
