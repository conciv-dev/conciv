import {access, readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {z} from 'zod'
import {
  AttributionClaimSchema,
  SpecRecordInputSchema,
  type SpecContextInput,
  type SpecContextOutput,
  type SpecRecordInput,
  type SpecRecordOutput,
} from './contracts/tools.js'
import {isSafeClaimFile, type NaplDriver, type NaplResult} from './driver.js'
import {VARIANT_PROMPT_FILE} from './workspace.js'

const FRONTMATTER_FENCE = '---'
const DOCS_FENCE = /^:::\s*docs\b/mu
const DETAIL_LIMIT = 2000
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/

const SafeClaimSchema = AttributionClaimSchema.extend({
  file: z
    .string()
    .min(1)
    .refine(isSafeClaimFile, {message: 'file must be a relative path with no ".." segment and no whitespace'}),
})

export const SpecRecordToolInputSchema = SpecRecordInputSchema.extend({
  attribution: z.array(SafeClaimSchema),
  promptEventId: z.string().regex(ULID).optional(),
})

const ModulesSchema = z.array(
  z.looseObject({
    name: z.string().min(1),
    promptPath: z.string().min(1).nullable(),
    outline: z.array(z.looseObject({line: z.number().int().min(1), text: z.string()})),
  }),
)

type Heading = {line: number; text: string}
type ModuleList = z.infer<typeof ModulesSchema>

type SpecRecordResult = {output: SpecRecordOutput; detail?: string}

function describeRefusal(result: NaplResult): string {
  const body = z.looseObject({detail: z.string()}).safeParse(result.json)
  const text = body.success ? body.data.detail : result.stdout || result.stderr
  return text.slice(0, DETAIL_LIMIT)
}

function failure(tool: string, result: NaplResult): Error {
  return new Error(
    `${tool}: napl ${result.argv[0] ?? ''} failed (${result.naplOutcome ?? result.exitCode}): ${describeRefusal(result)}`,
  )
}

function readBody(source: string): string[] {
  const lines = source.replaceAll(/\r\n?/gu, '\n').split('\n')
  const closing = lines.findIndex((line, index) => index > 0 && line === FRONTMATTER_FENCE)
  if (lines[0] !== FRONTMATTER_FENCE || closing < 0) throw new Error('the prompt has no frontmatter fences')
  const body = lines.slice(closing + 1).map((line) => line.replace(/[ \t]+$/u, ''))
  while (body.at(-1) === '') body.pop()
  return body
}

function slugifyHeading(text: string, taken: ReadonlySet<string>): string {
  const base =
    text
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/gu, '-')
      .replaceAll(/^-+|-+$/gu, '') || 'section'
  const candidates = [base, ...Array.from({length: taken.size + 1}, (_, index) => `${base}-${index + 2}`)]
  return candidates.find((candidate) => !taken.has(candidate)) ?? base
}

function cutPreamble(first: number): SpecContextOutput['sections'] {
  return first > 1 ? [{id: 'preamble', lines: [1, first - 1]}] : []
}

function cutHeadings(headings: readonly Heading[], bodyLength: number, taken: Set<string>) {
  return headings.map((heading, index): SpecContextOutput['sections'][number] => {
    const id = slugifyHeading(heading.text, taken)
    taken.add(id)
    return {id, title: heading.text, lines: [heading.line, (headings[index + 1]?.line ?? bodyLength + 1) - 1]}
  })
}

function cutSections(headings: readonly Heading[], bodyLength: number): SpecContextOutput['sections'] {
  const preamble = cutPreamble(headings[0]?.line ?? bodyLength + 1)
  return [...preamble, ...cutHeadings(headings, bodyLength, new Set(preamble.map((section) => section.id)))]
}

async function listModules(napl: NaplDriver): Promise<ModuleList> {
  const listed = await napl.query(['.modules', '--working-tree', '-c'])
  if (listed.exitCode !== 0) throw failure('spec_context', listed)
  const modules = ModulesSchema.safeParse(listed.json)
  if (!modules.success) throw new Error('spec_context: napl q returned a document without the module list')
  return modules.data
}

function findModule(modules: ModuleList, wanted: string | undefined) {
  if (wanted !== undefined) return modules.find((module) => module.name === wanted)
  return modules.length === 1 ? modules[0] : undefined
}

function describeMissingModule(modules: ModuleList, wanted: string | undefined): string {
  const known = `known: ${modules.map((module) => module.name).join(', ') || 'none'}`
  return wanted === undefined
    ? `spec_context: name a module (${known})`
    : `spec_context: no module ${wanted} (${known})`
}

function pickModule(modules: ModuleList, wanted: string | undefined) {
  const picked = findModule(modules, wanted)
  if (picked === undefined) throw new Error(describeMissingModule(modules, wanted))
  return picked
}

async function readModuleBody(directory: string, module: ModuleList[number]): Promise<string[]> {
  if (module.promptPath === null) throw new Error(`spec_context: module ${module.name} has no prompt file`)
  const source = await readFile(join(directory, module.promptPath), 'utf8')
  if (DOCS_FENCE.test(source)) throw new Error('spec_context: a prompt with a docs fence is not supported yet')
  return readBody(source)
}

function narrowSection(body: readonly string[], sections: SpecContextOutput['sections'], wanted: string) {
  const section = sections.find((candidate) => candidate.id === wanted)
  if (section === undefined) {
    throw new Error(`spec_context: no section ${wanted} (known: ${sections.map((entry) => entry.id).join(', ')})`)
  }
  return {prompt: body.slice(section.lines[0] - 1, section.lines[1]).join('\n'), sections: [section]}
}

export async function readSpecContext(
  napl: NaplDriver,
  directory: string,
  input: SpecContextInput,
): Promise<SpecContextOutput> {
  const module = pickModule(await listModules(napl), input.module)
  const body = await readModuleBody(directory, module)
  const sections = cutSections(module.outline, body.length)
  return input.section === undefined
    ? {prompt: body.join('\n'), sections}
    : narrowSection(body, sections, input.section)
}

function isVariantWorkspace(directory: string): Promise<boolean> {
  return access(join(directory, VARIANT_PROMPT_FILE)).then(
    () => true,
    () => false,
  )
}

export async function recordSpec(
  napl: NaplDriver,
  directory: string,
  input: SpecRecordInput,
): Promise<SpecRecordResult> {
  if (!(await isVariantWorkspace(directory))) {
    throw new Error(`spec_record: this workspace has no ${VARIANT_PROMPT_FILE}, so it is not a Variant workspace`)
  }
  const checked = await napl.add({module: input.module, attribution: input.attribution, check: true})
  const naplOutcome = checked.naplOutcome === undefined ? {} : {naplOutcome: checked.naplOutcome}
  if (checked.exitCode === 0) return {output: {outcome: 'checked', ...naplOutcome}}
  return {output: {outcome: 'refused', ...naplOutcome}, detail: describeRefusal(checked)}
}
