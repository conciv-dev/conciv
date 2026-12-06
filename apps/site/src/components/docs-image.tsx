import defaultMdxComponents from 'fumadocs-ui/mdx'

const Image = defaultMdxComponents.img

export function DocsImage({name, alt, width, height}: {name: string; alt: string; width: number; height: number}) {
  return (
    <p>
      <Image src={`/images/docs/${name}.png`} alt={alt} width={width} height={height} className="dark:hidden" />
      <Image
        src={`/images/docs/${name}-dark.png`}
        alt={alt}
        width={width}
        height={height}
        className="hidden dark:block"
      />
    </p>
  )
}
