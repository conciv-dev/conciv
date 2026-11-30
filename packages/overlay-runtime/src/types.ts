import type {Anchor, Op, Overlay} from '@internal/overlay'

export type {Anchor, Op, Overlay}

export type AnchorStrategy = 'css' | 'alt' | 'role-text' | 'text'

export type OpStatus = 'applied' | 'moved' | 'missing' | 'blocked' | 'error'

export type OpHealth = {opId: string; status: OpStatus; strategy?: AnchorStrategy; detail?: string}

export type ResolvedAnchor = {
  element: Element | null
  status: 'applied' | 'moved' | 'missing'
  strategy?: AnchorStrategy
}

export type ApplyOptions = {mode: 'live' | 'preview'; observe?: boolean; onHealth?: (health: OpHealth[]) => void}

export type OverlayHandle = {health(): OpHealth[]; dispose(): void}
