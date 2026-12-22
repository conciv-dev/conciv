import {DesignRefSchema, type DesignRef} from './schemas.js'

const DOCUMENT_NODE = '0:0'

const NODE_ID = 'node-id'

const KEY_SEGMENT = 1

const FILE_KEY = /^[\w-]+$/u

const readNode = (link: URL): string | null => {
  const node = link.searchParams.get(NODE_ID)
  return node === null || node === '' ? null : node.replace('-', ':')
}

export type ReadLinks = {readonly refs: readonly DesignRef[]; readonly unlinked: readonly string[]}

export const readDesignRefs = (design: string | readonly string[]): ReadLinks => {
  const read = (typeof design === 'string' ? [design] : design).map((one) => ({given: one, ref: readDesignRef(one)}))
  return {
    refs: read.flatMap((one) => (one.ref === null ? [] : [one.ref])),
    unlinked: read.flatMap((one) => (one.ref === null ? [one.given] : [])),
  }
}

const readDesignRef = (design: string): DesignRef | null => {
  if (FILE_KEY.test(design)) return DesignRefSchema.parse({file: design, node: DOCUMENT_NODE})
  const link = URL.parse(design)
  const node = link === null ? null : readNode(link)
  if (link === null || node === null) return null
  const segments = link.pathname.split('/').filter((segment) => segment !== '')
  return DesignRefSchema.parse({file: segments[KEY_SEGMENT] ?? design, node})
}
