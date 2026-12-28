import {createSignal, createStore, For, Show} from 'solid-js'

type PanelRow = {id: string; label: string}

function Row(props: {row: PanelRow}) {
  return <li data-testid={`row-${props.row.id}`}>{props.row.label}</li>
}

function RowList(props: {rows: readonly PanelRow[]}) {
  return (
    <ul>
      <For each={props.rows}>{(row) => <Row row={row} />}</For>
    </ul>
  )
}

function Banner(props: {announcing: boolean}) {
  return (
    <Show when={props.announcing}>
      <p>a row was added</p>
    </Show>
  )
}

function Panel() {
  const [title] = createSignal('Rows')
  const [state, setState] = createStore<{rows: PanelRow[]}>({
    rows: [
      {id: 'a', label: 'first row'},
      {id: 'b', label: 'second row'},
      {id: 'c', label: 'third row'},
    ],
  })
  const addRow = () =>
    setState((draft) => {
      const position = draft.rows.length + 1
      draft.rows.push({id: `added-${position}`, label: `row ${position}`})
    })

  return (
    <section data-testid="panel">
      <h1 data-testid="title">{title()}</h1>
      <button type="button" data-testid="add" onClick={addRow}>
        Add a row
      </button>
      <RowList rows={state.rows} />
    </section>
  )
}

function App() {
  const [count, setCount] = createSignal(0)

  return (
    <main>
      <button type="button" data-testid="counter" onClick={() => setCount((value) => value + 1)}>
        Count is {count()}
      </button>
      <Panel />
      <Banner announcing={false} />
    </main>
  )
}

export default App
