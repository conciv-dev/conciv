import {createHash} from 'node:crypto'
import {existsSync, readFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {parseArgs} from 'node:util'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'

const PROTOCOL = fileURLToPath(new URL('../spikes/S-01/protocol/', import.meta.url))
const DEFAULT_CORPUS = join(PROTOCOL, 'corpus', 'prompts-v1.jsonl')
const DEFAULT_VARIANTS = join(PROTOCOL, 'variants-v1.json')
const ROSTER = fileURLToPath(new URL('../spikes/_roster/sites-v1.json', import.meta.url))

const CORPUS_SIZE = 60
const BLOCK_SIZE = 5
const TURNS_PER_VARIANT = 10
const MIN_WORDS = 5
const MAX_WORDS = 60
const PICKS_PER_BLOCK = {min: 2, max: 3}

const SENSITIVE_TERM =
  /\b(?:prices?|pricing|costs?|total|amounts?|balance|billing|invoices?|payments?|credit[- ]?card|debit[- ]?card|card number|cvv2?|cvc2?|otps?|one-time|one time (?:code|password|passcode|pin)|checkout|passwords?|passcode|tokens?|log ?in|sign ?in|sign-in|credentials?|payee|recipient|alertdialog|alerts?|warnings?)\b|[$€£]/i
const PICK_FIELDS = ['css', 'role', 'text'] as const
const SAFE_NAME = /^[A-Za-z0-9][\w.-]*$/
const CODE_CHARACTER = /[<>{}[\];`]|:\/\/|www\./
const SHA256 = /^[0-9a-f]{64}$/

const KINDS = ['restyle', 'declutter', 'rearrange', 'retext', 'insert', 'revise'] as const
const OPS = ['hide', 'setText', 'setAttr', 'addClass', 'removeClass', 'setStyle', 'insert', 'move', 'css'] as const
const SOURCES = ['x02-catalogue', 'product-lead', 'agent-drafted-human-edited'] as const

const PickSchema = z
  .strictObject({
    css: z.string().min(1).optional(),
    role: z.string().min(1).optional(),
    text: z.string().min(1).optional(),
  })
  .refine((pick) => pick.css !== undefined || pick.role !== undefined || pick.text !== undefined, {
    message: 'a pick needs css, role or text',
  })

const PromptSchema = z.strictObject({
  v: z.literal(1),
  promptId: z.string().min(1),
  variantId: z.string().min(1),
  turnIndex: z.number().int().min(1).max(TURNS_PER_VARIANT),
  siteKey: z.string().min(1),
  text: z.string().min(1),
  kind: z.enum(KINDS),
  revises: z.string().min(1).optional(),
  extends: z.string().min(1).optional(),
  pick: PickSchema.optional(),
  expressibleWith: z.array(z.enum(OPS)).min(1),
  source: z.enum(SOURCES),
  approvedBy: z.string().min(1),
})

const VariantsSchema = z.strictObject({
  v: z.literal(1),
  variants: z.array(
    z.strictObject({variantId: z.string().min(1), sites: z.tuple([z.string().min(1), z.string().min(1)])}),
  ),
})

const RosterSchema = z.object({
  sites: z.array(z.object({siteKey: z.string(), category: z.string(), usedBy: z.array(z.string())})),
})

const HashMap = z.record(z.string().min(1), z.string().regex(SHA256))

const LockSchema = z.strictObject({
  v: z.literal(1),
  protocolVersion: z.literal(1),
  lockedAt: z.iso.datetime({offset: true}),
  lockedBy: z.string().min(1),
  corpusSha256: z.string().regex(SHA256),
  captureSha256: HashMap,
  snapshotSha256: HashMap,
  promptCaptureSha256: HashMap,
})

type Prompt = z.infer<typeof PromptSchema>
type Variants = z.infer<typeof VariantsSchema>
type Verdict = 'PASS' | 'FAIL' | 'UNDECIDED'
type Predicate = {id: string; verdict: Verdict; detail: string}
type Report = {verdict: Verdict; predicates: Predicate[]}
type Lock = z.infer<typeof LockSchema>
type Inputs = {corpus: string | null; variantsPath: string; lockPath: string | null; capturesDir: string | null}

type ParsedLine = {success: true; data: Prompt} | {success: false; message: string}

const QUOTAS = [
  {name: 'restyle', kinds: ['restyle']},
  {name: 'declutter', kinds: ['declutter']},
  {name: 'rearrange or retext', kinds: ['rearrange', 'retext']},
]

function buildVerdict(id: string, problems: readonly string[], good: string): Predicate {
  if (problems.length === 0) return {id, verdict: 'PASS', detail: good}
  return {id, verdict: 'FAIL', detail: problems.slice(0, 6).join('; ')}
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function blockPosition(prompt: Prompt): number {
  return ((prompt.turnIndex - 1) % BLOCK_SIZE) + 1
}

function splitBlocks(prompts: readonly Prompt[], variantId: string): [Prompt[], Prompt[]] {
  const turns = prompts.filter((prompt) => prompt.variantId === variantId).toSorted((a, b) => a.turnIndex - b.turnIndex)
  return [
    turns.filter((prompt) => prompt.turnIndex <= BLOCK_SIZE),
    turns.filter((prompt) => prompt.turnIndex > BLOCK_SIZE),
  ]
}

function allBlocks(prompts: readonly Prompt[], variants: Variants): Prompt[][] {
  return variants.variants.flatMap((variant) => splitBlocks(prompts, variant.variantId))
}

function blockLabel(block: readonly Prompt[]): string {
  return block[0]?.promptId ?? 'an empty block'
}

function parseLine(line: string): ParsedLine {
  try {
    const result = PromptSchema.safeParse(JSON.parse(line))
    if (result.success) return {success: true, data: result.data}
    return {
      success: false,
      message: result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`).join(', '),
    }
  } catch {
    return {success: false, message: 'not JSON'}
  }
}

function parseCorpus(text: string): {prompts: Prompt[]; errors: string[]} {
  const lines = text
    .split('\n')
    .map((line, index) => ({line: line.trim(), number: index + 1}))
    .filter(({line}) => line.length > 0)
    .map(({line, number}) => ({number, parsed: parseLine(line)}))
  const prompts = lines.flatMap(({parsed}) => (parsed.success ? [parsed.data] : []))
  const errors = lines.flatMap(({number, parsed}) => (parsed.success ? [] : [`line ${number}: ${parsed.message}`]))
  return {prompts, errors}
}

function idProblems(prompt: Prompt, known: ReadonlySet<string>): string[] {
  const wanted = `${prompt.variantId}-t${pad(prompt.turnIndex)}`
  const unknown = known.has(prompt.variantId) ? [] : [`${prompt.promptId} names unknown variant ${prompt.variantId}`]
  return prompt.promptId === wanted ? unknown : [...unknown, `${prompt.promptId} is not ${wanted}`]
}

function turnProblems(prompts: readonly Prompt[], variantId: string): string[] {
  const turns = prompts.filter((prompt) => prompt.variantId === variantId).map((prompt) => prompt.turnIndex)
  const wanted = Array.from({length: TURNS_PER_VARIANT}, (_, index) => index + 1)
  return turns.toSorted((a, b) => a - b).join() === wanted.join()
    ? []
    : [`${variantId} turns are ${turns.join(',') || 'none'}`]
}

function checkShape(prompts: readonly Prompt[], variants: Variants): Predicate {
  const known = new Set(variants.variants.map((variant) => variant.variantId))
  const problems = [
    ...(prompts.length === CORPUS_SIZE ? [] : [`${prompts.length} prompts, wanted ${CORPUS_SIZE}`]),
    ...prompts.flatMap((prompt) => idProblems(prompt, known)),
    ...variants.variants.flatMap((variant) => turnProblems(prompts, variant.variantId)),
  ]
  const good = `${prompts.length} prompts, ${variants.variants.length} variants of ${TURNS_PER_VARIANT} turns`
  return buildVerdict('C1', problems, good)
}

function siteProblems(listed: readonly string[], categories: ReadonlyMap<string, string>): string[] {
  const unlisted = listed.filter((siteKey) => !categories.has(siteKey))
  const repeated = new Set(listed).size === listed.length ? [] : ['a Site is listed twice']
  const missing = listed.length === categories.size ? [] : ['variants and the S-01 roster Sites differ']
  return [...repeated, ...missing, ...unlisted.map((siteKey) => `${siteKey} is not an S-01 roster Site`)]
}

function pairProblems(variants: Variants, categories: ReadonlyMap<string, string>): string[] {
  return variants.variants
    .filter((variant) => categories.get(variant.sites[0]) !== categories.get(variant.sites[1]))
    .map((variant) => `${variant.variantId} pairs two categories`)
}

function spreadProblems(variants: Variants, categories: ReadonlyMap<string, string>): string[] {
  const counts = [...new Set(categories.values())].map(
    (category) => variants.variants.filter((variant) => categories.get(variant.sites[0]) === category).length,
  )
  return counts.every((count) => count === 2) ? [] : ['each category needs 2 variants']
}

function checkPairing(variants: Variants, rosterText: unknown): Predicate {
  const roster = RosterSchema.safeParse(rosterText)
  if (!roster.success) return {id: 'C2', verdict: 'FAIL', detail: 'roster cannot be read'}
  const used = roster.data.sites.filter((site) => site.usedBy.includes('S-01'))
  const categories = new Map(used.map((site) => [site.siteKey, site.category]))
  const listed = variants.variants.flatMap((variant) => variant.sites)
  const problems = [
    ...siteProblems(listed, categories),
    ...pairProblems(variants, categories),
    ...spreadProblems(variants, categories),
  ]
  return buildVerdict(
    'C2',
    problems,
    `${listed.length} Sites paired into ${variants.variants.length} same-category variants`,
  )
}

function checkSites(prompts: readonly Prompt[], variants: Variants): Predicate {
  const problems = variants.variants.flatMap((variant) => {
    const [first, second] = splitBlocks(prompts, variant.variantId)
    const wrong = [
      ...first.filter((prompt) => prompt.siteKey !== variant.sites[0]),
      ...second.filter((prompt) => prompt.siteKey !== variant.sites[1]),
    ]
    return wrong.map((prompt) => `${prompt.promptId} is on ${prompt.siteKey}`)
  })
  return buildVerdict(
    'C3',
    problems,
    'turns 1 to 5 are on the first Site and turns 6 to 10 on the second, in every variant',
  )
}

function isValidTarget(block: readonly Prompt[], prompt: Prompt, id: string | undefined): boolean {
  const target = block.find((candidate) => candidate.promptId === id)
  return target !== undefined && target.turnIndex < prompt.turnIndex && target.kind !== 'revise'
}

function strayRevises(prompt: Prompt): string[] {
  return prompt.revises === undefined ? [] : [`${prompt.promptId} has revises but is not a revise`]
}

function isPlacedRevise(block: readonly Prompt[], prompt: Prompt): boolean {
  return blockPosition(prompt) >= 4 && isValidTarget(block, prompt, prompt.revises)
}

function reviseProblems(block: readonly Prompt[], prompt: Prompt): string[] {
  if (prompt.kind !== 'revise') return strayRevises(prompt)
  return isPlacedRevise(block, prompt)
    ? []
    : [`${prompt.promptId} is a revise without a valid earlier target at position 4 or 5`]
}

function requiresExtends(prompt: Prompt): boolean {
  return prompt.kind !== 'revise' && blockPosition(prompt) >= 4
}

function extendsProblems(block: readonly Prompt[], prompt: Prompt): string[] {
  if (!requiresExtends(prompt)) return prompt.extends === undefined ? [] : [`${prompt.promptId} may not carry extends`]
  const valid = isValidTarget(block, prompt, prompt.extends)
  return valid ? [] : [`${prompt.promptId} needs extends pointing at an earlier non-revise prompt`]
}

function quotaProblems(block: readonly Prompt[]): string[] {
  const others = block.filter((prompt) => prompt.kind !== 'revise')
  const missing = QUOTAS.filter((quota) => !others.some((prompt) => quota.kinds.includes(prompt.kind)))
  const revisions = block.length - others.length
  const count = revisions === 1 ? [] : [`${blockLabel(block)} has ${revisions} revise prompts, wanted 1`]
  return [...count, ...missing.map((quota) => `${blockLabel(block)} has no ${quota.name}`)]
}

function blockProblems(block: readonly Prompt[]): string[] {
  const links = block.flatMap((prompt) => [...reviseProblems(block, prompt), ...extendsProblems(block, prompt)])
  return [...quotaProblems(block), ...links]
}

function checkKinds(prompts: readonly Prompt[], variants: Variants): Predicate {
  const problems = allBlocks(prompts, variants).flatMap(blockProblems)
  return buildVerdict(
    'C4',
    problems,
    'every 5-turn block has one revise at position 4 or 5, one extending prompt, and the kind quota',
  )
}

function lengthProblems(prompt: Prompt): string[] {
  const words = prompt.text.trim().split(/\s+/).length
  return words < MIN_WORDS || words > MAX_WORDS ? [`${prompt.promptId} has ${words} words`] : []
}

function codeProblems(prompt: Prompt): string[] {
  return CODE_CHARACTER.test(prompt.text) ? [`${prompt.promptId} holds code characters or a URL`] : []
}

function sensitiveProblems(prompt: Prompt): string[] {
  const hit = SENSITIVE_TERM.exec(prompt.text)
  return hit === null ? [] : [`${prompt.promptId} mentions "${hit[0]}"`]
}

function spellOut(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[^\p{L}\p{N}$€£]+/gu, ' ')
}

function pickProblems(prompt: Prompt): string[] {
  return PICK_FIELDS.flatMap((field) => {
    const value = prompt.pick?.[field]
    const hit = value === undefined ? null : SENSITIVE_TERM.exec(spellOut(value))
    return hit === null ? [] : [`${prompt.promptId} pick.${field} mentions "${hit[0]}"`]
  })
}

function duplicateProblems(prompts: readonly Prompt[]): string[] {
  const seen = new Set<string>()
  return prompts.flatMap((prompt) => {
    const key = prompt.text.toLowerCase().replace(/\s+/g, ' ').trim()
    const repeated = seen.has(key)
    seen.add(key)
    return repeated ? [`${prompt.promptId} repeats an earlier text`] : []
  })
}

function checkText(prompts: readonly Prompt[]): Predicate {
  const problems = [
    ...prompts.flatMap((prompt) => [
      ...lengthProblems(prompt),
      ...codeProblems(prompt),
      ...sensitiveProblems(prompt),
      ...pickProblems(prompt),
    ]),
    ...duplicateProblems(prompts),
  ]
  return buildVerdict(
    'C5',
    problems,
    `${prompts.length} texts of ${MIN_WORDS} to ${MAX_WORDS} words, unique, no code, no sensitive terms in text or pick`,
  )
}

function checkPicks(prompts: readonly Prompt[], variants: Variants): Predicate {
  const problems = allBlocks(prompts, variants)
    .map((block) => ({label: blockLabel(block), picks: block.filter((prompt) => prompt.pick !== undefined).length}))
    .filter(({picks}) => picks < PICKS_PER_BLOCK.min || picks > PICKS_PER_BLOCK.max)
    .map(({label, picks}) => `block of ${label} has ${picks} picks`)
  return buildVerdict('C6', problems, `every block has ${PICKS_PER_BLOCK.min} to ${PICKS_PER_BLOCK.max} picks`)
}

function describeSources(prompts: readonly Prompt[]): Predicate {
  const counts = SOURCES.map((source) => `${source}=${prompts.filter((prompt) => prompt.source === source).length}`)
  return {id: 'C7', verdict: 'PASS', detail: `RECORDED ${counts.join(' ')}`}
}

function readLock(path: string): {lock: Lock} | {issues: string} {
  const result = LockSchema.safeParse(readJson(path))
  if (result.success) return {lock: result.data}
  return {issues: result.error.issues.map((issue) => `${issue.path.join('.') || 'file'} ${issue.message}`).join(', ')}
}

function lockProblems(lock: Lock, corpus: string, variants: Variants): string[] {
  const sha = createHash('sha256').update(corpus).digest('hex')
  const siteKeys = variants.variants.flatMap((variant) => variant.sites).toSorted()
  const hashes = lock.corpusSha256 === sha ? [] : [`corpus sha256 is ${sha}, the lock holds ${lock.corpusSha256}`]
  const covered = Object.keys(lock.captureSha256).toSorted().join() === siteKeys.join()
  return covered ? hashes : [...hashes, 'the lock does not cover exactly the 12 Sites']
}

function sameKeys(map: Readonly<Record<string, string>>, wanted: readonly string[]): boolean {
  return JSON.stringify(Object.keys(map).toSorted()) === JSON.stringify(wanted.toSorted())
}

function pinnedProblems(lock: Lock, prompts: readonly Prompt[], variants: Variants): string[] {
  const siteKeys = variants.variants.flatMap((variant) => variant.sites)
  const pickIds = prompts.filter((prompt) => prompt.pick !== undefined).map((prompt) => prompt.promptId)
  return [
    ...(sameKeys(lock.snapshotSha256, siteKeys) ? [] : ['the lock snapshot hashes do not cover exactly the 12 Sites']),
    ...(sameKeys(lock.promptCaptureSha256, pickIds)
      ? []
      : [
          `the lock holds ${Object.keys(lock.promptCaptureSha256).length} per-prompt hashes for ${pickIds.length} picks`,
        ]),
  ]
}

function pinProblem(label: string, path: string, expected: string | undefined): string[] {
  if (!existsSync(path)) return [`${label} is missing`]
  const actual = createHash('sha256').update(readFileSync(path)).digest('hex')
  return actual === expected
    ? []
    : [`${label} sha256 is ${actual.slice(0, 12)}, the lock holds ${expected?.slice(0, 12)}`]
}

function capturePins(
  lock: Lock,
  prompts: readonly Prompt[],
  dir: string,
): {label: string; path: string; expected: string | undefined}[] {
  const siteKeys = Object.keys(lock.captureSha256)
  const sites = siteKeys.flatMap((siteKey) => [
    {label: `${siteKey}/capture.json`, path: join(dir, siteKey, 'capture.json'), expected: lock.captureSha256[siteKey]},
    {
      label: `${siteKey}/snapshot.mhtml`,
      path: join(dir, siteKey, 'snapshot.mhtml'),
      expected: lock.snapshotSha256[siteKey],
    },
  ])
  const picks = prompts
    .filter((prompt) => prompt.pick !== undefined)
    .map((prompt) => ({
      label: `${prompt.siteKey}/prompts/${prompt.promptId}.json`,
      path: join(dir, prompt.siteKey, 'prompts', `${prompt.promptId}.json`),
      expected: lock.promptCaptureSha256[prompt.promptId],
    }))
  return [...sites, ...picks]
}

function captureProblems(lock: Lock, prompts: readonly Prompt[], dir: string): string[] {
  const unsafe = [...Object.keys(lock.captureSha256), ...prompts.map((prompt) => prompt.promptId)].filter(
    (name) => !SAFE_NAME.test(name),
  )
  if (unsafe.length > 0) return [`${unsafe[0]} is not a file name`]
  return capturePins(lock, prompts, dir).flatMap((pin) => pinProblem(pin.label, pin.path, pin.expected))
}

function judgeLock(
  lock: Lock,
  capturesDir: string | null,
  corpus: string,
  prompts: readonly Prompt[],
  variants: Variants,
): Predicate {
  const problems = [...lockProblems(lock, corpus, variants), ...pinnedProblems(lock, prompts, variants)]
  if (problems.length > 0) return buildVerdict('C8', problems, '')
  if (capturesDir === null) {
    return {
      id: 'C8',
      verdict: 'UNDECIDED',
      detail: 'UNDECIDED: captures (no --captures <dir>, so the lock hashes were not checked against the stored files)',
    }
  }
  const detail = `locked by ${lock.lockedBy} at ${lock.lockedAt}, and every capture, snapshot and per-prompt file matches`
  return buildVerdict('C8', captureProblems(lock, prompts, capturesDir), detail)
}

function checkLock(inputs: Inputs, corpus: string, prompts: readonly Prompt[], variants: Variants): Predicate {
  if (inputs.lockPath === null || !existsSync(inputs.lockPath)) {
    return {id: 'C8', verdict: 'UNDECIDED', detail: 'UNDECIDED: H-04 (no lock file, the protocol is not locked)'}
  }
  const read = readLock(inputs.lockPath)
  if ('issues' in read)
    return {id: 'C8', verdict: 'FAIL', detail: `lock file does not match its format: ${read.issues}`}
  return judgeLock(read.lock, inputs.capturesDir, corpus, prompts, variants)
}

function rollUp(predicates: readonly Predicate[]): Verdict {
  if (predicates.some((predicate) => predicate.verdict === 'FAIL')) return 'FAIL'
  return predicates.some((predicate) => predicate.verdict === 'UNDECIDED') ? 'UNDECIDED' : 'PASS'
}

function finish(predicates: Predicate[]): Report {
  return {verdict: rollUp(predicates), predicates}
}

function checkStructure(prompts: readonly Prompt[], variants: Variants, rosterText: unknown): Predicate[] {
  return [
    checkShape(prompts, variants),
    checkPairing(variants, rosterText),
    checkSites(prompts, variants),
    checkKinds(prompts, variants),
    checkText(prompts),
    checkPicks(prompts, variants),
    describeSources(prompts),
  ]
}

function checkCorpus(inputs: Inputs, corpus: string, variants: Variants): Report {
  const {prompts, errors} = parseCorpus(corpus)
  const c0 = buildVerdict('C0', errors, `${prompts.length} lines match the prompt record`)
  if (errors.length > 0) return finish([c0])
  return finish([
    c0,
    ...checkStructure(prompts, variants, readJson(ROSTER)),
    checkLock(inputs, corpus, prompts, variants),
  ])
}

function run(inputs: Inputs): Report {
  const variants = VariantsSchema.safeParse(readJson(inputs.variantsPath))
  if (!variants.success)
    return finish([{id: 'C2', verdict: 'FAIL', detail: 'the variants file does not match its format'}])
  if (inputs.corpus === null) {
    return finish([
      {id: 'C0', verdict: 'UNDECIDED', detail: 'UNDECIDED: H-04 (no corpus file, the prompts are not written yet)'},
    ])
  }
  return checkCorpus(inputs, inputs.corpus, variants.data)
}

function render(report: Report): string {
  const lines = report.predicates.map((predicate) => `${predicate.id} ${predicate.verdict} ${predicate.detail}`)
  return [...lines, `verdict: ${report.verdict}`].join('\n')
}

function stdinInputs(variantsPath: string, lockPath: string | undefined, capturesDir: string | undefined): Inputs {
  return {corpus: readFileSync(0, 'utf8'), variantsPath, lockPath: lockPath ?? null, capturesDir: capturesDir ?? null}
}

function fileInputs(
  source: string,
  variantsPath: string,
  lockPath: string | undefined,
  capturesDir: string | undefined,
): Inputs {
  const corpus = existsSync(source) ? readFileSync(source, 'utf8') : null
  return {
    corpus,
    variantsPath,
    lockPath: lockPath ?? join(dirname(source), 'LOCK.json'),
    capturesDir: capturesDir ?? null,
  }
}

function readInputs(args: readonly string[]): {inputs: Inputs; json: boolean} {
  const {values, positionals} = parseArgs({
    args: [...args],
    options: {json: {type: 'boolean'}, lock: {type: 'string'}, variants: {type: 'string'}, captures: {type: 'string'}},
    allowPositionals: true,
  })
  const source = positionals[0] ?? DEFAULT_CORPUS
  const variantsPath = values.variants ?? DEFAULT_VARIANTS
  const inputs =
    source === '-'
      ? stdinInputs(variantsPath, values.lock, values.captures)
      : fileInputs(source, variantsPath, values.lock, values.captures)
  return {inputs, json: values.json === true}
}

function exitCodeFor(verdict: Verdict): number {
  if (verdict === 'PASS') return 0
  return verdict === 'FAIL' ? 1 : 2
}

function main(args: readonly string[]): number {
  const {inputs, json} = readInputs(args)
  const report = run(inputs)
  console.log(json ? JSON.stringify(report, null, 2) : render(report))
  return exitCodeFor(report.verdict)
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2))
