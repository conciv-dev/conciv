export const PAGE_HTML =
  '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font:16px sans-serif}header{height:120px;background:#036;color:#fff}section{height:200px}.card{background:#c60}.note{background:#693}</style></head><body><header>Header</header><main><section class="card"><h1>Card title</h1></section><section class="note"><p>Note text</p></section></main></body></html>'

export const HIDE_CARD = '.card'
export const HIDE_CARD_AND_NOTE = '.card|.note'
export const HIDE_NOTHING = '.nothing-matches-this'

export function overlaySource(targets: string): string {
  const ops = targets
    .split('|')
    .map((css, index) => `{id: 'hide-${index}', kind: 'hide', target: {css: '${css}'}}`)
    .join(', ')
  return `import type {Overlay} from '@internal/overlay'\nexport const overlay: Overlay = {v: 1, ops: [${ops}]}\n`
}

export function wrapMhtml(html: string): string {
  const boundary = '----MultipartBoundary--fixture'
  return [
    'From: <Saved by Blink>',
    'Snapshot-Content-Location: http://fixture.test/',
    'Subject: fixture',
    'Date: Mon, 30 Nov 2026 00:00:00 -0000',
    'MIME-Version: 1.0',
    'Content-Type: multipart/related;',
    '\ttype="text/html";',
    `\tboundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-ID: <frame-1@mhtml.blink>',
    'Content-Transfer-Encoding: binary',
    'Content-Location: http://fixture.test/',
    '',
    html,
    `--${boundary}--`,
    '',
  ].join('\r\n')
}

export const SAME_OVERLAYS = {original: HIDE_CARD, regenerated: HIDE_CARD}
