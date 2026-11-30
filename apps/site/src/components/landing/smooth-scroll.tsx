import {ReactLenis, useLenis} from 'lenis/react'
import {useReducedMotion} from 'motion/react'
import {useState, type ReactNode} from 'react'

const isFirefox = () => typeof navigator === 'object' && navigator.userAgent.includes('Firefox')

export function SmoothScroll({children}: {children: ReactNode}) {
  const reduced = useReducedMotion()
  const [nativeWheel] = useState(isFirefox)
  return (
    <ReactLenis root options={{autoRaf: true, smoothWheel: reduced !== true && !nativeWheel}}>
      {children}
    </ReactLenis>
  )
}

export function useSmoothAnchor() {
  const lenis = useLenis()
  return (hash: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!lenis) return
    const target = document.getElementById(hash.replace(/^#/, ''))
    if (!target) return
    event.preventDefault()
    lenis.scrollTo(target, {offset: -24})
  }
}
