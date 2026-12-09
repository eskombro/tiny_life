/** A fresh random seed for a new world. Randomness is fine here: this is the UI, not the engine (D3). */
export const randomSeed = () => Math.floor(Math.random() * 1_000_000)
