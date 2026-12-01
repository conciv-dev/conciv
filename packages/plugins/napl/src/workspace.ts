import {mkdir, rm, symlink, writeFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {NAPL_TMP_DIR, type NaplDriver, type NaplResult} from './driver.js'

export const VARIANT_MODULE = 'variant'
export const VARIANT_PROMPT_FILE = 'variant.napl'
export const VARIANT_OVERLAY_FILE = 'src/overlay.ts'

const VARIANT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/
const SITE_KEY = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/
const NAPL_SCAFFOLD_FILES = ['CLAUDE.md', 'AGENTS.md', 'napl-agents.md']

export type VariantWorkspaceInput = {
  root: string
  variantId: string
  siteKey: string
  driver: (cwd: string) => NaplDriver
  overlayPackageDir: string
}

export type VariantWorkspace = {dir: string; head: string}

function promptSource(siteKey: string): string {
  return [
    '---',
    `module: ${VARIANT_MODULE}`,
    'deps: []',
    `roots: [${VARIANT_MODULE}]`,
    'targets: [typescript]',
    '---',
    `# Variant for ${siteKey}`,
    '',
    `This variant restyles the page ${siteKey}. Its overlay is the file ${VARIANT_OVERLAY_FILE}.`,
    '',
  ].join('\n')
}

const OVERLAY_SOURCE = [
  "import type {Overlay} from '@internal/overlay'",
  '',
  'export const overlay: Overlay = {v: 1, ops: []}',
  '',
].join('\n')

const TSCONFIG = {
  compilerOptions: {
    target: 'ES2022',
    lib: ['ES2025', 'DOM'],
    module: 'ESNext',
    moduleResolution: 'bundler',
    strict: true,
    noUncheckedIndexedAccess: true,
    verbatimModuleSyntax: true,
    isolatedModules: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  },
  include: ['src/**/*.ts'],
}

function packageManifest(variantId: string, overlayPackageDir: string): unknown {
  return {
    name: `variant-${variantId}`,
    private: true,
    type: 'module',
    dependencies: {'@internal/overlay': `file:${overlayPackageDir}`},
  }
}

function expectOk(step: string, result: NaplResult, expected?: string): NaplResult {
  const outcomeMatches = expected === undefined || result.naplOutcome === expected
  if (result.exitCode === 0 && outcomeMatches) return result
  const reason = result.naplOutcome ?? `exit ${result.exitCode}`
  throw new Error(`napl ${step} did not succeed (${reason}): ${result.stdout || result.stderr}`)
}

function checkInput(input: VariantWorkspaceInput): void {
  if (!VARIANT_ID.test(input.variantId))
    throw new TypeError(`variantId is not a plain directory name: ${input.variantId}`)
  if (!SITE_KEY.test(input.siteKey)) throw new TypeError(`siteKey is not a lowercase dotted hostname: ${input.siteKey}`)
}

async function writeTemplate(dir: string, input: VariantWorkspaceInput, overlayPackageDir: string): Promise<void> {
  await mkdir(join(dir, 'src'), {recursive: true})
  await mkdir(join(dir, 'node_modules', '@internal'), {recursive: true})
  await symlink(overlayPackageDir, join(dir, 'node_modules', '@internal', 'overlay'), 'dir')
  await Promise.all([
    writeFile(join(dir, VARIANT_PROMPT_FILE), promptSource(input.siteKey), 'utf8'),
    writeFile(join(dir, VARIANT_OVERLAY_FILE), OVERLAY_SOURCE, 'utf8'),
    writeFile(
      join(dir, 'package.json'),
      `${JSON.stringify(packageManifest(input.variantId, overlayPackageDir), null, 2)}\n`,
    ),
    writeFile(join(dir, 'tsconfig.json'), `${JSON.stringify(TSCONFIG, null, 2)}\n`),
    writeFile(join(dir, '.gitignore'), `node_modules/\n${NAPL_TMP_DIR}/\n`),
  ])
}

export async function createVariantWorkspace(input: VariantWorkspaceInput): Promise<VariantWorkspace> {
  checkInput(input)
  const dir = join(resolve(input.root), input.variantId)
  await mkdir(resolve(input.root), {recursive: true})
  await mkdir(dir)
  await writeTemplate(dir, input, resolve(input.overlayPackageDir))
  const napl = input.driver(dir)
  expectOk('init', await napl.init(), 'initialized')
  await Promise.all(NAPL_SCAFFOLD_FILES.map((file) => rm(join(dir, file), {force: true})))
  expectOk('add', await napl.add({module: VARIANT_MODULE, attribution: [], check: false}), 'staged')
  expectOk('commit', await napl.commit(), 'success')
  const head = await napl.head()
  if (head === null) throw new Error('napl commit left the workspace without a head')
  return {dir, head}
}
