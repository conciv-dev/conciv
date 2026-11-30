import type {MutationStatus} from '@tanstack/react-query'
import {Check, Copy, Download, TriangleAlert} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {brandAssetUrl} from '@/lib/brand-assets'
import {useCopy} from '@/lib/use-copy'
import {siteErrors} from '@conciv/errors'

const COPY_ICON: Record<MutationStatus, typeof Copy> = {
  idle: Copy,
  pending: Copy,
  success: Check,
  error: TriangleAlert,
}

const COPY_LABEL: Record<MutationStatus, string> = {
  idle: 'Copy SVG',
  pending: 'Copy SVG',
  success: 'Copied',
  error: 'Copy failed',
}

async function readSvgSource(path: string): Promise<string> {
  const response = await fetch(brandAssetUrl(path))
  if (!response.ok) throw siteErrors.SVG_NOT_LOADED({httpStatus: response.status})
  return response.text()
}

export function CopySvgButton({path}: {path: string}) {
  const {copy, status} = useCopy()
  const Icon = COPY_ICON[status]
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={status === 'pending'}
      onClick={() => copy(readSvgSource(path))}
    >
      <Icon data-icon="inline-start" />
      {COPY_LABEL[status]}
    </Button>
  )
}

export function DownloadButton({path, label, accessibleName}: {path: string; label: string; accessibleName: string}) {
  return (
    <Button asChild variant="outline" size="sm">
      <a href={brandAssetUrl(path)} download aria-label={accessibleName}>
        <Download data-icon="inline-start" />
        {label}
      </a>
    </Button>
  )
}
