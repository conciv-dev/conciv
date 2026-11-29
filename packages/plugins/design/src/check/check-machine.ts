export * as CheckMachine from './check-machine.js'
import {StampMachine} from '../com/stamp-machine.js'
import type {Design} from '../model/design.js'
import type {Round, Row, Width} from '../model/check.js'
import type {Measured, MeasureInput} from '../model/live.js'
import type {Transition} from '../machine-driver.js'
import type {Bitmap, Compared} from '../raster/raster-machine.js'
import {RasterMachine} from '../raster/raster-machine.js'
import type {FrameCheck, FrameMemory} from '../session/session-machine.js'
import type {Tolerances} from '../tolerances.js'
import {CompileMachine} from './compile-machine.js'
import {LogMachine} from '../store/log-machine.js'
import {CatalogRoundMachine} from '../catalog/catalog-round-machine.js'
import type {ComponentRowsMachine} from '../catalog/component-rows-machine.js'
import {ExtrasMachine} from './extras-machine.js'
import {GateMachine} from './gate-machine.js'
import {ImageMachine} from './image-machine.js'
import {IdTreeMachine} from './id-tree-machine.js'
import {LookMachine} from './look-machine.js'
import {MappingMachine} from './mapping-machine.js'
import {ProgressMachine} from './progress-machine.js'
import {ReflowMachine} from './reflow-machine.js'
import {RoundMachine} from './round-machine.js'
import {VerdictMachine} from './verdict-machine.js'
import {WidthsMachine} from './widths-machine.js'
import {WrapsMachine} from './wraps-machine.js'

export type FrameOutcome =
  | {readonly type: 'round'; readonly width: number; readonly round: Round; readonly status: VerdictMachine.Status}
  | {readonly type: 'unchanged'; readonly width: number; readonly round: Round; readonly status: VerdictMachine.Status}
  | {readonly type: 'unsettled'; readonly width: number; readonly text: string; readonly route: string}
  | {readonly type: 'none'; readonly width: number; readonly text: string}

type Ctx = {
  readonly setKey: string
  readonly catalogSettings: CatalogRoundMachine.CatalogSettings
  readonly frame: FrameMemory
  readonly memory: FrameCheck
  readonly variants: readonly number[]
  readonly at: number
  readonly rules: Tolerances
}

type Loaded = Ctx & {
  readonly design: Design
  readonly image: Uint8Array
  readonly catalogData: CatalogRoundMachine.CatalogData
  readonly attempt: number
  readonly updates: number
  readonly lastUpdateAt: number | null
}

type Measuring = Loaded & {readonly first: Measured; readonly measuredAt: number; readonly widths: readonly Width[]}

type Measures = Measuring & {readonly others: readonly {readonly width: number; readonly measured: Measured}[]}

type Gated = Measures & {
  readonly designBitmap: Bitmap
  readonly liveBitmap: Bitmap
  readonly built: IdTreeMachine.IdTree
  readonly mapped: MappingMachine.Mapped
  readonly gated: GateMachine.Gate
  readonly unsettled: string | null
  readonly streak: number
  readonly extras: readonly Row[]
  readonly atWidths: readonly ReflowMachine.ReflowAt[]
}

type Rounded = Gated & {
  readonly imageRows: readonly Row[]
  readonly imageMismatch: Readonly<Record<string, number>>
  readonly catalogRound: CatalogRoundMachine.CatalogRound
}

type Scored = Rounded & {readonly resolved: Readonly<Record<string, boolean>>}

type Sources = Readonly<Record<string, string>>

function sourced(measured: Measured, sources: Sources): Measured {
  return {...measured, root: StampMachine.filledSources(measured.root, sources)}
}

export type CheckState =
  | ({readonly step: 'loading'} & Ctx)
  | ({readonly step: 'settling'} & Loaded)
  | ({readonly step: 'measuring'} & Loaded)
  | ({readonly step: 'widths'} & Measuring)
  | ({readonly step: 'confirming'} & Measures)
  | ({readonly step: 'decoding'} & Measures)
  | ({readonly step: 'imaging'; readonly pictures: ImageMachine.ImageState} & Gated)
  | ({readonly step: 'resolving'} & Rounded)
  | ({readonly step: 'comparing'} & Scored)
  | {readonly step: 'done'}

export type CheckEvent =
  | {
      readonly type: 'loaded'
      readonly design: Design
      readonly image: Uint8Array
      readonly catalog: CatalogRoundMachine.CatalogData
    }
  | {readonly type: 'resolved'; readonly resolved: Readonly<Record<string, boolean>>}
  | {
      readonly type: 'settled'
      readonly compile: CompileMachine.CompileError | null
      readonly updates: number
      readonly lastUpdateAt: number | null
    }
  | {readonly type: 'measured'; readonly measured: Measured; readonly sources: Sources; readonly at: number}
  | {
      readonly type: 'widths.measured'
      readonly others: readonly {readonly width: number; readonly measured: Measured}[]
      readonly sources: Sources
    }
  | {readonly type: 'confirmed'; readonly updates: number}
  | {readonly type: 'decoded'; readonly design: Bitmap; readonly live: Bitmap}
  | {readonly type: 'image'; readonly event: ImageMachine.ImageEvent}
  | {readonly type: 'compared'; readonly pixels: Compared; readonly changed: Compared | null}

export type CheckEffect =
  | {readonly type: 'load'; readonly designId: string}
  | {readonly type: 'settle'; readonly quiet: number; readonly wait: number}
  | {readonly type: 'measure'; readonly input: MeasureInput}
  | {readonly type: 'measure.widths'; readonly inputs: readonly MeasureInput[]}
  | {readonly type: 'confirm'}
  | {readonly type: 'decode'; readonly image: Uint8Array; readonly shot: string}
  | {readonly type: 'image'; readonly effect: ImageMachine.ImageEffect}
  | {readonly type: 'resolve'; readonly lookups: readonly ComponentRowsMachine.Lookup[]}
  | {readonly type: 'compare'; readonly live: Bitmap; readonly design: Bitmap; readonly before: Bitmap | null}
  | {readonly type: 'persist'; readonly frame: string; readonly check: FrameCheck}
  | {readonly type: 'log'; readonly records: readonly LogMachine.LogRecord[]}
  | {readonly type: 'reply'; readonly outcome: FrameOutcome}
  | {readonly type: 'fail'; readonly reason: 'edited'}

export type Step = Transition<CheckState, CheckEffect>

const DONE: CheckState = {step: 'done'}

export function start(input: Ctx): Step {
  return {state: {...input, step: 'loading'}, effects: [{type: 'load', designId: input.frame.designId}]}
}

export function variantWidths(frames: readonly FrameMemory[]): readonly number[] {
  return frames.length > 1 ? frames.map((frame) => frame.width) : []
}

export function routed(frames: readonly FrameMemory[]): boolean {
  return frames.every((frame) => frame.route !== null)
}

function settle(loaded: Loaded): Step {
  return {
    state: {...loaded, step: 'settling'},
    effects: [{type: 'settle', quiet: loaded.rules.settleQuiet, wait: loaded.rules.settleWait}],
  }
}

function route(ctx: Ctx): string {
  return ctx.frame.route ?? '/'
}

export function checkTransition(state: CheckState, event: CheckEvent): Step {
  if (state.step === 'loading' && event.type === 'loaded')
    return settle({
      ...state,
      design: event.design,
      image: event.image,
      catalogData: event.catalog,
      attempt: 1,
      updates: 0,
      lastUpdateAt: null,
    })
  if (state.step === 'settling' && event.type === 'settled')
    return afterSettle({...state, updates: event.updates, lastUpdateAt: event.lastUpdateAt}, event.compile)
  if (state.step === 'measuring' && event.type === 'measured')
    return measuredFirst(state, sourced(event.measured, event.sources), event.at)
  if (state.step === 'widths' && event.type === 'widths.measured') {
    const others = event.others.map((other) => ({...other, measured: sourced(other.measured, event.sources)}))
    return {state: {...state, step: 'confirming', others}, effects: [{type: 'confirm'}]}
  }
  return laterTransition(state, event)
}

function laterTransition(state: CheckState, event: CheckEvent): Step {
  if (state.step === 'confirming' && event.type === 'confirmed')
    return confirmed(state, event.updates !== state.updates)
  if (state.step === 'decoding' && event.type === 'decoded') return decoded(state, event.design, event.live)
  if (state.step === 'imaging' && event.type === 'image')
    return imaging(state, ImageMachine.imageTransition(state.pictures, event.event))
  if (state.step === 'resolving' && event.type === 'resolved') return comparing(state, event.resolved)
  if (state.step === 'comparing' && event.type === 'compared') return compared(state, event.pixels, event.changed)
  return {state, effects: []}
}

function measuredFirst(state: Loaded, measured: Measured, measuredAt: number): Step {
  const widths = WidthsMachine.readWidths(state.design, measured.queries, state.variants)
  const next: Measuring = {...state, first: measured, measuredAt, widths}
  const exits = readExit(next).type !== 'continue'
  const inputs = exits
    ? []
    : widths
        .filter((entry) => entry.width !== state.design.viewport.width)
        .map((entry) => ({route: route(state), width: entry.width, height: state.rules.reflow.height, fresh: false}))
  return {state: {...next, step: 'widths'}, effects: [{type: 'measure.widths', inputs}]}
}

function readExit(state: Measuring): RoundMachine.Exit {
  return RoundMachine.earlyExit({
    measured: state.first,
    hash: buildTree(state, false).hash,
    history: RoundMachine.readHistory(state.memory.rounds),
    streak: state.memory.streak,
    editedAgoMs: state.lastUpdateAt === null ? Number.POSITIVE_INFINITY : state.measuredAt - state.lastUpdateAt,
    stallRounds: state.rules.stallRounds,
  })
}

function afterSettle(state: Loaded, compile: CompileMachine.CompileError | null): Step {
  const {design} = state
  if (compile !== null) return compileBroken(state, compile)
  const input = {route: route(state), width: design.viewport.width, height: design.viewport.height, fresh: true}
  return {state: {...state, step: 'measuring'}, effects: [{type: 'measure', input}]}
}

function compileBroken(state: Loaded, compile: CompileMachine.CompileError): Step {
  const {memory, frame, design, rules} = state
  const broken = RoundMachine.brokenOutcome({
    broken: {by: 'compile', line: CompileMachine.compileLine(compile)},
    memory,
    frame,
    design,
    roundNumber: RoundMachine.nextRound(memory.rounds),
    at: state.at,
    route: frame.route,
    rules,
  })
  return finish(state, [], broken.check, broken.outcome)
}

function confirmed(state: Measures, edited: boolean): Step {
  if (edited && state.attempt >= state.rules.measureAttempts)
    return {state: DONE, effects: [{type: 'fail', reason: 'edited'}]}
  if (edited) return settle({...state, attempt: state.attempt + 1})
  return {state: {...state, step: 'decoding'}, effects: [{type: 'decode', image: state.image, shot: state.first.image}]}
}

function buildTree(state: Measuring, revote: boolean): IdTreeMachine.IdTree {
  return IdTreeMachine.buildIdTree({
    live: state.first.root,
    sheets: state.first.sheets,
    mapping: revote ? {} : state.memory.mapping,
    previous: state.memory.ids,
    revote,
    catalog: CatalogRoundMachine.roundCatalogKey(state.catalogData),
    shiftPx: state.rules.slightShiftPx,
  })
}

function finish(
  state: Loaded,
  related: readonly LogMachine.LogRecord[],
  check: FrameCheck,
  outcome: FrameOutcome,
  imageMismatch: Readonly<Record<string, number>> = {},
): Step {
  return {
    state: DONE,
    effects: [
      {
        type: 'persist',
        frame: state.frame.key,
        check: {...check, rounds: RoundMachine.keptRounds(check.rounds, state.rules.keptRounds)},
      },
      ...(related.length === 0 ? [] : [{type: 'log' as const, records: related}]),
      ...LogMachine.logEffects({before: state.memory.rounds, check, design: state.design, imageMismatch}),
      {type: 'reply', outcome},
    ],
  }
}

export type Result =
  | {readonly type: 'event'; readonly event: CheckEvent}
  | {readonly type: 'reply'; readonly outcome: FrameOutcome}
  | {readonly type: 'none'}

export type Next =
  | {readonly type: 'event'; readonly event: CheckEvent}
  | {readonly type: 'reply'; readonly outcome: FrameOutcome}
  | {readonly type: 'stuck'}

export function readResults(results: readonly Result[]): Next {
  const reply = results.find((result) => result.type === 'reply')
  if (reply?.type === 'reply') return reply
  const found = results.find((result) => result.type === 'event')
  if (found?.type === 'event') return found
  return {type: 'stuck'}
}

function decoded(state: Measures, designBitmap: Bitmap, liveBitmap: Bitmap): Step {
  const {first, memory, frame, design, rules} = state
  const history = RoundMachine.readHistory(memory.rounds)
  const roundNumber = RoundMachine.nextRound(memory.rounds)
  const built = buildTree(state, false)
  const exit = readExit(state)
  if (exit.type !== 'continue') {
    const settled = RoundMachine.exitOutcome({
      exit,
      measured: first,
      memory,
      frame,
      design,
      roundNumber,
      at: state.at,
      rules,
    })
    return finish(state, [], settled.check, settled.outcome)
  }
  const looks = LookMachine.readLooks(design)
  const exact = first.width === design.viewport.width
  const score = (tree: IdTreeMachine.IdTree, revote: boolean) => {
    const mapped = MappingMachine.mapNodes({
      root: design.root,
      live: first.root,
      built: tree,
      stored: memory.mapping,
      round: roundNumber,
      revote,
      rules,
    })
    const bands = WrapsMachine.inkBands(looks, (id) => mapped.reads.of(id)[0])
    const inked = exact
      ? Object.fromEntries(
          bands.map((entry) => [entry.node, entry.bands.map((band) => RasterMachine.trim(designBitmap, band))]),
        )
      : null
    return {mapped, gated: GateMachine.readGate({design, looks, reads: mapped.reads, live: first.root, inked, rules})}
  }
  const once = score(built, false)
  const revote = RoundMachine.collapsed(first, once.gated.coverage.rendered, history.settled)
  const {mapped, gated} = revote ? score(buildTree(state, true), true) : once
  const unsettled = RoundMachine.unsettledReason({
    measured: first,
    rendered: gated.coverage.rendered,
    settled: history.settled,
    routed: frame.route !== null,
  })
  const streak = unsettled === null ? 0 : memory.streak + 1
  if (unsettled !== null && streak < rules.stallRounds)
    return finish(
      state,
      [],
      {...memory, streak},
      {
        type: 'unsettled',
        width: frame.width,
        route: first.route,
        text: RoundMachine.earlyUnsettledText({
          measured: first,
          rendered: gated.coverage.rendered,
          routed: frame.route !== null,
        }),
      },
    )
  const extras = [
    ...ExtrasMachine.pageHeightRows({
      root: design.root,
      live: first.root,
      reads: mapped.reads,
      width: first.width,
      scrollHeight: first.scrollHeight,
      rules,
    }),
    ...ExtrasMachine.driftRows({root: design.root, reads: mapped.reads, width: first.width, rules}),
    ...ExtrasMachine.effectRows({root: design.root, reads: mapped.reads, rules}),
  ]
  const atWidths = [{width: first.width, measured: first}, ...state.others].map(({width, measured}) => {
    const tree = IdTreeMachine.buildIdTree({
      live: measured.root,
      sheets: measured.sheets,
      mapping: mapped.mapping,
      previous: null,
      revote: false,
      catalog: CatalogRoundMachine.roundCatalogKey(state.catalogData),
      shiftPx: rules.slightShiftPx,
    })
    const reads = IdTreeMachine.readIds(MappingMachine.pinMapping(tree.root, mapped.mapping), measured.root)
    return ReflowMachine.reflowAt({root: design.root, reads, width, overflowX: measured.overflowX, rules})
  })
  const gatedState: Gated = {
    ...state,
    designBitmap,
    liveBitmap,
    built,
    mapped,
    gated,
    unsettled,
    streak,
    extras,
    atWidths,
  }
  return imaging(
    gatedState,
    ImageMachine.startImages({
      candidates: ImageMachine.candidates(looks, mapped.reads),
      screen: liveBitmap,
      scale: first.width === 0 ? 1 : liveBitmap.width / first.width,
      shots: {route: route(state), width: first.width, height: design.viewport.height},
      rules,
    }),
  )
}

function imaging(state: Gated, step: ImageMachine.ImageStep): Step {
  if (step.state.phase === 'done') {
    const catalogRound = CatalogRoundMachine.startCatalogRound({
      data: state.catalogData,
      settings: state.catalogSettings,
      design: state.design,
      reads: state.mapped.reads,
      setKey: state.setKey,
      frame: state.frame.key,
      round: RoundMachine.nextRound(state.memory.rounds),
      settled: state.unsettled === null,
      rules: state.rules,
    })
    const rounded: Rounded = {
      ...state,
      imageRows: step.state.rows,
      imageMismatch: Object.fromEntries(step.state.ratios.map(({node, ratio}) => [node, ratio])),
      catalogRound,
    }
    if (catalogRound.lookups.length === 0) return comparing(rounded, {})
    return {state: {...rounded, step: 'resolving'}, effects: [{type: 'resolve', lookups: catalogRound.lookups}]}
  }
  return {
    state: {...state, step: 'imaging', pictures: step.state},
    effects: step.effects.map((effect) => ({type: 'image', effect})),
  }
}

function comparing(state: Rounded, resolved: Readonly<Record<string, boolean>>): Step {
  return {
    state: {...state, step: 'comparing', resolved},
    effects: [{type: 'compare', live: state.liveBitmap, design: state.designBitmap, before: state.memory.live}],
  }
}

function compared(state: Scored, pixels: Compared, changed: Compared | null): Step {
  const {first, memory, frame, design, rules, gated, mapped, unsettled, liveBitmap} = state
  const coverage = RoundMachine.mergeCoverage(gated.coverage, mapped, unsettled)
  const shown = {share: pixels.mismatch}
  const before = memory.live
  const named = CatalogRoundMachine.finishCatalogRound({
    catalog: state.catalogRound,
    resolved: state.resolved,
    data: state.catalogData,
    settings: state.catalogSettings,
    design,
    reads: mapped.reads,
    gateRows: gated.rows,
    scheme: first.scheme,
  })
  const assembled = RoundMachine.assemble({
    round: RoundMachine.nextRound(memory.rounds),
    frame: frame.key,
    width: first.width,
    gateRows: named.gateRows,
    componentRows: named.componentRows,
    replaced: named.replaced,
    drift: named.drift,
    slight: gated.slight,
    extraRows: state.extras,
    imageRows: state.imageRows,
    reflowRows: state.atWidths.flatMap((entry) => entry.rows),
    reflow: state.atWidths.map((entry) => entry.reflow),
    widths: state.widths,
    coverage,
    counts: gated.counts,
    pixels: shown,
    progress: null,
    at: state.at,
    tree: state.built.hash,
    unsettled,
    route: first.route,
    fontsWaitedMs: first.fontsLoading,
  })
  const progress = ProgressMachine.readProgress({
    rounds: memory.rounds.filter((each) => each.broken === null),
    now: {rows: assembled.rows, coverage, pixels: shown},
    changed:
      changed === null || before === null
        ? null
        : {
            mismatch: changed.mismatch,
            mask: changed.mask,
            width: Math.min(liveBitmap.width, before.width),
            height: Math.min(liveBitmap.height, before.height),
            scale: liveBitmap.width / first.width,
          },
    ids: mapped.root,
    root: design.root,
    rules,
  })
  const draft: Round = {...assembled, progress, verdict: 'not yet', reasons: []}
  const status = VerdictMachine.readVerdict(design.root, [...memory.rounds, draft], rules)
  const round: Round = {...draft, verdict: status.verdict, reasons: status.reasons}
  const settled = unsettled === null
  return finish(
    state,
    state.catalogRound.records,
    {
      rounds: [...memory.rounds, round],
      ids: settled ? {...state.built, root: mapped.root} : memory.ids,
      mapping: settled ? mapped.mapping : memory.mapping,
      live: liveBitmap,
      streak: state.streak,
    },
    {type: 'round', width: frame.width, round, status},
    state.imageMismatch,
  )
}

export function statusOutcome(
  frame: FrameMemory,
  design: Design,
  rounds: readonly Round[],
  rules: Tolerances,
): FrameOutcome {
  const status = VerdictMachine.readVerdict(design.root, rounds, rules)
  const last = rounds.at(-1)
  return last === undefined
    ? {type: 'none', width: frame.width, text: status.reasons.join(' ')}
    : {type: 'round', width: frame.width, round: last, status}
}
