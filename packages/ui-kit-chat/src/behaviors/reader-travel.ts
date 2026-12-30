import {createStore} from 'solid-js/store'

export type ReaderScroll = {
  readonly travel: number
  readonly direction: 'forward' | 'backward' | null
  readonly scrolling: boolean
}

export type ReaderTravel = {
  readonly report: () => ReaderScroll
  readonly moved: (offset: number, counts: boolean) => void
  readonly settled: () => void
  readonly follows: (offset: number) => void
}

export function createReaderTravel(): ReaderTravel {
  const [reader, setReader] = createStore<ReaderScroll>({travel: 0, direction: null, scrolling: false})
  const seen = {offset: 0}
  return {
    report: () => reader,
    moved: (offset, counts) => {
      const step = offset - seen.offset
      seen.offset = offset
      if (step === 0 || !counts) return
      setReader({travel: reader.travel + step, direction: step > 0 ? 'forward' : 'backward', scrolling: true})
    },
    settled: () => setReader({scrolling: false}),
    follows: (offset) => {
      seen.offset = offset
    },
  }
}
