import {Match, Switch} from 'solid-js'
import logoMark from './100-1684.png'

function LogoTile(props: {readonly glow: boolean}) {
  return (
    <main style={{margin: 0, padding: 0, background: '#1a1a1a'}} data-conciv-key="lTmNaA">
      <div
        style={{
          display: 'grid',
          'place-items': 'center',
          width: '50.23px',
          height: '50px',
          'border-radius': '7px',
          background: '#9eff00',
          'box-shadow': props.glow ? 'inset 0 0 14px 6px rgba(255, 255, 255, 0.5)' : 'none',
        }}
        data-conciv-key="lTtLeA"
      >
        <img src={logoMark} alt="" style={{width: '26.67px', height: '30px'}} data-conciv-key="lTiMgA" />
      </div>
    </main>
  )
}

export function Pages(props: {readonly variant: string}) {
  return (
    <Switch>
      <Match when={props.variant === 'logo-tile'}>
        <LogoTile glow />
      </Match>
      <Match when={props.variant === 'logo-tile-flat'}>
        <LogoTile glow={false} />
      </Match>
    </Switch>
  )
}
