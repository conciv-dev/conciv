import type {DevtoolsAnnounce} from './devtools-channel.js'
import type {Devtool} from './devtools-flight-machine.js'

export type Wrapper = DevtoolsAnnounce

export type Announced = readonly Wrapper[]

export function addWrapper(announced: Announced, wrapper: Wrapper): Announced {
  return [...withoutWrapper(announced, wrapper), wrapper]
}

export function withoutWrapper(announced: Announced, wrapper: Wrapper): Announced {
  return announced.filter((live) => live.element !== wrapper.element)
}

export function findWrapper(announced: Announced, devtool: Devtool): Wrapper | undefined {
  return announced.find((live) => live.devtool === devtool)
}
