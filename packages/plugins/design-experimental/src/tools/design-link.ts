import type {DesignRef} from './schemas.js'

const DOCUMENT_NODE = '0:0'

const NODE_ID = 'node-id'

const KEY_SEGMENT = 1

const FILE_KEY = /^[\w-]+$/u

const NO_NODE = 'no node at all'

const THE_DOCUMENT_ROOT = `the document root ${DOCUMENT_NODE}, which holds every page of the file rather than a frame`

const readNode = (link: URL): string | null => {
  const node = link.searchParams.get(NODE_ID)?.trim()
  return node === undefined || node === '' ? null : node.replace('-', ':')
}

export type Unlinked = {readonly given: string; readonly named: string}

export type ReadLinks = {readonly refs: readonly DesignRef[]; readonly unlinked: readonly Unlinked[]}

export const readDesignRefs = (design: string | readonly string[]): ReadLinks => {
  const read = (typeof design === 'string' ? [design] : design).map((one) => ({given: one, read: readDesignRef(one)}))
  return {
    refs: read.flatMap((one) => (typeof one.read === 'string' ? [] : [one.read])),
    unlinked: read.flatMap((one) => (typeof one.read === 'string' ? [{given: one.given, named: one.read}] : [])),
  }
}

const readDesignRef = (design: string): DesignRef | string => {
  if (FILE_KEY.test(design)) return {file: design, node: DOCUMENT_NODE}
  const link = URL.parse(design)
  const node = link === null ? null : readNode(link)
  if (link === null || node === null) return NO_NODE
  if (node === DOCUMENT_NODE) return THE_DOCUMENT_ROOT
  const segments = link.pathname.split('/').filter((segment) => segment !== '')
  return {file: segments[KEY_SEGMENT] ?? design, node}
}
