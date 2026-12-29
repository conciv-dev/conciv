import type {AnatomyPart} from '@zag-js/anatomy'

export type DescribedAnatomy = {readonly name: string; readonly selector: string}

export function describeAnatomy(parts: Record<string, AnatomyPart>): DescribedAnatomy {
  const list = Object.values(parts)
  return {
    name: list[0]?.attrs['data-scope'] ?? '',
    selector: list.map((part) => part.selector).join(', '),
  }
}

export function readAnatomy(machine: {
  readonly anatomy: {build: () => Record<string, AnatomyPart>}
  readonly described?: DescribedAnatomy
}): DescribedAnatomy {
  return machine.described ?? describeAnatomy(machine.anatomy.build())
}
