// Graphics tiers. Each one trades image quality for frame time; Auto picks one
// from the device and the adaptive resolution handles the rest at run time.
export const TIERS = {
  low: {
    dpr: 1,
    maxW: 1152,
    maxH: 648,
    shadows: false,
    shadowSize: 512,
    lights: 3,
    bloom: 3,
    bloomStart: 2,
    motes: 600,
    volumetric: 2,
    aberration: false,
    camcorder: false,
    clutter: 0.45,
  },
  medium: {
    dpr: 1.25,
    maxW: 1600,
    maxH: 900,
    shadows: true,
    shadowSize: 512,
    lights: 4,
    bloom: 4,
    bloomStart: 1,
    motes: 1500,
    volumetric: 3,
    aberration: true,
    camcorder: true,
    clutter: 0.75,
  },
  high: {
    dpr: 1.5,
    maxW: 1920,
    maxH: 1080,
    shadows: true,
    shadowSize: 1024,
    lights: 5,
    bloom: 5,
    bloomStart: 1,
    motes: 2800,
    volumetric: 5,
    aberration: true,
    camcorder: true,
    clutter: 1,
  },
  ultra: {
    dpr: 2,
    maxW: 2560,
    maxH: 1440,
    shadows: true,
    shadowSize: 2048,
    lights: 5,
    bloom: 6,
    bloomStart: 1,
    motes: 4800,
    volumetric: 5,
    aberration: true,
    camcorder: true,
    soft: true,
    clutter: 1,
  },
}
export const TIER_NAMES = ['low', 'medium', 'high', 'ultra']
export const touch =
  typeof matchMedia === 'function' &&
  (matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))
export function autoTier() {
  if (touch) return 'low'
  const cores = navigator.hardwareConcurrency || 4,
    memory = navigator.deviceMemory || 8
  if (cores <= 4 || memory <= 4) return 'medium'
  return 'high'
}
export const tierOf = (prefs) => TIERS[prefs.quality === 'auto' || !TIERS[prefs.quality] ? autoTier() : prefs.quality]
