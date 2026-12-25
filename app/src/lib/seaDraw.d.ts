export type Sea = { draw: (t: number) => void; play: (on: boolean) => void; stop: () => void; colours: (seven: string[], atOnce?: boolean) => void; faces: (pictures: string[]) => void };
export function startSea(canvas: HTMLCanvasElement, look: 'sea' | 'silk', light: boolean, onFirst?: () => void, onColours?: (seven: string[]) => void): Sea | null;
