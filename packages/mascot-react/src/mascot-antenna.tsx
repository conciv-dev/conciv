import {MascotLayer} from './mascot-layer.js'
import {type ReactElement, useRef} from 'react'
import type {MascotFollowPartProps} from './mascot-props.js'
import {useIsomorphicLayoutEffect} from './use-layout-effect.js'
import {type ClaimToken, useMascotContext} from './mascot-context.js'

export function MascotAntenna({follow, ...rest}: MascotFollowPartProps): ReactElement {
  const {claimPart} = useMascotContext()
  const token = useRef<ClaimToken>({}).current
  useIsomorphicLayoutEffect(() => claimPart('antenna', token, follow), [claimPart, token, follow])
  return <MascotLayer layer="antenna" {...rest} />
}
