let open = (): void => undefined

export const mounted = new Promise<void>((resolve) => {
  open = resolve
})

export const markMounted = (): void => open()
