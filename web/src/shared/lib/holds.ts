export function createHolds(onChange: (busy: boolean) => void) {
  let count = 0
  let generation = 0
  return {
    count: () => count,
    hold: () => {
      const mine = generation
      count += 1
      onChange(true)
      let held = true
      return () => {
        if (!held || mine !== generation) return
        held = false
        count = Math.max(0, count - 1)
        onChange(count > 0)
      }
    },
    reset: () => {
      generation += 1
      count = 0
      onChange(false)
    },
  }
}
