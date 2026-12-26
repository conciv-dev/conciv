const LENGTH = /^(-?\d+(?:\.\d+)?)(px|rem)$/

const ROOT_FONT_SIZE_PX = 16

const PIXELS_PER_UNIT: Readonly<Record<string, number>> = {px: 1, rem: ROOT_FONT_SIZE_PX}

export const readLengthPx = (value: string): number | null => {
  const read = LENGTH.exec(value.trim())
  const amount = read?.[1]
  const unit = read?.[2]
  if (amount === undefined || unit === undefined) return null
  const per = PIXELS_PER_UNIT[unit]
  return per === undefined ? null : Number(amount) * per
}
