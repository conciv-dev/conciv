import {Clock, Context, Effect, Layer, Schedule, Schema, Semaphore, SubscriptionRef} from 'effect'
import type {EvlogError} from 'evlog'
import type * as Session from '@conciv/protocol/schema/session'
import {designErrors} from '../errors/errors.js'
import type {MachineDriver} from '../machine-driver.js'
import type {Design} from '../model/design.js'
import type {Round, Width} from '../model/check.js'
import type {Measured} from '../model/live.js'
import {DesignCache} from '../read/design-cache.js'
import {Png, PixelMasks, PixelScore} from '../raster/raster.js'
import {RasterMachine} from '../raster/raster-machine.js'
import {DesignSessionMachine} from '../session/session-machine.js'
import type {Tolerances} from '../tolerances.js'
import {ExtrasMachine} from './extras-machine.js'
import {GateMachine} from './gate-machine.js'
import {IdTreeMachine} from './id-tree-machine.js'
import {LookMachine} from './look-machine.js'
import {MappingMachine} from './mapping-machine.js'
import {DesignPage} from './page.js'
import {ProgressMachine} from './progress-machine.js'
import {ReflowMachine} from './reflow-machine.js'
import {RoundMachine} from './round-machine.js'
import {VerdictMachine} from './verdict-machine.js'
import {WidthsMachine} from './widths-machine.js'
import {WrapsMachine} from './wraps-machine.js'

type Driver = MachineDriver<DesignSessionMachine.State, DesignSessionMachine.Event, DesignSessionMachine.Effect>

export type FrameOutcome =
  | {readonly type: 'round'; readonly width: number; readonly round: Round; readonly status: VerdictMachine.Status}
  | {readonly type: 'unchanged'; readonly width: number; readonly round: Round; readonly status: VerdictMachine.Status}
  | {readonly type: 'unsettled'; readonly width: number; readonly text: string; readonly route: string}

export type CheckOutcome = {
  readonly frames: readonly FrameOutcome[]
  readonly routed: boolean
}

export interface CheckerShape {
  readonly check: (sessionId: Session.Id, frames: readonly string[]) => Effect.Effect<CheckOutcome, EvlogError>
  readonly status: (sessionId: Session.Id, frames: readonly string[]) => Effect.Effect<CheckOutcome, EvlogError>
}

export const Checker = Context.Service<CheckerShape>('@conciv/plugin-design/Checker')

const Base64 = Schema.Uint8ArrayFromBase64

export const checkerLayer = (input: {readonly session: Driver; readonly rules: Tolerances}) =>
  Layer.effect(Checker)(
    Effect.gen(function* () {
      const {session, rules} = input
      const cache = yield* DesignCache
      const page = yield* DesignPage
      const png = yield* Png
      const score = yield* PixelScore
      const masks = yield* PixelMasks
      const locks = yield* Semaphore.make(1)

      const gate = (sessionId: Session.Id, frames: readonly string[]) =>
        Effect.gen(function* () {
          const state = yield* SubscriptionRef.get(session.state)
          const opened = DesignSessionMachine.gateCheck(state, sessionId, frames)
          if (opened.type === 'empty') return yield* Effect.fail(designErrors.NO_TARGET())
          if (opened.type === 'unread')
            return yield* Effect.fail(designErrors.NOT_READ({frames: opened.missing.join(', ')}))
          yield* session.dispatch({type: 'set.opened', sessionId, setKey: opened.setKey, memory: opened.memory})
          return opened
        })

      const loadDesign = (key: string) =>
        Effect.flatMap(cache.get(key), (found) =>
          found === null ? Effect.fail(designErrors.NO_TARGET()) : Effect.succeed(found),
        )

      const decodeShot = (measured: Measured) =>
        Schema.decodeUnknownEffect(Base64)(measured.image).pipe(
          Effect.mapError(() => designErrors.RASTER({detail: 'the page screenshot is not base64'})),
          Effect.flatMap(png.decode),
        )

      const measureAll = (sessionId: Session.Id, design: Design, route: string, variants: readonly number[]) =>
        Effect.gen(function* () {
          yield* page.settle(sessionId, rules.settleQuiet + rules.settleWait)
          const width = design.viewport.width
          const first = yield* page.measure(sessionId, {route, width, height: design.viewport.height, fresh: true})
          const widths = WidthsMachine.readWidths(design, first.queries, variants)
          const others = yield* Effect.forEach(
            widths.filter((entry) => entry.width !== width),
            (entry) =>
              Effect.map(
                page.measure(sessionId, {route, width: entry.width, height: rules.reflow.height, fresh: false}),
                (measured) => ({
                  width: entry.width,
                  measured,
                }),
              ),
          )
          const after = yield* page.settle(sessionId, 1)
          if (after.applied) return yield* Effect.fail(designErrors.EDITED_WHILE_MEASURING())
          return {first, widths, others}
        }).pipe(
          Effect.retry({
            schedule: Schedule.recurs(rules.measureAttempts - 1),
            while: (failure) => failure.code === 'EDITED_WHILE_MEASURING',
          }),
        )

      const checkFrame = (
        sessionId: Session.Id,
        setKey: string,
        frame: DesignSessionMachine.FrameMemory,
        variants: readonly number[],
        memory: DesignSessionMachine.FrameCheck,
      ) =>
        Effect.gen(function* () {
          const {design, image} = yield* loadDesign(frame.key)
          const route = frame.route ?? '/'
          const {first, widths, others} = yield* measureAll(sessionId, design, route, variants)
          const now = yield* Clock.currentTimeMillis
          const history = RoundMachine.readHistory(memory.rounds)
          const roundNumber = memory.rounds.length + 1
          const built = IdTreeMachine.buildIdTree({
            live: first.root,
            sheets: first.sheets,
            mapping: memory.mapping,
            previous: memory.ids,
            revote: false,
            catalog: '',
            shiftPx: rules.slightShiftPx,
          })
          const exit = RoundMachine.earlyExit({
            measured: first,
            hash: built.hash,
            history,
            streak: memory.streak,
            editedAgoMs: rules.settleWait,
            stallRounds: rules.stallRounds,
          })
          const record = (check: DesignSessionMachine.FrameCheck) =>
            session.dispatch({type: 'frame.checked', sessionId, setKey, frame: frame.key, check})
          if (exit.type !== 'continue') {
            const settled = RoundMachine.exitOutcome({
              exit,
              measured: first,
              memory,
              frame,
              design,
              roundNumber,
              at: now,
              rules,
            })
            yield* record(settled.check)
            return settled.outcome
          }
          return yield* scoreFrame({
            design,
            image,
            first,
            widths,
            others,
            now,
            history,
            roundNumber,
            built,
            memory,
            frame,
            record,
          })
        })

      type Scoring = {
        readonly design: Design
        readonly image: Uint8Array
        readonly first: Measured
        readonly widths: readonly Width[]
        readonly others: readonly {readonly width: number; readonly measured: Measured}[]
        readonly now: number
        readonly history: RoundMachine.History
        readonly roundNumber: number
        readonly built: IdTreeMachine.IdTree
        readonly memory: DesignSessionMachine.FrameCheck
        readonly frame: DesignSessionMachine.FrameMemory
        readonly record: (check: DesignSessionMachine.FrameCheck) => Effect.Effect<unknown>
      }

      const scoreFrame = (scoring: Scoring) =>
        Effect.gen(function* () {
          const {design, image, first, widths, others, now, history, roundNumber, built, memory, frame, record} =
            scoring
          const mapOnce = (tree: IdTreeMachine.IdTree, revote: boolean) =>
            MappingMachine.mapNodes({
              root: design.root,
              live: first.root,
              built: tree,
              stored: memory.mapping,
              round: roundNumber,
              revote,
              rules,
            })
          const firstMap = mapOnce(built, false)
          const looks = LookMachine.readLooks(design)
          const designBitmap = yield* png.decode(image)
          const exact = first.width === design.viewport.width
          const ink = (reads: IdTreeMachine.IdReads) => {
            const bands = WrapsMachine.inkBands(looks, (id) => reads.of(id)[0])
            return exact
              ? Object.fromEntries(
                  bands.map((entry) => [entry.node, entry.bands.map((band) => RasterMachine.trim(designBitmap, band))]),
                )
              : null
          }
          const gateFor = (mapped: MappingMachine.Mapped) =>
            GateMachine.readGate({
              design,
              looks,
              reads: mapped.reads,
              live: first.root,
              inked: ink(mapped.reads),
              rules,
            })
          const firstGate = gateFor(firstMap)
          const revote = RoundMachine.collapsed(first, firstGate.coverage.rendered, history.settled)
          const revoteTree = revote
            ? IdTreeMachine.buildIdTree({
                live: first.root,
                sheets: first.sheets,
                mapping: {},
                previous: memory.ids,
                revote: true,
                catalog: '',
                shiftPx: rules.slightShiftPx,
              })
            : built
          const mapped = revote ? mapOnce(revoteTree, true) : firstMap
          const gated = revote ? gateFor(mapped) : firstGate
          const unsettled = RoundMachine.unsettledReason({
            measured: first,
            rendered: gated.coverage.rendered,
            settled: history.settled,
            routed: frame.route !== null,
          })
          const streak = unsettled === null ? 0 : memory.streak + 1
          if (unsettled !== null && streak < rules.stallRounds) {
            yield* record({...memory, streak})
            return {
              type: 'unsettled',
              width: frame.width,
              route: first.route,
              text: RoundMachine.earlyUnsettledText({
                measured: first,
                rendered: gated.coverage.rendered,
                routed: frame.route !== null,
              }),
            } satisfies FrameOutcome
          }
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
          const atWidths = [{width: first.width, measured: first}, ...others].map(({width, measured}) => {
            const tree = IdTreeMachine.buildIdTree({
              live: measured.root,
              sheets: measured.sheets,
              mapping: mapped.mapping,
              previous: null,
              revote: false,
              catalog: '',
              shiftPx: rules.slightShiftPx,
            })
            const reads = IdTreeMachine.readIds(MappingMachine.pinMapping(tree.root, mapped.mapping), measured.root)
            return ReflowMachine.reflowAt({root: design.root, reads, width, overflowX: measured.overflowX, rules})
          })
          const liveBitmap = yield* decodeShot(first)
          const pixels = yield* score.compare(liveBitmap, designBitmap)
          const before = memory.live === null ? null : yield* png.decode(memory.live)
          const changed = before === null ? null : yield* masks.compare(liveBitmap, before)
          const coverage = RoundMachine.mergeCoverage(gated.coverage, mapped, unsettled)
          const shown = {share: pixels.mismatch}
          const progress = ProgressMachine.readProgress({
            rounds: history.previous === undefined ? [] : [history.previous],
            now: {rows: gated.rows, coverage, pixels: shown},
            changed:
              changed === null
                ? null
                : {
                    mismatch: changed.mismatch,
                    mask: changed.mask,
                    width: Math.min(liveBitmap.width, before?.width ?? 0),
                    height: Math.min(liveBitmap.height, before?.height ?? 0),
                    scale: liveBitmap.width / first.width,
                  },
            ids: mapped.root,
            root: design.root,
            rules,
          })
          const assembled = RoundMachine.assemble({
            round: roundNumber,
            frame: frame.key,
            width: first.width,
            gateRows: gated.rows,
            slight: gated.slight,
            extraRows: extras,
            reflowRows: atWidths.flatMap((entry) => entry.rows),
            reflow: atWidths.map((entry) => entry.reflow),
            widths,
            coverage,
            counts: gated.counts,
            pixels: shown,
            progress,
            at: now,
            tree: built.hash,
            unsettled,
            route: first.route,
            fontsWaitedMs: first.fontsLoading,
          })
          const draft: Round = {...assembled, verdict: 'not yet', reasons: []}
          const rounds = [...memory.rounds, draft]
          const status = VerdictMachine.readVerdict(design.root, rounds, rules)
          const round: Round = {...draft, verdict: status.verdict, reasons: status.reasons}
          yield* record({
            rounds: [...memory.rounds, round],
            ids: unsettled === null ? {...built, root: mapped.root} : memory.ids,
            mapping: unsettled === null ? mapped.mapping : memory.mapping,
            live: yield* png.encode(liveBitmap),
            streak,
          })
          return {type: 'round', width: frame.width, round, status} satisfies FrameOutcome
        })

      const check = (sessionId: Session.Id, frames: readonly string[]) =>
        Effect.gen(function* () {
          const opened = yield* gate(sessionId, frames)
          const variants = opened.frames.length > 1 ? opened.frames.map((frame) => frame.width) : []
          const outcomes = yield* Effect.forEach(opened.frames, (frame) =>
            Effect.gen(function* () {
              const state = yield* SubscriptionRef.get(session.state)
              const checks = state.sessions[sessionId]?.sets[opened.setKey]?.checks ?? {}
              return yield* checkFrame(
                sessionId,
                opened.setKey,
                frame,
                variants,
                checks[frame.key] ?? DesignSessionMachine.EMPTY_CHECK,
              )
            }),
          )
          return {frames: outcomes, routed: opened.frames.every((frame) => frame.route !== null)} satisfies CheckOutcome
        }).pipe(locks.withPermits(1))

      const status = (sessionId: Session.Id, frames: readonly string[]) =>
        Effect.gen(function* () {
          const state = yield* SubscriptionRef.get(session.state)
          const opened = DesignSessionMachine.gateCheck(state, sessionId, frames)
          if (opened.type === 'empty') return yield* Effect.fail(designErrors.NO_TARGET())
          if (opened.type === 'unread')
            return yield* Effect.fail(designErrors.NOT_READ({frames: opened.missing.join(', ')}))
          const outcomes = yield* Effect.forEach(opened.frames, (frame) =>
            Effect.map(loadDesign(frame.key), ({design}): FrameOutcome => {
              const rounds = opened.memory.checks[frame.key]?.rounds ?? []
              const verdict = VerdictMachine.readVerdict(design.root, rounds, rules)
              const last = rounds.at(-1)
              return last === undefined
                ? {type: 'unsettled', width: frame.width, route: frame.route ?? '/', text: verdict.reasons.join(' ')}
                : {type: 'round', width: frame.width, round: last, status: verdict}
            }),
          )
          return {frames: outcomes, routed: opened.frames.every((frame) => frame.route !== null)} satisfies CheckOutcome
        })

      return {check, status} satisfies CheckerShape
    }),
  )
