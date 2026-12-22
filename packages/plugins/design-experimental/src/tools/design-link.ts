import {DesignRefSchema, type DesignRef} from './schemas.js'

const DOCUMENT_NODE = '0:0'

const NODE_ID = 'node-id'

const KEY_SEGMENT = 1

const readNode = (link: URL): string => {
  const node = link.searchParams.get(NODE_ID)
  return node === null || node === '' ? DOCUMENT_NODE : node.replace('-', ':')
}

export const readDesignRefs = (design: string | readonly string[]): readonly DesignRef[] =>
  (typeof design === 'string' ? [design] : design).map((one) => readDesignRef(one))

const readDesignRef = (design: string): DesignRef => {
  const link = URL.parse(design)
  if (link === null) return DesignRefSchema.parse({file: design, node: DOCUMENT_NODE})
  const segments = link.pathname.split('/').filter((segment) => segment !== '')
  return DesignRefSchema.parse({file: segments[KEY_SEGMENT] ?? design, node: readNode(link)})
}
