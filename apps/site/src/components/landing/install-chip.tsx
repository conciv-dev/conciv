import {Link} from '@tanstack/react-router'
import {InitCommand} from './init-command'

export function InstallChip() {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <InitCommand className="bg-secondary pl-3.5 text-[13px]" />
      <Link
        to="/docs/$"
        params={{_splat: 'getting-started'}}
        className="text-[13.5px] font-semibold text-primary hover:underline"
      >
        Getting started →
      </Link>
    </div>
  )
}
