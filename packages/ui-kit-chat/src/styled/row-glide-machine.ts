export type GlideState<Row> =
  | {readonly type: 'hidden'}
  | {readonly type: 'shown'; readonly row: Row}
  | {readonly type: 'dimmed'; readonly row: Row}

export type GlideEvent<Row> =
  | {readonly type: 'row-entered'; readonly row: Row; readonly moved: boolean}
  | {readonly type: 'gap-entered'}
  | {readonly type: 'plain-line-entered'}
  | {readonly type: 'area-left'}
  | {readonly type: 'focus-entered'; readonly row: Row | undefined}
  | {readonly type: 'focus-left'; readonly hovered: boolean}
  | {readonly type: 'row-gone'}
  | {readonly type: 'layout-changed'}

export type GlideEffect<Row> =
  | {readonly type: 'place'; readonly row: Row; readonly glide: boolean}
  | {readonly type: 'show'}
  | {readonly type: 'dim'}
  | {readonly type: 'hide'}
  | {readonly type: 'follow-layout'; readonly on: boolean}

type GlideTransition<Row> = {readonly state: GlideState<Row>; readonly effects: readonly GlideEffect<Row>[]}

function stay<Row>(state: GlideState<Row>): GlideTransition<Row> {
  return {state, effects: []}
}

function enter<Row>(state: GlideState<Row>, row: Row, glide: boolean): GlideTransition<Row> {
  const shown: GlideState<Row> = {type: 'shown', row}
  if (state.type === 'hidden')
    return {
      state: shown,
      effects: [{type: 'place', row, glide: false}, {type: 'show'}, {type: 'follow-layout', on: true}],
    }
  if (state.row !== row) {
    const effects: GlideEffect<Row>[] = [{type: 'place', row, glide}]
    return {state: shown, effects: state.type === 'dimmed' ? [...effects, {type: 'show'}] : effects}
  }
  if (state.type === 'dimmed') return {state: shown, effects: [{type: 'show'}]}
  return stay(state)
}

function leave<Row>(state: GlideState<Row>): GlideTransition<Row> {
  if (state.type === 'hidden') return stay(state)
  return {state: {type: 'hidden'}, effects: [{type: 'hide'}, {type: 'follow-layout', on: false}]}
}

export function transitionGlide<Row>(state: GlideState<Row>, event: GlideEvent<Row>): GlideTransition<Row> {
  if (event.type === 'row-entered') return enter(state, event.row, event.moved)
  if (event.type === 'focus-entered') return event.row === undefined ? leave(state) : enter(state, event.row, true)
  if (event.type === 'area-left' || event.type === 'row-gone') return leave(state)
  if (event.type === 'focus-left') return event.hovered ? stay(state) : leave(state)
  if (state.type === 'hidden') return stay(state)
  if (event.type === 'plain-line-entered')
    return state.type === 'shown' ? {state: {type: 'dimmed', row: state.row}, effects: [{type: 'dim'}]} : stay(state)
  if (event.type === 'layout-changed') return {state, effects: [{type: 'place', row: state.row, glide: false}]}
  return stay(state)
}
