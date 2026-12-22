import {describe, expect, it} from 'vitest'
import {evaluateFomAtWidth} from '../../src/figma/fom-at-width.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {CORPUS_PAGES, loadDesignTree} from '../utils/corpus/corpus.js'

describe('a re-layout is trusted at the width the design was drawn at', () => {
  const SAME = 1

  const OUTSIDE = 0.5

  const NONE = 0

  const DESIGNS = [...new Set(CORPUS_PAGES.map((one) => one.design))]

  const drawnOutside = (child: FomNode, parent: FomNode): boolean =>
    child.box.x < parent.box.x - OUTSIDE ||
    child.box.y < parent.box.y - OUTSIDE ||
    child.box.x + child.box.w > parent.box.x + parent.box.w + OUTSIDE ||
    child.box.y + child.box.h > parent.box.y + parent.box.h + OUTSIDE

  const arrangesAnythingOutsideItself = (node: FomNode): boolean =>
    node.children.some(
      (child) => (node.autoLayout !== null && drawnOutside(child, node)) || arrangesAnythingOutsideItself(child),
    )

  const indexed = (node: FomNode, at: string, into: Map<string, FomNode>): void => {
    into.set(at, node)
    node.children.forEach((child, index) => indexed(child, `${at}/${String(index)}`, into))
  }

  const farthestMove = (design: Tree<FomNode>, laid: Tree<FomNode>): number => {
    const drawn = new Map<string, FomNode>()
    const placed = new Map<string, FomNode>()
    indexed(design.root, '', drawn)
    indexed(laid.root, '', placed)
    let farthest = NONE
    for (const [path, node] of drawn) {
      const other = placed.get(path)
      if (other === undefined) continue
      farthest = Math.max(
        farthest,
        Math.abs(node.box.x - other.box.x),
        Math.abs(node.box.y - other.box.y),
        Math.abs(node.box.w - other.box.w),
        Math.abs(node.box.h - other.box.h),
      )
    }
    return farthest
  }

  it('places every node of every recorded design back where it was drawn, and moves the designs that arrange a child outside the frame arranging it', async () => {
    const read = await Promise.all(
      DESIGNS.map(async (design) => {
        const tree = await loadDesignTree(design)
        const laid = evaluateFomAtWidth({tree, width: Math.round(tree.root.box.w)})
        return {
          design,
          absolutely: arrangesAnythingOutsideItself(tree.root),
          farthest: farthestMove(tree, laid.tree),
        }
      }),
    )

    const inFlow = read.filter((one) => !one.absolutely)

    expect(
      inFlow.length,
      'every recorded design arranges something outside itself, so nothing here proves the re-layout',
    ).toBeGreaterThan(SAME)
    expect(
      inFlow.filter((one) => one.farthest > SAME).map((one) => `${one.design} moved a node ${String(one.farthest)}px`),
      'a design whose every child is drawn inside the frame arranging it must come back from the re-layout exactly as it was drawn',
    ).toEqual([])
  })
})
