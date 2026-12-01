import type {Overlay} from '@internal/overlay'
import type {OpHealth} from '@internal/overlay-runtime'

export type {OpHealth, Overlay}

export type Variant = {variantId: string; name: string; enabled: boolean; match: string[]; overlay: Overlay}

export type ApplyTiming = {storageReadMs: number; appliedAtMs: number}

export type AppliedReport = {variantId: string; health: OpHealth[]; timing: ApplyTiming}

export type ExtensionMessage =
  | {type: 'variant.put'; variant: Variant}
  | {type: 'variant.remove'; variantId: string}
  | {type: 'overlay.applied'; report: AppliedReport}
  | {type: 'health.get'}

export type HealthRecord = AppliedReport & {tabOrigin: string}
