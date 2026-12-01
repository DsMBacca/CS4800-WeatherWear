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
