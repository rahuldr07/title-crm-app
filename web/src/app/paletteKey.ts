export const isPaletteKey = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k'

export const onApple = (platform: string) => /mac|iphone|ipad|ipod/i.test(platform)
