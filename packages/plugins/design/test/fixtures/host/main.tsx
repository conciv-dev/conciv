import {render} from 'solid-js/web'
import {Pages} from './pages.js'

const root = document.getElementById('root')
if (root) render(() => <Pages variant={new URLSearchParams(location.search).get('variant') ?? ''} />, root)
