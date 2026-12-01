const BASELINE_COMFORT_F = 68
const WARMTH_SHIFT_F = 8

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

/**
 * Build clothing and item recommendations from compared weather data.
 * Saved preferences shift the temperature bands, rain threshold, and style.
 * Missing preferences keep the original rules.
 * @param {{ weather: object }} currentData
 * @param {{ weather: object }} destinationData
 * @param {{
 *   comfortTemperature?: number | null,
 *   warmthPreference?: 'warmer' | 'cooler' | 'neutral' | null,
 *   rainProtection?: boolean,
 *   clothingStyle?: 'casual' | 'formal' | 'athletic' | null,
 * } | null} [preferences]
 * @returns {{ items: string[], comparison: string | null }}
 */
export function getRecommendations(currentData, destinationData, preferences = null) {
  const current = currentData.weather
  const destination = destinationData.weather
  const items = []

  const feelsLike = adjustedFeelsLike(destination.apparentTemperature, preferences)

  if (feelsLike < 40) {
    items.push('Wear a heavy coat, warm layers, and gloves.')
  } else if (feelsLike <= 54) {
    items.push('Wear a jacket or sweater.')
  } else if (feelsLike <= 69) {
    items.push('Wear a light jacket or long sleeves.')
  } else if (feelsLike <= 84) {
    items.push('Wear light, breathable clothing.')
  } else {
    items.push('Wear very light clothing and bring extra water.')
  }

  const rainThreshold = preferences?.rainProtection ? 1 : 40
  if (destination.precipitationProbabilityMax >= rainThreshold) {
    items.push('Bring an umbrella or rain jacket.')
  }

  if (destination.uvIndexMax >= 6) {
    items.push('Bring sunscreen and sunglasses.')
  }

  if (destination.windSpeed >= 20) {
    items.push('Bring a windbreaker.')
  }

  if (preferences?.clothingStyle === 'casual') {
    items.push('Choose casual pieces such as jeans, a t-shirt, or a hoodie.')
  } else if (preferences?.clothingStyle === 'formal') {
    items.push('Choose formal pieces such as a blazer, dress shirt, or tailored trousers.')
  } else if (preferences?.clothingStyle === 'athletic') {
    items.push('Choose athletic pieces such as moisture-wicking layers and sneakers.')
  }

  const tempDifference =
    destination.apparentTemperature - current.apparentTemperature

  let comparison = null
  if (tempDifference >= 10) {
    comparison =
      'Your destination feels at least 10°F warmer than your current location.'
  } else if (tempDifference <= -10) {
    comparison =
      'Your destination feels at least 10°F colder than your current location.'
  }

  return { items, comparison }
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
