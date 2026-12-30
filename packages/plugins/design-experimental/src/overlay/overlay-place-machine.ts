import type {Machine} from '../model/machine.js'
import type {DesignRef} from '../tools/schemas.js'
import type {FomNodeView, OverlayNode} from './overlay-rpc.js'
import {type DesignAt, readDesignPlace, readSourcePlace, type SourceAt} from '../model/place.js'

export type PlaceAsked = {
  readonly node: string
  readonly design: DesignRef | null
  readonly nodes: readonly OverlayNode[]
}

export type NodePlaces = {
  readonly node: string
  readonly name: string | null
  readonly pageKey: string | null
  readonly inDesign: DesignAt | null
  readonly inSource: SourceAt | null
}

const NO_PLACES: NodePlaces = {node: '', name: null, pageKey: null, inDesign: null, inSource: null}

const designNodes = (nodes: readonly OverlayNode[]): ReadonlyMap<string, FomNodeView> => {
  const held = new Map<string, FomNodeView>()
  for (const node of nodes) if (node.layer === 'fom') held.set(node.key, node)
  return held
}

export const overlayPlaces: Machine<PlaceAsked, NodePlaces> = (input) => {
  const stated = designNodes(input.nodes).get(input.node)
  if (stated === undefined) return {...NO_PLACES, node: input.node}
  return {
    node: stated.key,
    name: stated.name,
    pageKey: stated.drawnAt,
    inDesign: readDesignPlace(input.design, stated.key),
    inSource: readSourcePlace(stated.sourceKey),
  }
}
