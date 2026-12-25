import type {GetFileNodesResponse, SubcanvasNode} from '@figma/rest-api-spec'
import {describe, expect, it} from 'vitest'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'

describe('the Figma schema keeps up with the API Figma publishes', () => {
  it('accepts the document shape the official typings describe, so a field we read cannot drift unnoticed', () => {
    type Ours = ReturnType<typeof FigmaNodesDocumentSchema.parse>
    type OurNode = NonNullable<Ours['nodes'][string]>['document']
    type Accepts<Theirs, Mine> = Theirs extends Mine ? true : false

    const document: Accepts<GetFileNodesResponse['nodes'][string]['document'], OurNode> = true
    const node: Accepts<Pick<SubcanvasNode, 'id' | 'name' | 'type'>, Pick<OurNode, 'id' | 'name' | 'type'>> = true

    expect(document && node).toBe(true)
  })
})
