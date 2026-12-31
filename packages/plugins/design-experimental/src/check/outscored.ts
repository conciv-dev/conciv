import type {Ref} from '../model/ref.js'
import type {Ballot, Edge} from '../model/edge.js'

const NOTHING = 0

const OUTSCORES_BY = 1.2

const FITS_THE_BOX = 'geometry'

const SAYS_WHICH_ELEMENT: readonly string[] = ['text', 'label', 'color']

export type Outscored = {
  readonly design: Ref
  readonly page: Ref
  readonly candidate: Ref
  readonly seated: number
  readonly fits: number
  readonly why: string
}

const sayItSeatedOnAnotherElement = (input: {readonly seated: number; readonly fits: number}): string =>
  `the element this design node was seated on agrees with the box the design states it at ${input.seated.toFixed(3)} where another candidate agrees at ${input.fits.toFixed(3)}, and the seated element won on terms that say nothing about which element it is — not on the words it draws or the name it carries — so the seat is the doubt here and every reading taken through it describes an element the design may not state at all: read the candidate before changing anything the readings name`

const readTerm = (ballot: Ballot, term: string): number => ballot.score.terms[term] ?? NOTHING

const readBallots = (edge: Edge): readonly Ballot[] =>
  edge.reason.by === 'vote' || edge.reason.by === 'residue' ? edge.reason.ballots : []

const fitsTheBoxBest = (ballots: readonly Ballot[]): Ballot | undefined =>
  ballots.reduce<Ballot | undefined>((best, ballot) => {
    if (ballot.chosen) return best
    return best === undefined || readTerm(ballot, FITS_THE_BOX) > readTerm(best, FITS_THE_BOX) ? ballot : best
  }, undefined)

export const readOutscored = (edge: Edge): Outscored | null => {
  const ballots = readBallots(edge)
  const chosen = ballots.find((ballot) => ballot.chosen)
  const fitter = fitsTheBoxBest(ballots)
  if (chosen === undefined || fitter === undefined) return null
  const seated = readTerm(chosen, FITS_THE_BOX)
  const fits = readTerm(fitter, FITS_THE_BOX)
  if (fits <= seated * OUTSCORES_BY) return null
  if (SAYS_WHICH_ELEMENT.some((term) => readTerm(chosen, term) > readTerm(fitter, term))) return null
  return {
    design: edge.left,
    page: edge.right,
    candidate: fitter.candidate,
    seated,
    fits,
    why: sayItSeatedOnAnotherElement({seated, fits}),
  }
}
