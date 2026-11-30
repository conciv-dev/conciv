import {OverlaySchema} from '@internal/overlay'
import {z} from 'zod'

export const SITE_COUNT = 20
export const SITES_REQUIRED = 18
export const MAIN_THREAD_P95_MS = 16
export const DOM_FLICKER_MS = 100
export const CPU_THROTTLE = 4
export const COLD_LOADS = 10
export const WARM_LOADS = 10
export const CSS_ONLY_SHARE = 0.95
export const SPA_REAPPLY_P95_MS = 16
export const CONTENTION_LOAD = 2
export const SETTLE_MS = 500
export const MAX_FRAME_INTERVAL_MS = 20

const LoadKindSchema = z.enum(['cold', 'warm'])
const OverlayKindSchema = z.enum(['css-only', 'dom'])
export const SiteKindSchema = z.enum(['static', 'spa'])

export type LoadKind = z.infer<typeof LoadKindSchema>
export type OverlayKind = z.infer<typeof OverlayKindSchema>
export type SiteKind = z.infer<typeof SiteKindSchema>

const NavigationStepSchema = z.union([
  z.strictObject({click: z.string().min(1)}),
  z.strictObject({type: z.string().min(1), text: z.string(), press: z.string().min(1).optional()}),
])

export type NavigationStep = z.infer<typeof NavigationStepSchema>

export const OverlayFileSchema = z
  .strictObject({
    siteKey: z.string().min(1),
    overlayKind: OverlayKindSchema,
    verifiedAgainstLiveSite: z.boolean(),
    overlay: OverlaySchema,
    navigation: z.array(NavigationStepSchema),
  })
  .refine(
    (file) =>
      file.overlayKind === 'css-only'
        ? file.overlay.ops.length === 0 && (file.overlay.css ?? '') !== ''
        : file.overlay.ops.length > 0,
    {message: 'a css-only overlay has css and no ops, a dom overlay has ops', path: ['overlayKind']},
  )

export const PilotFileSchema = z.strictObject({
  v: z.literal(1),
  sites: z.array(
    z.strictObject({
      siteKey: z.string().regex(/^[a-z0-9-]+\.test$/),
      kind: SiteKindSchema,
      overlayKind: OverlayKindSchema,
      verifiedAgainstLiveSite: z.boolean(),
      url: z.url(),
      overlay: OverlaySchema,
      navigation: z.array(NavigationStepSchema),
    }),
  ),
})

export type SiteSpec = {
  siteKey: string
  kind: SiteKind
  overlayKind: OverlayKind
  url: string
  overlay: z.infer<typeof OverlaySchema>
  navigation: NavigationStep[]
  verifiedAgainstLiveSite: boolean
}

export function reappliesOnNavigation(site: {kind: SiteKind; overlayKind: OverlayKind}): boolean {
  return site.kind === 'spa' && site.overlayKind === 'dom'
}

export type Percentiles = {n: number; p50: number | null; p95: number | null}

export type ScriptCost = {traceMissing: false; scriptMs: number} | {traceMissing: true; scriptMs: null}

export type MainThreadSample = ScriptCost & {
  load: LoadKind
  index: number
  withMs: number
  withoutMs: number
  addedMs: number
  storageReadMs: number | null
  appliedAtMs: number | null
  opStatuses: string[]
}

export type FrameSample = {
  load: LoadKind
  index: number
  applied: boolean
  originalFrames: number
  flickerMs: number
  medianFrameMs: number | null
  classes: string
}

export type NavigationSample = ScriptCost & {
  load: LoadKind
  index: number
  step: number
  applied: boolean
  addedMs: number
  withMs: number
  withoutMs: number
}

export type SiteStatus = {kind: 'measured'} | {kind: 'UNDECIDED'; reason: string}

export type SiteMeasurement = {
  siteKey: string
  kind: SiteKind
  overlayKind: OverlayKind
  verifiedAgainstLiveSite: boolean
  status: SiteStatus
  loadAverage: {start: number; end: number}
  probes: number
  discriminatingProbes: number
  mainThread: MainThreadSample[]
  frames: FrameSample[]
  navigation: NavigationSample[]
  navigationSteps: number
  navigationFailures: string[]
  configuredLoads: number
}
