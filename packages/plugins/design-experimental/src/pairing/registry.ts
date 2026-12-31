import {greedySolver} from './greedy.js'
import {edgeCoverStage} from './cover.js'
import {treePairing} from './tree-match.js'
import {assignmentSolver} from './solver.js'
import {measuredPairing} from './measured.js'
import {CARRIED_SPINE, EXACT_LABEL, SCORED_LABEL} from './pair.js'
import {namePairing, scoredPairing, spinePairing} from './joins.js'
import {KEPT_TEXT, TEXT_STRATEGIES, type TextStrategy} from './text.js'
import {iouNearness, measureNearness, modalOffset, votedOffset} from './geometry.js'
import {type Completion, makeStrategies, type Stage, type Strategies, type Strategy} from './strategies.js'

const FLAT_ASSIGNMENT = 'flat-assignment'

export const GUMTREE = 'gumtree'

export const MODAL_OFFSET = 'modal-centre-offset'

export const VOTED_OFFSET = 'voted-centre-offset'

const HOUGH =
  'Ballard, Generalizing the Hough transform to detect arbitrary shapes, Pattern Recognition 13(2):111-122 (1981); Zitova and Flusser, Image registration methods: a survey, Image and Vision Computing 21(11):977-1000 (2003)'

const modalCentreOffset: Stage<'nearness'> = {
  slot: 'nearness',
  name: MODAL_OFFSET,
  does: 'bins the centre offset of every candidate pair and shifts the frame by the mean of the fullest bin, however thin that bin is',
  cites: HOUGH,
  use: modalOffset,
}

const votedCentreOffset: Stage<'nearness'> = {
  slot: 'nearness',
  name: VOTED_OFFSET,
  does: 'votes the same way and shifts only when the fullest bin holds enough pairs and beats the runner up, and otherwise leaves the frame where the page put it',
  cites: `${HOUGH}; Lowe, Distinctive image features from scale-invariant keypoints, IJCV 60(2):91-110 (2004), section 7.1`,
  use: votedOffset,
}

const edgeCover: Completion<'assignment'> = {slot: 'assignment', ...edgeCoverStage}

const TEXT_READERS: Readonly<Record<TextStrategy, Strategy<'text'>>> = {
  blind: {
    slot: 'text',
    name: 'blind',
    does: 'drops the text and the label term both, so no content reaches the assignment cost',
    cites: null,
    use: 'blind',
  },
  dice: {
    slot: 'text',
    name: 'dice',
    does: 'scores the bigram overlap of the two strings and feeds it straight into the cost',
    cites: 'Dice, Measures of the amount of ecologic association between species, Ecology 26(3):297-302 (1945)',
    use: 'dice',
  },
  none: {
    slot: 'text',
    name: 'none',
    does: 'takes the text term out and leaves the label term, so content reaches the cost through the layer name alone',
    cites: null,
    use: 'none',
  },
  levels: {
    slot: 'text',
    name: 'levels',
    does: 'three agreement levels, agree, disagree and missing, each weighted by what the page measures for it',
    cites:
      'Fellegi and Sunter, A Theory for Record Linkage, JASA 64(328):1183-1210 (1969); Winkler, Near Automatic Weight Computation in the Fellegi-Sunter Model (1989)',
    use: 'levels',
  },
  frequency: {
    slot: 'text',
    name: 'frequency',
    does: 'weights an agreement by how rare the agreeing string is on this page, scaled by the page typical weight',
    cites:
      'Winkler, Near Automatic Weight Computation in the Fellegi-Sunter Model of Record Linkage, eqs 3.1a and 3.1b (1989)',
    use: 'frequency',
  },
}

const keptFirst = (
  readers: Readonly<Record<TextStrategy, Strategy<'text'>>>,
  kept: TextStrategy,
): readonly [Strategy<'text'>, ...(readonly Strategy<'text'>[])] => [
  readers[kept],
  ...TEXT_STRATEGIES.filter((name) => name !== kept).map((name) => readers[name]),
]

export const designStrategies = (): Strategies =>
  makeStrategies({
    staged: {nearness: [modalCentreOffset, votedCentreOffset], assignment: [], text: [], structure: [], naming: []},
    completions: {nearness: [], assignment: [edgeCover], text: [], structure: [], naming: []},
    before: {
      nearness: [{how: 'before', stage: modalCentreOffset}],
      assignment: [{how: 'after', completion: edgeCover}],
      text: [],
      structure: [],
      naming: [],
    },
    registered: {
      nearness: [
        {
          slot: 'nearness',
          name: 'normalized-gaussian-wasserstein',
          does: 'reads two boxes as Gaussians and scores their Wasserstein distance, so a miss on a small box costs what a miss on a large one does',
          cites:
            'Wang, Xu, Yang and Yu, A Normalized Gaussian Wasserstein Distance for Tiny Object Detection, arXiv:2110.13389 (2021)',
          use: measureNearness,
        },
        {
          slot: 'nearness',
          name: 'intersection-over-union',
          does: 'scores the shared area over the joined area, which says nothing at all once two boxes stop meeting',
          cites:
            'Jaccard, Étude comparative de la distribution florale (1901); Everingham, Van Gool, Williams, Winn and Zisserman, The PASCAL Visual Object Classes Challenge, IJCV 88(2):303-338 (2010)',
          use: iouNearness,
        },
      ],
      assignment: [
        {
          slot: 'assignment',
          name: 'jonker-volgenant',
          does: 'minimizes the cost of each connected block, including refusals, and breaks ties in favor of more one-to-one pairs',
          cites:
            'Jonker and Volgenant, A shortest augmenting path algorithm for dense and sparse linear assignment problems, Computing 38(4):325-340 (1987)',
          use: assignmentSolver,
        },
        {
          slot: 'assignment',
          name: 'greedy-nearest-first',
          does: 'takes the highest-scoring pair still free, over and over, which is the baseline an optimal solver has to beat',
          cites: null,
          use: greedySolver,
        },
      ],
      text: keptFirst(TEXT_READERS, KEPT_TEXT),
      structure: [
        {
          slot: 'structure',
          name: FLAT_ASSIGNMENT,
          does: 'scores every candidate pair on geometry, text and what settled below it, solves the whole page as one assignment, grounds that solve once more on the seats the grounding itself moved so that a node is read against the element its own parent settled on rather than the element a blind solve guessed for it, which is what keeps a chain of design nodes on the elements that draw them where the page nests one element deeper than the design states, and refuses a pair its runner-up does not separate from, reading that runner-up over the page objects that differ from the element it chose — an ancestor or a descendant of that element is another reading of the same object and never a second answer; it reports the gap in population standard deviations of all scores for that node as eccentricity, without applying a cutoff; then reads the surviving pairs against each other, outward from the design root, and refuses the pair whose page node is no part of the page object the nearest design node above it settled on, which is the one agreement a page that reflows still owes its design, no length among them',
          cites:
            'Lowe, Distinctive image features from scale-invariant keypoints, IJCV 60(2):91-110 (2004), sections 7.1 and 7.3; Fischler and Bolles, Random Sample Consensus, CACM 24(6):381-395 (1981); Narayanan and Shmatikov, De-anonymizing Social Networks, IEEE S&P (2009), eccentricity',
          use: measuredPairing,
        },
        {
          slot: 'structure',
          name: GUMTREE,
          does: 'descends the two trees top down for identical subtrees, then grows the rest bottom up by the dice of what already matched below',
          cites:
            'Falleri, Morandat, Blanc, Martinez and Monperrus, Fine-grained and accurate source code differencing, ASE 2014:313-324',
          use: treePairing,
        },
      ],
      naming: [
        {
          slot: 'naming',
          name: CARRIED_SPINE,
          does: 'carries the stamped identity spine from the design node the page solve paired, through the component that rendered its element, onto the call site that authored it, bounded by the weakest hop it passed through, and scores a layer name only where no page node was paired to carry anything',
          cites: null,
          use: spinePairing,
        },
        {
          slot: 'naming',
          name: SCORED_LABEL,
          does: 'scores the bigram overlap of the design layer name against the component name, the stem of the file it is authored in and the props its call sites pass, then solves the page as one assignment and refuses a pair it cannot separate from the runner up',
          cites:
            'Dice, Measures of the amount of ecologic association between species, Ecology 26(3):297-302 (1945); Jonker and Volgenant, A shortest augmenting path algorithm for dense and sparse linear assignment problems, Computing 38(4):325-340 (1987)',
          use: scoredPairing,
        },
        {
          slot: 'naming',
          name: EXACT_LABEL,
          does: 'pairs a design layer with the one component carrying the identical name and refuses everything else, which is the honest baseline a scored matcher has to beat',
          cites: null,
          use: namePairing,
        },
      ],
    },
  })
