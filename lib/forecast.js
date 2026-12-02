import { inclusiveTripDays } from '../src/utils/tripPlan.js'

function publicError(message, statusCode) {
  const error = new Error(message)
  error.publicMessage = message
  error.statusCode = statusCode
  return error
}

function finiteNumber(value) {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

function roundTo(value, digits) {
  const number = finiteNumber(value)
  if (number === null) return null
  const factor = 10 ** digits
  return Math.round(number * factor) / factor
}

export async function lookupDestination(destination, fetchImpl = fetch) {
  const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search')
  geoUrl.searchParams.set('name', destination)
  geoUrl.searchParams.set('count', '1')

  let geoResponse
  try {
    geoResponse = await fetchImpl(geoUrl)
  } catch {
    throw publicError('Could not look up that destination. Please try again later.', 502)
  }
  if (!geoResponse.ok) {
    throw publicError('Could not look up that destination. Please try again later.', 502)
  }

  const geoData = await geoResponse.json()
  const match = geoData.results?.[0]
  if (!match) {
    throw publicError(`No matching location found for "${destination}".`, 404)
  }

  return {
    city: match.name,
    region: match.admin1 ?? null,
    country: match.country ?? null,
    latitude: match.latitude,
    longitude: match.longitude,
    timezone: match.timezone ?? null,
  }
}

export async function loadDestinationForecast(destination, startDate, endDate, fetchImpl = fetch) {
  const place = await lookupDestination(destination, fetchImpl)

  const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast')
  forecastUrl.searchParams.set('latitude', String(place.latitude))
  forecastUrl.searchParams.set('longitude', String(place.longitude))
  forecastUrl.searchParams.set(
    'daily',
    [
      'temperature_2m_max',
      'temperature_2m_min',
      'apparent_temperature_max',
      'precipitation_probability_max',
      'precipitation_sum',
      'uv_index_max',
      'wind_speed_10m_max',
    ].join(','),
  )
  forecastUrl.searchParams.set('temperature_unit', 'fahrenheit')
  forecastUrl.searchParams.set('wind_speed_unit', 'mph')
  forecastUrl.searchParams.set('precipitation_unit', 'inch')
  forecastUrl.searchParams.set('timezone', place.timezone || 'auto')
  forecastUrl.searchParams.set('start_date', startDate)
  forecastUrl.searchParams.set('end_date', endDate)

  let forecastResponse
  try {
    forecastResponse = await fetchImpl(forecastUrl)
  } catch {
    throw publicError('Could not load the daily forecast. Please try again later.', 502)
  }
  if (!forecastResponse.ok) {
    throw publicError('Could not load the daily forecast. Please try again later.', 502)
  }

  const forecastData = await forecastResponse.json()
  const daily = forecastData.daily
  const dates = Array.isArray(daily?.time) ? daily.time : []
  const startIndex = dates.indexOf(startDate)
  const endIndex = dates.indexOf(endDate)
  const expected = inclusiveTripDays(startDate, endDate)
  if (
    startIndex === -1
    || endIndex < startIndex
    || endIndex - startIndex + 1 !== expected
  ) {
    throw publicError(
      'The daily forecast did not cover the full trip. Try a shorter date range.',
      502,
    )
  }

  const days = []
  for (let index = startIndex; index <= endIndex; index += 1) {
    const high = roundTo(daily.temperature_2m_max?.[index], 0)
    const low = roundTo(daily.temperature_2m_min?.[index], 0)
    const apparent = roundTo(
      daily.apparent_temperature_max?.[index] ?? daily.temperature_2m_max?.[index],
      0,
    )
    const precipitationProbability = roundTo(daily.precipitation_probability_max?.[index], 0)
    const precipitation = roundTo(daily.precipitation_sum?.[index], 2)
    if (
      high === null
      || low === null
      || apparent === null
      || precipitationProbability === null
      || precipitation === null
    ) {
      throw publicError(
        'The daily forecast did not cover the full trip. Try a shorter date range.',
        502,
      )
    }

    days.push({
      date: dates[index],
      high,
      low,
      apparentTemperature: apparent,
      precipitationProbability,
      precipitation,
      uvIndex: roundTo(daily.uv_index_max?.[index], 0) ?? 0,
      windSpeed: roundTo(daily.wind_speed_10m_max?.[index], 0) ?? 0,
    })
  }

  return {
    location: {
      city: place.city,
      region: place.region,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: forecastData.timezone ?? place.timezone ?? null,
    },
    days,
  }
}
