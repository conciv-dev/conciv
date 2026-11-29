import type {Box} from '../model/design.js'

export type Declared = {readonly value: string; readonly important: boolean}

export type Declarations = Readonly<Record<string, Declared>>

export type SheetInfo = {readonly href: string | null; readonly viteDevId: string | null; readonly adopted: boolean}

export type RawRule =
  | {
      readonly kind: 'style'
      readonly selector: string
      readonly declarations: Declarations
      readonly rules: readonly RawRule[]
    }
  | {
      readonly kind: 'media' | 'supports' | 'container'
      readonly condition: string
      readonly matches: boolean
      readonly rules: readonly RawRule[]
    }
  | {readonly kind: 'layer'; readonly name: string; readonly rules: readonly RawRule[]}
  | {readonly kind: 'layers'; readonly names: readonly string[]}
  | {
      readonly kind: 'import'
      readonly layer: string | null
      readonly matches: boolean
      readonly rules: readonly RawRule[] | null
    }
  | {readonly kind: 'nested'; readonly declarations: Declarations}

export type RawSheet = {readonly sheet: SheetInfo; readonly rules: readonly RawRule[]; readonly text: string}

export type Clip = {readonly overflowX: string; readonly overflowY: string; readonly rect: Box}

export type RawGlyphs = {readonly text: string; readonly rects: readonly Box[]; readonly clips: readonly Clip[]}

export type RawField = {
  readonly placeholder: string
  readonly rect: Box
  readonly clientLeft: number
  readonly clientTop: number
  readonly clientWidth: number
  readonly clientHeight: number
}

export type RawLine = {readonly width: string; readonly style: string; readonly color: string}

export type RawLines = {
  readonly top: RawLine
  readonly right: RawLine
  readonly bottom: RawLine
  readonly left: RawLine
  readonly outline: RawLine
  readonly boxShadow: string
}

export type RawPseudo = RawLines & {
  readonly content: string
  readonly position: string
  readonly insets: readonly string[]
}

export type RawStyle = RawLines & {
  readonly backgroundColor: string
  readonly color: string
  readonly fontSize: string
  readonly lineHeight: string
  readonly fontWeight: string
  readonly fontFamily: string
  readonly textAlign: string
  readonly borderTopLeftRadius: string
  readonly position: string
  readonly display: string
  readonly flexDirection: string
  readonly overflowX: string
  readonly gridTemplateColumns: string
  readonly backgroundImage: string
  readonly textShadow: string
  readonly filter: string
  readonly backdropFilter: string
  readonly opacity: string
}

export type RawPicture =
  | {readonly tag: 'img'; readonly currentSrc: string; readonly src: string; readonly origin: string}
  | {readonly tag: 'svg'}

export type Confirmed = {readonly entry: number; readonly property: string; readonly confirmed: boolean}

export type RawElement = {
  readonly tag: string
  readonly key: string | null
  readonly path: string
  readonly site: string | null
  readonly inheritedSite: string | null
  readonly siteOrdinal: number
  readonly instance: string | null
  readonly position: number
  readonly fiber: unknown
  readonly role: string | null
  readonly label: string | null
  readonly classes: readonly string[]
  readonly placeholderKind: string | null
  readonly ownText: string
  readonly placeheld: string | null
  readonly placeholderColor: string | null
  readonly rect: Box
  readonly scroll: {readonly x: number; readonly y: number}
  readonly scrollWidth: number
  readonly clientWidth: number
  readonly textRects: readonly Box[]
  readonly glyphs: readonly RawGlyphs[]
  readonly fields: readonly RawField[]
  readonly style: RawStyle
  readonly pseudos: readonly RawPseudo[]
  readonly drawnShape: boolean
  readonly src: string
  readonly picture: RawPicture | null
  readonly matched: readonly number[]
  readonly inline: Declarations
  readonly confirmed: readonly Confirmed[]
  readonly children: readonly RawElement[]
}

export type RawEdge = {readonly bottom: number; readonly marginBottom: number; readonly fixed: boolean}

export type RawThrown = {readonly message: string; readonly stack: string; readonly at: number}

export type RawPage = {
  readonly route: string
  readonly width: number
  readonly height: number
  readonly innerWidth: number
  readonly scrollWidth: number
  readonly bodyHeight: number
  readonly edges: readonly RawEdge[]
  readonly rootFontSize: number
  readonly dark: boolean
  readonly bodyChildren: number
  readonly overlay: string | null
  readonly canvases: readonly Box[]
  readonly root: RawElement
  readonly errors: readonly RawThrown[]
  readonly fontsLoading: number | null
}
