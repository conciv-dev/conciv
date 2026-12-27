export const TITLEBAR_FADE = '[opacity:max(0,calc(1_-_2_*_var(--fold,0)))]'

export const TITLEBAR_BUTTON = 'size-[clamp(24px,6.5cqi,32px)] leading-[clamp(16px,4.4cqi,20px)] icon-lg'

const TITLEBAR_BAR_SLOT = 'size-[clamp(22px,7cqi,28px)]'

export const TITLEBAR_BAR_ICON = `${TITLEBAR_BAR_SLOT} leading-[clamp(14px,4cqi,16px)] icon-xl`

export const TITLEBAR_DOT = `${TITLEBAR_BAR_SLOT} [&>span]:size-[round(0.7lh,1px)]`
