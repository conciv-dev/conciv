import type {Skin} from './skin-contract.js'

const MONO = "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"

export const terminalSkin: Skin = {
  name: 'terminal',
  label: 'Terminal',
  description:
    'A monospace-forward look: warm paper on light, near-black on dark, phosphor-green accent, squared corners and flat elevation.',
  pairs: {
    'chat-canvas': {light: '#fbfaf6', dark: '#070908'},
    'chat-surface': {light: '#f4f2ec', dark: '#0e1110'},
    'chat-raised': {light: 'rgba(244, 242, 236, 0.97)', dark: 'rgba(14, 17, 16, 0.97)'},
    'chat-sunken': {light: 'rgba(20, 24, 22, 0.06)', dark: 'rgba(0, 0, 0, 0.45)'},
    'chat-backdrop': {light: 'oklch(0 0 0 / 0.66)', dark: 'oklch(0 0 0 / 0.66)'},
    'chat-text': {light: '#1b201d', dark: '#cfd6d0'},
    'chat-text-secondary': {light: '#4c554f', dark: '#98a39b'},
    'chat-text-muted': {light: '#59635c', dark: '#86918a'},
    'chat-accent': {light: '#0f7a4a', dark: '#5fd39a'},
    'chat-danger': {light: '#b02a1f', dark: '#e0796a'},
    'chat-success': {light: '#0f7a4a', dark: '#5fd39a'},
    'chat-warn': {light: '#8a6300', dark: '#d4ac52'},
    'chat-on-color': {light: '#ffffff', dark: '#04120b'},
    'chat-syntax-function': {light: '#725300', dark: '#d4c27a'},
    'chat-syntax-constant': {light: '#1f5f6b', dark: '#8fc6c0'},
  },
  scalars: {
    'chat-space': '0.235rem',
  },
  theme: {
    'radius-xs': '0px',
    'radius-sm': '2px',
    'radius-md': '0px',
    'radius-lg': '2px',
    'radius-xl': '3px',
    'radius-pill': '2px',
    'font-sans': MONO,
    'font-mono': MONO,
    'font-display': MONO,
    'ease-out': 'cubic-bezier(0.2, 0, 0, 1)',
    'ease-in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
    'ease-expo': 'cubic-bezier(0.12, 0.9, 0.1, 1)',
    'shadow-sm': '0 1px 2px light-dark(rgba(20, 24, 22, 0.28), rgba(0, 0, 0, 0.7))',
    'shadow-lg': '0 10px 30px light-dark(rgba(20, 24, 22, 0.24), rgba(0, 0, 0, 0.72))',
  },
}
