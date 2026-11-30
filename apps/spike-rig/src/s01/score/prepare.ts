import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {readCorpus, voidedClosure, type Corpus} from './corpus.js'
import {readLedger, type LedgerLine} from './ledger.js'
import {checkLinkage, linkageOutcome, type LinkageCheck} from './linkage.js'
import {readRunLog, type RunLog} from './log.js'
import {buildPinSlots, type PinSlots} from './slots.js'
import {DEFAULT_VARIANTS_PATH, readVariants, type Variant} from './variants.js'

const DEFAULT_CORPUS_DIR = fileURLToPath(new URL('../../../spikes/S-01/protocol/corpus', import.meta.url))

export type PrepareArgs = {runDir: string; corpusDir?: string | undefined; variantsPath?: string | undefined}

export type Prepared = {
  log: RunLog
  ledger: LedgerLine[]
  corpus: Corpus | undefined
  variants: Variant[]
  pinSlots: PinSlots[]
  checks: LinkageCheck[]
}

export type PrepareResult = {ok: true; prepared: Prepared} | {ok: false; errors: string[]; checks: LinkageCheck[]}

function chooseCorpusDir(corpusDir: string | undefined): string | undefined {
  if (corpusDir !== undefined) return corpusDir
  return existsSync(DEFAULT_CORPUS_DIR) ? DEFAULT_CORPUS_DIR : undefined
}

export function prepareRun(args: PrepareArgs): PrepareResult {
  const variants = readVariants(args.variantsPath ?? DEFAULT_VARIANTS_PATH)
  if (variants === undefined) return {ok: false, errors: ['the variants file does not match its format'], checks: []}
  const log = readRunLog(args.runDir)
  if (!log.ok) return {ok: false, errors: log.errors, checks: []}
  const ledger = readLedger(args.runDir)
  if (!ledger.ok) return {ok: false, errors: ledger.errors, checks: []}
  const corpusDir = chooseCorpusDir(args.corpusDir)
  const corpus = corpusDir === undefined ? undefined : readCorpus(corpusDir)
  if (corpus !== undefined && !corpus.ok) return {ok: false, errors: corpus.errors, checks: []}
  const loaded = corpus?.ok === true ? corpus.corpus : undefined
  const voided = loaded === undefined ? new Set<string>() : voidedClosure(loaded)
  const pinSlots = log.log.pins.map((pin) => buildPinSlots(pin, ledger.lines, variants, voided))
  const checks = checkLinkage(log.log, pinSlots, loaded)
  if (linkageOutcome(checks) === 'fail') {
    return {
      ok: false,
      errors: checks.filter((entry) => entry.verdict === 'fail').map((entry) => `${entry.id}: ${entry.detail}`),
      checks,
    }
  }
  return {ok: true, prepared: {log: log.log, ledger: ledger.lines, corpus: loaded, variants, pinSlots, checks}}
}
