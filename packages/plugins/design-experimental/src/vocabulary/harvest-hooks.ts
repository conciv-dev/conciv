import type {BundlerCode, BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'
import {Effect, Ref} from 'effect'
import {harvestCss, type BundlerHarvest} from './css-harvest.js'

const STYLESHEET = /\.css(?:$|[?#])/

const ONLY_NAMES_THE_SHEET = /[?&](?:url|raw|worker|sharedworker)\b/

const UNCHANGED: BundlerCode = undefined

const isStylesheet = (id: string): boolean => STYLESHEET.test(id) && !ONLY_NAMES_THE_SHEET.test(id)

export const cssHarvestHooks = (into: Ref.Ref<BundlerHarvest>): BundlerHooks => ({
  transform: (code: string, id: string) =>
    isStylesheet(id)
      ? Ref.update(into, (held) => new Map(held).set(id, harvestCss({source: id, css: code, from: 'bundler'}))).pipe(
          Effect.as(UNCHANGED),
        )
      : Effect.succeed(UNCHANGED),
})
