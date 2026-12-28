const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

let lastTime = 0
let lastRandom: Uint8Array | null = null

interface CryptoLike {
  getRandomValues?: (array: Uint8Array) => Uint8Array
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  const cryptoObj = (globalThis as { crypto?: CryptoLike }).crypto
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes)
    return bytes
  }
  for (let i = 0; i < length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256)
  }
  return bytes
}

function incrementRandom(bytes: Uint8Array): Uint8Array {
  const next = new Uint8Array(bytes)
  for (let i = next.length - 1; i >= 0; i -= 1) {
    if (next[i] < 255) {
      next[i] += 1
      return next
    }
    next[i] = 0
  }
  return next
}

function encodeTime(timeMs: number): string {
  let value = Math.max(0, Math.floor(timeMs))
  let out = ''
  for (let i = 0; i < 10; i += 1) {
    out = CROCKFORD_BASE32[value % 32] + out
    value = Math.floor(value / 32)
  }
  return out
}

function encodeRandom(bytes: Uint8Array): string {
  let out = ''
  let bitBuffer = 0
  let bitCount = 0
  for (let i = 0; i < bytes.length; i += 1) {
    bitBuffer = (bitBuffer << 8) | bytes[i]
    bitCount += 8
    while (bitCount >= 5) {
      bitCount -= 5
      out += CROCKFORD_BASE32[(bitBuffer >> bitCount) & 31]
    }
  }
  return out.slice(0, 16)
}

/**
 * Generate a 26-character monotonic ULID (time-sortable, URL-safe, collision-resistant).
 */
export function generateUlid(now = Date.now()): string {
  if (now === lastTime && lastRandom) {
    lastRandom = incrementRandom(lastRandom)
  } else {
    lastTime = now
    lastRandom = randomBytes(10)
  }
  return encodeTime(now) + encodeRandom(lastRandom)
}
