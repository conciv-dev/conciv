import {existsSync, mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {TestLLM} from '@conciv/backend-test-utils'
import {CaptureSchema, type Capture} from '@conciv/grab/capture'
import type {VariantPrompt} from '../../../src/s01/driver/run-variant.js'
import type {ScriptedTurn} from './kit-engine.js'

export const OVERLAY_PACKAGE_DIR = fileURLToPath(new URL('../../../../../packages/overlay', import.meta.url))

export const SITE = 'shop.fixture.test'

export const RUN_ID = '20261130T1200Z-0.27'

export const PIN = 'opus'

export function requireNaplBin(): string {
  const bin = process.env.NAPL_BIN ?? ''
  if (!existsSync(bin)) throw new Error('NAPL_BIN missing: set it to the absolute path of a built napl binary')
  return bin
}

const SPEC_HEAD = [
  '---',
  'module: variant',
  'deps: []',
  'roots: [variant]',
  'targets: [typescript]',
  '---',
  `# Variant for ${SITE}`,
  '',
  `This variant restyles the page ${SITE}. Its overlay is the file src/overlay.ts.`,
]

function spec(...sentences: string[]): string {
  return [...SPEC_HEAD, ...sentences.flatMap((sentence) => ['', sentence]), ''].join('\n')
}

function overlay(...ops: string[]): string {
  return [
    "import type {Overlay} from '@internal/overlay'",
    '',
    'export const overlay: Overlay = {',
    '  v: 1,',
    '  ops: [',
    ...ops.map((op) => `    ${op},`),
    '  ],',
    '}',
    '',
  ].join('\n')
}

const BANNER = "{id: 'hide-banner', kind: 'hide', target: {css: '#cookie-banner'}}"
const FOOTER = "{id: 'hide-footer', kind: 'hide', target: {css: 'footer'}}"
const POPUP = "{id: 'hide-popup', kind: 'hide', target: {css: '#newsletter'}}"

function claim(promptLine: number, codeLine: number) {
  return {
    promptLines: [promptLine, promptLine],
    file: 'src/overlay.ts',
    lines: [codeLine, codeLine],
    direction: 'prompt_to_code',
  }
}

function turnReplies(id: string, attribution: unknown[]): TestLLM.Reply[] {
  return [
    TestLLM.toolCall(`${id}-preview`, 'overlay_preview', {attribution}),
    TestLLM.toolCall(`${id}-record`, 'spec_record', {module: 'variant', attribution, summary: `turn ${id}`}),
    TestLLM.text('Recorded.'),
  ]
}

export const PROMPTS: VariantPrompt[] = [
  {promptId: 'vx-t01', turnIndex: 1, siteKey: SITE, text: 'Hide the cookie banner.'},
  {promptId: 'vx-t02', turnIndex: 2, siteKey: SITE, text: 'Hide the footer.'},
  {promptId: 'vx-t03', turnIndex: 3, siteKey: SITE, text: 'Hide the newsletter popup.'},
]

export const VARIANT_TURNS: ScriptedTurn[] = [
  {
    files: {'variant.napl': spec('Hide the cookie banner.'), 'src/overlay.ts': overlay(BANNER)},
    replies: turnReplies('t1', [claim(5, 6)]),
  },
  {
    files: {
      'variant.napl': spec('Hide the cookie banner.', 'Hide the footer.'),
      'src/overlay.ts': overlay(BANNER, FOOTER),
    },
    replies: turnReplies('t2', [claim(7, 40)]),
  },
  {
    files: {
      'variant.napl': spec('Hide the cookie banner.', 'Hide the newsletter popup.'),
      'src/overlay.ts': overlay(BANNER, POPUP),
    },
    replies: turnReplies('t3', [claim(7, 7)]),
  },
]

export const REGENERATED_OVERLAY = overlay(BANNER, POPUP)

export const REBASE_TURNS: ScriptedTurn[] = [
  {files: {'src/overlay.ts': REGENERATED_OVERLAY}, replies: [TestLLM.text('Regenerated.')]},
]

export const SHOP_CAPTURE: Capture = CaptureSchema.parse({
  v: 1,
  siteKey: SITE,
  urlPath: '/',
  title: 'Fixture shop',
  viewport: {w: 1280, h: 800},
  outline: '<main><div id="cookie-banner">We use cookies</div><nav>Menu</nav></main>',
  redactions: [],
})

export function writeSiteCapture(capturesDir: string, capture: Capture): void {
  const dir = join(capturesDir, capture.siteKey)
  mkdirSync(dir, {recursive: true})
  writeFileSync(join(dir, 'capture.json'), JSON.stringify(capture))
}

export const PAGE_AWARE_TURNS: ScriptedTurn[] = [
  {
    files: {'variant.napl': spec('Hide the cookie banner.'), 'src/overlay.ts': overlay(BANNER)},
    replies: [
      TestLLM.toolCall('q1-page', 'page_query', {reason: 'find the cookie banner'}),
      ...turnReplies('q1', [claim(5, 6)]),
    ],
  },
]
