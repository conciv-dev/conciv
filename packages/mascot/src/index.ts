export {robotLayers} from './layers.gen.js'
export type {
  ActivityChannels,
  FollowChannels,
  MascotActivity,
  MascotConfig,
  MascotFollow,
  MascotState,
} from './core/config.js'
export type {EffectContext, EffectHandle, EffectMount} from './core/effects/effect.js'
export {
  createMascot,
  type MascotConnect,
  type MascotPartProps,
  type MascotPartRef,
  type MascotPartRelease,
  type MascotParts,
  type MascotService,
} from './core/mascot.js'
export type {CurveStyle, EmitterRect} from './core/path.js'
export {type MascotSkin, robotSkin} from './core/skin.js'
