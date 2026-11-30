import type {
  FrameSample,
  LoadKind,
  MainThreadSample,
  NavigationSample,
  SiteMeasurement,
  SiteStatus,
} from '../../../src/s02/model.js'

const MEASURED: SiteStatus = {kind: 'measured'}

export type SiteShape = {
  siteKey: string
  kind: 'static' | 'spa'
  overlayKind: 'css-only' | 'dom'
  scriptMs: number
  addedMs: number
  flickerMs: number
  originalFrames: number
  badFrameLoads: number
  reapplyMs: number
  status: SiteStatus
}

const LOAD_KINDS: LoadKind[] = ['cold', 'warm']

function indexed<T>(build: (load: LoadKind, index: number) => T): T[] {
  return LOAD_KINDS.flatMap((load) => Array.from({length: 10}, (_value, index) => build(load, index)))
}

function mainThread(shape: SiteShape): MainThreadSample[] {
  return indexed((load, index) => ({
    load,
    index,
    withMs: 100 + shape.addedMs,
    withoutMs: 100,
    addedMs: shape.addedMs,
    scriptMs: shape.scriptMs,
    storageReadMs: 10,
    appliedAtMs: 20 + index,
    opStatuses: [],
  }))
}

function frames(shape: SiteShape): FrameSample[] {
  return indexed((load, index) => ({
    load,
    index,
    applied: true,
    originalFrames: (load === 'cold' ? index : index + 10) < shape.badFrameLoads ? 1 : shape.originalFrames,
    flickerMs: shape.flickerMs,
    medianFrameMs: 16.7,
    classes: 'rrrr',
  }))
}

function navigation(shape: SiteShape): NavigationSample[] {
  if (shape.kind !== 'spa' || shape.overlayKind !== 'dom') return []
  return indexed((load, index) => ({
    load,
    index,
    step: 0,
    withMs: 20,
    withoutMs: 20 - shape.reapplyMs,
    addedMs: shape.reapplyMs,
    scriptMs: shape.reapplyMs,
  }))
}

function siteShape(index: number, overrides: Partial<SiteShape> = {}): SiteShape {
  return {
    siteKey: `site-${index}.test`,
    kind: index < 10 ? 'static' : 'spa',
    overlayKind: index % 10 < 5 ? 'css-only' : 'dom',
    scriptMs: 8,
    addedMs: 9,
    flickerMs: 33,
    originalFrames: 0,
    badFrameLoads: 0,
    reapplyMs: 4,
    status: MEASURED,
    ...overrides,
  }
}

function buildSite(shape: SiteShape): SiteMeasurement {
  return {
    siteKey: shape.siteKey,
    kind: shape.kind,
    overlayKind: shape.overlayKind,
    verifiedAgainstLiveSite: true,
    status: shape.status,
    loadAverage: {start: 0.5, end: 0.5},
    probes: 3,
    discriminatingProbes: 3,
    mainThread: mainThread(shape),
    frames: frames(shape),
    navigation: navigation(shape),
    navigationFailures: [],
  }
}

export function twentySites(change: (index: number) => Partial<SiteShape> = () => ({})): SiteMeasurement[] {
  return Array.from({length: 20}, (_value, index) => buildSite(siteShape(index, change(index))))
}
