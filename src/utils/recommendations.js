const BASELINE_COMFORT_F = 68
const WARMTH_SHIFT_F = 8

const WARDROBE_CATEGORIES = new Set(['top', 'bottom', 'outerwear', 'shoes', 'accessory'])
const WARDROBE_WARMTH = new Set(['light', 'medium', 'heavy'])
const WARDROBE_STYLES = new Set(['casual', 'formal', 'athletic', 'versatile'])

const SLOT_WARMTH = {
  freezing: {
    outerwear: ['heavy'],
    top: ['heavy', 'medium'],
    bottom: ['heavy', 'medium'],
    shoes: ['heavy', 'medium'],
    accessory: ['heavy', 'medium'],
  },
  cold: {
    outerwear: ['medium', 'heavy'],
    top: ['medium', 'heavy'],
    bottom: ['medium', 'heavy'],
    shoes: ['medium', 'heavy', 'light'],
    accessory: ['medium', 'heavy'],
  },
  cool: {
    outerwear: ['light', 'medium'],
    top: ['light', 'medium'],
    bottom: ['light', 'medium'],
    shoes: ['light', 'medium'],
    accessory: ['light', 'medium'],
  },
  mild: {
    outerwear: [],
    top: ['light'],
    bottom: ['light', 'medium'],
    shoes: ['light', 'medium'],
    accessory: ['light'],
  },
  hot: {
    outerwear: [],
    top: ['light'],
    bottom: ['light'],
    shoes: ['light'],
    accessory: ['light'],
  },
}

const RAIN_WARMTH = {
  freezing: {
    outerwear: ['heavy'],
    accessory: ['light', 'medium', 'heavy'],
    top: ['heavy', 'medium'],
  },
  cold: {
    outerwear: ['medium', 'heavy'],
    accessory: ['light', 'medium', 'heavy'],
    top: ['medium', 'heavy'],
  },
  cool: {
    outerwear: ['light', 'medium'],
    accessory: ['light', 'medium'],
    top: ['light', 'medium'],
  },
  mild: {
    outerwear: ['light', 'medium'],
    accessory: ['light', 'medium'],
    top: ['light'],
  },
  hot: {
    outerwear: ['light'],
    accessory: ['light'],
    top: ['light'],
  },
}

function adjustedFeelsLike(apparentTemperature, preferences) {
  let feelsLike = apparentTemperature
  if (!preferences) return feelsLike

  const comfort = preferences.comfortTemperature
  if (typeof comfort === 'number' && Number.isFinite(comfort)) {
    feelsLike -= comfort - BASELINE_COMFORT_F
  }

  if (preferences.warmthPreference === 'warmer') {
    feelsLike -= WARMTH_SHIFT_F
  } else if (preferences.warmthPreference === 'cooler') {
    feelsLike += WARMTH_SHIFT_F
  }

  return feelsLike
}

function warmthBand(feelsLike) {
  if (feelsLike < 40) return 'freezing'
  if (feelsLike <= 54) return 'cold'
  if (feelsLike <= 69) return 'cool'
  if (feelsLike <= 84) return 'mild'
  return 'hot'
}

function standardClothingLine(band) {
  if (band === 'freezing') return 'Wear a heavy coat, warm layers, and gloves.'
  if (band === 'cold') return 'Wear a jacket or sweater.'
  if (band === 'cool') return 'Wear a light jacket or long sleeves.'
  if (band === 'mild') return 'Wear light, breathable clothing.'
  return 'Wear very light clothing and bring extra water.'
}

function standardStyleLine(preferences) {
  if (preferences?.clothingStyle === 'casual') {
    return 'Choose casual pieces such as jeans, a t-shirt, or a hoodie.'
  }
  if (preferences?.clothingStyle === 'formal') {
    return 'Choose formal pieces such as a blazer, dress shirt, or tailored trousers.'
  }
  if (preferences?.clothingStyle === 'athletic') {
    return 'Choose athletic pieces such as moisture-wicking layers and sneakers.'
  }
  return null
}

function standardItems(destination, preferences, band, rainNeeded) {
  const items = [standardClothingLine(band)]
  if (rainNeeded) items.push('Bring an umbrella or rain jacket.')
  if (destination.uvIndexMax >= 6) items.push('Bring sunscreen and sunglasses.')
  if (destination.windSpeed >= 20) items.push('Bring a windbreaker.')
  const styleLine = standardStyleLine(preferences)
  if (styleLine) items.push(styleLine)
  return items
}

function weatherContext(currentData, destinationData, preferences) {
  const current = currentData.weather
  const destination = destinationData.weather
  const feelsLike = adjustedFeelsLike(destination.apparentTemperature, preferences)
  const tempDifference = destination.apparentTemperature - current.apparentTemperature
  let comparison = null
  if (tempDifference >= 10) {
    comparison =
      'Your destination feels at least 10°F warmer than your current location.'
  } else if (tempDifference <= -10) {
    comparison =
      'Your destination feels at least 10°F colder than your current location.'
  }

  return {
    destination,
    band: warmthBand(feelsLike),
    rainNeeded:
      destination.precipitationProbabilityMax >= (preferences?.rainProtection ? 1 : 40),
    comparison,
  }
}

function savedStyle(preferences) {
  const style = preferences?.clothingStyle
  if (style === 'casual' || style === 'formal' || style === 'athletic') return style
  return null
}

function isUsableWardrobeItem(item) {
  if (!item || typeof item !== 'object') return false
  if (typeof item.name !== 'string' || item.name.trim() === '') return false
  if (!WARDROBE_CATEGORIES.has(item.category)) return false
  if (!WARDROBE_WARMTH.has(item.warmthLevel)) return false
  if (typeof item.rainProtection !== 'boolean') return false
  if (!WARDROBE_STYLES.has(item.clothingStyle)) return false
  return true
}

function normalizeWardrobe(wardrobe) {
  if (!Array.isArray(wardrobe)) return []

  const items = []
  wardrobe.forEach((item, index) => {
    if (!isUsableWardrobeItem(item)) return
    items.push({
      key: item.id == null || item.id === '' ? `local-${index}` : String(item.id),
      name: item.name.trim(),
      category: item.category,
      warmthLevel: item.warmthLevel,
      rainProtection: item.rainProtection,
      clothingStyle: item.clothingStyle,
    })
  })
  return items
}

function styleMatches(item, style) {
  if (!style) return true
  return item.clothingStyle === style || item.clothingStyle === 'versatile'
}

function pickSlot(items, used, category, warmthOrder, style, rainOnly = false) {
  if (!warmthOrder || warmthOrder.length === 0) return null

  let best = null
  let bestRank = Number.POSITIVE_INFINITY
  for (const item of items) {
    if (used.has(item.key)) continue
    if (item.category !== category) continue
    if (rainOnly && !item.rainProtection) continue
    if (!styleMatches(item, style)) continue
    const rank = warmthOrder.indexOf(item.warmthLevel)
    if (rank === -1 || rank >= bestRank) continue
    best = item
    bestRank = rank
  }
  return best
}

function pickRainItem(items, used, band, style) {
  const warmth = RAIN_WARMTH[band]
  for (const category of ['outerwear', 'accessory', 'top']) {
    const found = pickSlot(items, used, category, warmth[category], style, true)
    if (found) return found
  }
  return null
}

function clothingRole(item, band) {
  if (item.category === 'outerwear') return 'layer'
  if (item.category === 'top' && band !== 'mild' && band !== 'hot') return 'layer'
  if (item.category === 'bottom' && (band === 'freezing' || band === 'cold')) return 'layer'
  if (item.category === 'accessory' && (band === 'freezing' || band === 'cold')) return 'layer'
  return 'wear'
}

function wardrobeLine(item, role) {
  if (role === 'rain') {
    return `From your wardrobe, bring your ${item.name} for rain.`
  }
  if (role === 'layer') {
    return `From your wardrobe, wear your ${item.name} as a layer.`
  }
  return `From your wardrobe, wear your ${item.name}.`
}

function coversStyle(item) {
  return Boolean(item && ['outerwear', 'top', 'bottom'].includes(item.category))
}

function recommendFromWardrobe(context, preferences, wardrobe) {
  const { destination, band, rainNeeded, comparison } = context
  const style = savedStyle(preferences)
  const used = new Set()
  const slots = SLOT_WARMTH[band]
  const rainItem = rainNeeded ? pickRainItem(wardrobe, used, band, style) : null
  if (rainItem) used.add(rainItem.key)

  const outerwearItem = pickSlot(wardrobe, used, 'outerwear', slots.outerwear, style)
  if (outerwearItem) used.add(outerwearItem.key)
  const topItem = pickSlot(wardrobe, used, 'top', slots.top, style)
  if (topItem) used.add(topItem.key)
  const bottomItem = pickSlot(wardrobe, used, 'bottom', slots.bottom, style)
  if (bottomItem) used.add(bottomItem.key)
  const shoesItem = pickSlot(wardrobe, used, 'shoes', slots.shoes, style)
  if (shoesItem) used.add(shoesItem.key)
  const accessoryItem = pickSlot(wardrobe, used, 'accessory', slots.accessory, style)

  const selected = [outerwearItem, topItem, bottomItem, shoesItem, accessoryItem].filter(Boolean)
  if (selected.length === 0 && !rainItem) {
    return {
      items: standardItems(destination, preferences, band, rainNeeded),
      comparison,
      usesWardrobe: false,
    }
  }

  const items = selected.map((item) => wardrobeLine(item, clothingRole(item, band)))
  const coldBand = band === 'freezing' || band === 'cold' || band === 'cool'
  const primaryFilled = coldBand
    ? Boolean(outerwearItem || rainItem?.category === 'outerwear')
    : Boolean(topItem)

  if (!primaryFilled) {
    items.push(standardClothingLine(band))
  } else if (band === 'hot') {
    items.push('Bring extra water.')
  }

  if (rainNeeded) {
    items.push(rainItem ? wardrobeLine(rainItem, 'rain') : 'Bring an umbrella or rain jacket.')
  }
  if (destination.uvIndexMax >= 6) items.push('Bring sunscreen and sunglasses.')
  if (destination.windSpeed >= 20) items.push('Bring a windbreaker.')

  const styleCovered = [outerwearItem, topItem, bottomItem, rainItem].some(coversStyle)
  if (!styleCovered) {
    const styleLine = standardStyleLine(preferences)
    if (styleLine) items.push(styleLine)
  }

  return { items, comparison, usesWardrobe: true }
}

/**
 * Build clothing and item recommendations from compared weather data.
 * Saved preferences shift the temperature bands, rain threshold, and style.
 * Saved wardrobe items replace a standard clothing line when they fit the weather.
 * An empty wardrobe keeps the original rules.
 * @param {{ weather: object }} currentData
 * @param {{ weather: object }} destinationData
 * @param {{
 *   comfortTemperature?: number | null,
 *   warmthPreference?: 'warmer' | 'cooler' | 'neutral' | null,
 *   rainProtection?: boolean,
 *   clothingStyle?: 'casual' | 'formal' | 'athletic' | null,
 * } | null} [preferences]
 * @param {Array<{
 *   id?: string | number,
 *   name: string,
 *   category: 'top' | 'bottom' | 'outerwear' | 'shoes' | 'accessory',
 *   warmthLevel: 'light' | 'medium' | 'heavy',
 *   rainProtection: boolean,
 *   clothingStyle: 'casual' | 'formal' | 'athletic' | 'versatile',
 * }> | null} [wardrobe]
 * @returns {{ items: string[], comparison: string | null, usesWardrobe: boolean }}
 */
export function getRecommendations(
  currentData,
  destinationData,
  preferences = null,
  wardrobe = null,
) {
  const context = weatherContext(currentData, destinationData, preferences)
  const owned = normalizeWardrobe(wardrobe)
  if (owned.length === 0) {
    return {
      items: standardItems(
        context.destination,
        preferences,
        context.band,
        context.rainNeeded,
      ),
      comparison: context.comparison,
      usesWardrobe: false,
    }
  }

  return recommendFromWardrobe(context, preferences, owned)
}

export const PACKING_CATEGORIES = [
  { id: 'essentials', label: 'Essentials' },
  { id: 'layers', label: 'Layers' },
  { id: 'weatherProtection', label: 'Weather protection' },
  { id: 'optional', label: 'Optional items' },
]

function emptyPackingGroups() {
  return {
    essentials: [],
    layers: [],
    weatherProtection: [],
    optional: [],
  }
}

export function categorizeRecommendation(text) {
  const value = String(text).toLowerCase()

  if (value.startsWith('from your wardrobe,')) {
    if (value.endsWith(' for rain.')) return 'weatherProtection'
    if (value.endsWith(' as a layer.')) return 'layers'
    return 'essentials'
  }

  if (
    value.includes('umbrella') ||
    value.includes('rain') ||
    value.includes('sunscreen') ||
    value.includes('sunglasses') ||
    value.includes('wind')
  ) {
    return 'weatherProtection'
  }

  if (
    value.includes('casual') ||
    value.includes('formal') ||
    value.includes('athletic')
  ) {
    return 'optional'
  }

  if (
    value.includes('coat') ||
    value.includes('layer') ||
    value.includes('jacket') ||
    value.includes('sweater') ||
    value.includes('sleeve') ||
    value.includes('glove')
  ) {
    return 'layers'
  }

  return 'essentials'
}

function isComparisonNote(text) {
  return text.toLowerCase().includes('your destination feels')
}

function collectPackingText(value, summary, items) {
  if (typeof value !== 'string') return summary

  const trimmed = value.trim()
  if (!trimmed) return summary

  if (isComparisonNote(trimmed)) {
    return summary || trimmed
  }

  items.push(trimmed)
  return summary
}

/**
 * Group recommendation text into a packing plan.
 * Accepts the live recommendation object, a saved string array, or a JSON string.
 * @param {unknown} recommendations
 * @returns {{
 *   summary: string | null,
 *   groups: {
 *     essentials: string[],
 *     layers: string[],
 *     weatherProtection: string[],
 *     optional: string[],
 *   },
 *   hasItems: boolean,
 * }}
 */
export function buildPackingPlan(recommendations) {
  const groups = emptyPackingGroups()
  const items = []
  let summary = null
  let value = recommendations

  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        value = JSON.parse(trimmed)
      } catch {
        summary = collectPackingText(trimmed, summary, items)
        value = null
      }
    } else {
      summary = collectPackingText(trimmed, summary, items)
      value = null
    }
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      summary = collectPackingText(entry, summary, items)
    }
  } else if (value && typeof value === 'object') {
    if (typeof value.comparison === 'string') {
      summary = collectPackingText(value.comparison, summary, items)
    }
    if (typeof value.summary === 'string') {
      summary = collectPackingText(value.summary, summary, items)
    }
    if (Array.isArray(value.items)) {
      for (const entry of value.items) {
        summary = collectPackingText(entry, summary, items)
      }
    }
  }

  for (const item of items) {
    groups[categorizeRecommendation(item)].push(item)
  }

  return {
    summary,
    groups,
    hasItems: items.length > 0,
  }
}
