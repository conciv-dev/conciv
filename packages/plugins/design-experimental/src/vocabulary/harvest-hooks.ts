import type {BundlerCode, BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'
import {Effect, Ref} from 'effect'
import {harvestCss, type BundlerHarvest} from './css-harvest.js'

const STYLESHEET = /\.css(?:$|[?#])/

const UNCHANGED: BundlerCode = undefined

export const cssHarvestHooks = (into: Ref.Ref<BundlerHarvest>): BundlerHooks => ({
  transform: (code: string, id: string) =>
    STYLESHEET.test(id)
      ? Ref.update(into, (held) => new Map(held).set(id, harvestCss({source: id, css: code, from: 'bundler'}))).pipe(
          Effect.as(UNCHANGED),
        )
      : Effect.succeed(UNCHANGED),
})
