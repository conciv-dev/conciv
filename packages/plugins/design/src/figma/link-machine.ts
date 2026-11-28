export * as FigmaLinkMachine from './link-machine.js'
import type {FigmaNodesDocument} from './figma-schema.js'

export type FigmaLink = {readonly fileKey: string; readonly nodeId: string}

export type FrameInput = {
  readonly link?: string | undefined
  readonly document?: unknown
  readonly image?: string | undefined
}

export type Reader =
  | {readonly type: 'rest'; readonly link: FigmaLink}
  | {readonly type: 'attached'; readonly link: FigmaLink | null; readonly document: unknown; readonly image: string}
  | {readonly type: 'document-file'; readonly link: FigmaLink | null; readonly path: string; readonly image: string}
  | {readonly type: 'refused'; readonly reason: 'link' | 'source'}

export type Refusal =
  | {readonly type: 'token'; readonly detail: string}
  | {readonly type: 'forbidden'; readonly detail: string}
  | {readonly type: 'other'; readonly detail: string}

export type ImageRef = {readonly type: 'base64'; readonly data: string} | {readonly type: 'file'; readonly path: string}

const FIGMA_HOST = 'figma.com'
const JSON_EXTENSION = '.json'
const PNG_BASE64_PREFIX = 'iVBORw0KGgo'
const DATA_URL = /^data:image\/png;base64,/u
const UNAUTHORIZED = 401
const FORBIDDEN = 403

export function figmaUrl(ref: string): boolean {
  if (!URL.canParse(ref)) return false
  const {hostname} = new URL(ref)
  return hostname === FIGMA_HOST || hostname.endsWith(`.${FIGMA_HOST}`)
}

export function jsonRef(ref: string): boolean {
  return !URL.canParse(ref) && ref.toLowerCase().endsWith(JSON_EXTENSION)
}

export function parseLink(ref: string): FigmaLink | null {
  if (!figmaUrl(ref)) return null
  const url = new URL(ref)
  const [, kind, key, branch, branchKey] = url.pathname.split('/')
  if ((kind !== 'design' && kind !== 'file') || key === undefined || key === '') return null
  const node = url.searchParams.get('node-id')
  if (node === null || node === '') return null
  const fileKey = branch === 'branch' && branchKey !== undefined && branchKey !== '' ? branchKey : key
  return {fileKey, nodeId: node.replaceAll('-', ':')}
}

export function routeReader(input: FrameInput): Reader {
  const link = input.link === undefined ? null : parseLink(input.link)
  if (input.link !== undefined && link === null && !jsonRef(input.link)) return {type: 'refused', reason: 'link'}
  const document = input.document ?? (input.link !== undefined && jsonRef(input.link) ? input.link : undefined)
  if (document !== undefined && input.image !== undefined) {
    if (typeof document === 'string' && jsonRef(document))
      return {type: 'document-file', link, path: document, image: input.image}
    return {type: 'attached', link, document, image: input.image}
  }
  if (link !== null) return {type: 'rest', link}
  return {type: 'refused', reason: 'source'}
}

export function readImageRef(ref: string): ImageRef {
  const data = ref.replace(DATA_URL, '')
  if (data.startsWith(PNG_BASE64_PREFIX)) return {type: 'base64', data}
  return {type: 'file', path: ref}
}

export function pngSignature(bytes: Uint8Array): boolean {
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)
}

export function readRefusal(input: {status: number; said: string | undefined; link: FigmaLink}): Refusal {
  const said = input.said ?? `status ${input.status}`
  if (input.status === UNAUTHORIZED || said.toLowerCase().includes('token')) return {type: 'token', detail: said}
  if (input.status === FORBIDDEN)
    return {type: 'forbidden', detail: `Figma refused access to file ${input.link.fileKey}: ${said}`}
  return {type: 'other', detail: `Figma answered ${input.status} for ${input.link.nodeId}: ${said}`}
}

export function frameKey(link: FigmaLink | null, document: FigmaNodesDocument): string {
  if (link !== null) return `${link.fileKey}/${link.nodeId}`
  const first = Object.entries(document.nodes).find(([, entry]) => entry !== null)?.[0] ?? ''
  return `attached/${documentVersion(document) || 'unversioned'}/${first}`
}

export function documentVersion(document: {
  readonly version?: string | undefined
  readonly lastModified?: string | undefined
}) {
  return document.version ?? document.lastModified ?? ''
}
