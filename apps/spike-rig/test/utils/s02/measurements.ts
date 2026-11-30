import {
  reappliesOnNavigation,
  type FrameSample,
  type LoadKind,
  type MainThreadSample,
  type NavigationSample,
  type ScriptCost,
  type SiteMeasurement,
  type SiteStatus,
} from '../../../src/s02/model.js'

const MEASURED: SiteStatus = {kind: 'measured'}

const LOADS = 20

export type SiteShape = {
  siteKey: string
  kind: 'static' | 'spa'
  overlayKind: 'css-only' | 'dom'
  verifiedAgainstLiveSite: boolean
  scriptMs: number
  slowScriptLoads: number
  slowScriptMs: number
  addedMs: number
  flickerMs: number
  slowFlickerLoads: number
  slowFlickerMs: number
  originalFrames: number
  badFrameLoads: number
  reapplyMs: number
  slowReapplyLoads: number
  slowReapplyMs: number
  loads: number
  appliedFrameLoads: number
  navigationLoads: number
  navigationSteps: number
  navigationTraceMissingLoads: number
  navigationNotAppliedLoads: number
  traceMissingLoads: number
  notAppliedLoads: number
  frameLoads: number
  configuredLoads: number
  frameIntervalMs: number | null
  lowCadenceLoads: number
  lowCadenceMs: number
  navigationFailures: string[]
  status: SiteStatus
}

function indexed<T>(count: number, build: (load: LoadKind, index: number, position: number) => T): T[] {
  return Array.from({length: count}, (_value, position) =>
    build(position < 10 ? 'cold' : 'warm', position % 10, position),
  )
}

function scriptCost(missing: boolean, scriptMs: number): ScriptCost {
  return missing ? {traceMissing: true, scriptMs: null} : {traceMissing: false, scriptMs}
}

function mainThread(shape: SiteShape): MainThreadSample[] {
  return indexed(shape.loads, (load, index, position) => ({
    load,
    index,
    withMs: 100 + shape.addedMs,
    withoutMs: 100,
    addedMs: shape.addedMs,
    ...scriptCost(
      position >= shape.loads - shape.traceMissingLoads,
      position < shape.slowScriptLoads ? shape.slowScriptMs : shape.scriptMs,
    ),
    storageReadMs: 10,
    appliedAtMs: position < shape.notAppliedLoads ? null : 20 + index,
    opStatuses: [],
  }))
}

function frames(shape: SiteShape): FrameSample[] {
  return indexed(shape.frameLoads, (load, index, position) => ({
    load,
    index,
    applied: position < shape.appliedFrameLoads,
    originalFrames: position < shape.badFrameLoads ? 1 : shape.originalFrames,
    flickerMs: position < shape.slowFlickerLoads ? shape.slowFlickerMs : shape.flickerMs,
    medianFrameMs: position >= shape.frameLoads - shape.lowCadenceLoads ? shape.lowCadenceMs : shape.frameIntervalMs,
    classes: 'rrrr',
  }))
}

function navigation(shape: SiteShape): NavigationSample[] {
  if (!reappliesOnNavigation(shape)) return []
  return indexed(shape.navigationLoads, (load, index, position) => {
    const reapplyMs = position < shape.slowReapplyLoads ? shape.slowReapplyMs : shape.reapplyMs
    return {
      load,
      index,
      step: 0,
      applied: position < shape.navigationLoads - shape.navigationNotAppliedLoads,
      withMs: 20,
      withoutMs: 20 - reapplyMs,
      addedMs: reapplyMs,
      ...scriptCost(position >= shape.navigationLoads - shape.navigationTraceMissingLoads, reapplyMs),
    }
  })
}

function siteShape(index: number, overrides: Partial<SiteShape> = {}): SiteShape {
  return {
    siteKey: `site-${index}.test`,
    kind: index < 10 ? 'static' : 'spa',
    overlayKind: index % 10 < 5 ? 'css-only' : 'dom',
    verifiedAgainstLiveSite: true,
    scriptMs: 8,
    slowScriptLoads: 0,
    slowScriptMs: 17,
    addedMs: 9,
    flickerMs: 33,
    slowFlickerLoads: 0,
    slowFlickerMs: 101,
    originalFrames: 0,
    badFrameLoads: 0,
    reapplyMs: 4,
    slowReapplyLoads: 0,
    slowReapplyMs: 17,
    loads: LOADS,
    appliedFrameLoads: LOADS,
    navigationLoads: LOADS,
    navigationSteps: index < 10 ? 0 : 1,
    navigationTraceMissingLoads: 0,
    navigationNotAppliedLoads: 0,
    traceMissingLoads: 0,
    notAppliedLoads: 0,
    frameLoads: LOADS,
    configuredLoads: LOADS,
    frameIntervalMs: 16.7,
    lowCadenceLoads: 0,
    lowCadenceMs: 100,
    navigationFailures: [],
    status: MEASURED,
    ...overrides,
  }
}

function buildSite(shape: SiteShape): SiteMeasurement {
  return {
    siteKey: shape.siteKey,
    kind: shape.kind,
    overlayKind: shape.overlayKind,
    verifiedAgainstLiveSite: shape.verifiedAgainstLiveSite,
    status: shape.status,
    loadAverage: {start: 0.5, end: 0.5},
    probes: 3,
    discriminatingProbes: 3,
    mainThread: mainThread(shape),
    frames: frames(shape),
    navigation: navigation(shape),
    navigationSteps: shape.navigationSteps,
    navigationFailures: shape.navigationFailures,
    configuredLoads: shape.configuredLoads,
  }
}

export function twentySites(change: (index: number) => Partial<SiteShape> = () => ({})): SiteMeasurement[] {
  return Array.from({length: 20}, (_value, index) => buildSite(siteShape(index, change(index))))
}
