export type Bitmap = {readonly width: number; readonly height: number; readonly data: Uint8Array}

export type Render = {readonly bitmap: Bitmap; readonly scale: number}

export type Mask = {readonly width: number; readonly height: number; readonly differs: Uint8Array}

export type Compare = (page: Bitmap, design: Bitmap) => Mask
