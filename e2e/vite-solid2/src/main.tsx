import App from './App.tsx'
import {render} from '@solidjs/web'

const root = document.getElementById('root')

if (root === null) throw new Error('index.html has no #root element for the Solid 2 host to render into')

render(() => <App />, root)
