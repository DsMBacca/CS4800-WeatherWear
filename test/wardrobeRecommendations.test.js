import assert from 'node:assert/strict'
import test from 'node:test'
import { categorizeRecommendation, getRecommendations } from '../src/utils/recommendations.js'

function weather(overrides = {}) {
  return {
    weather: {
      temperature: 70,
      apparentTemperature: 70,
      precipitationProbabilityMax: 0,
      uvIndexMax: 0,
      windSpeed: 0,
      high: 72,
      low: 60,
      weatherCode: 0,
      ...overrides,
    },
  }
}

function item(overrides) {
  return {
    id: '1',
    name: 'black hoodie',
    category: 'top',
    warmthLevel: 'medium',
    rainProtection: false,
    clothingStyle: 'versatile',
    ...overrides,
  }
}

test('keeps standard recommendations when the wardrobe is empty', () => {
  const current = weather({ apparentTemperature: 70 })
  const destination = weather({
    apparentTemperature: 35,
    precipitationProbabilityMax: 50,
    uvIndexMax: 7,
    windSpeed: 25,
  })
  const preferences = {
    comfortTemperature: null,
    warmthPreference: 'neutral',
    rainProtection: false,
    clothingStyle: 'casual',
  }

  const withWardrobe = getRecommendations(current, destination, preferences, [])
  const withoutWardrobe = getRecommendations(current, destination, preferences)

  assert.deepEqual(withWardrobe.items, [
    'Wear a heavy coat, warm layers, and gloves.',
    'Bring an umbrella or rain jacket.',
    'Bring sunscreen and sunglasses.',
    'Bring a windbreaker.',
    'Choose casual pieces such as jeans, a t-shirt, or a hoodie.',
  ])
  assert.deepEqual(withWardrobe.items, withoutWardrobe.items)
  assert.equal(withWardrobe.comparison, withoutWardrobe.comparison)
  assert.equal(withWardrobe.usesWardrobe, false)
  assert.match(withWardrobe.comparison, /colder/)
})

test('uses a warm wardrobe layer and skips conflicting light clothes', () => {
  const current = weather({ apparentTemperature: 60 })
  const destination = weather({ apparentTemperature: 30 })
  const wardrobe = [
    item({ id: '1', name: 'wool coat', category: 'outerwear', warmthLevel: 'heavy' }),
    item({ id: '2', name: 'linen shirt', category: 'top', warmthLevel: 'light' }),
  ]

  const result = getRecommendations(current, destination, null, wardrobe)

  assert.equal(result.usesWardrobe, true)
  assert.ok(result.items.includes('From your wardrobe, wear your wool coat as a layer.'))
  assert.equal(result.items.some((entry) => entry.includes('linen shirt')), false)
  assert.equal(result.items.some((entry) => entry.startsWith('Wear a heavy coat')), false)
})

test('does not recommend a heavy coat in hot weather', () => {
  const result = getRecommendations(
    weather({ apparentTemperature: 90 }),
    weather({ apparentTemperature: 95 }),
    null,
    [item({ name: 'wool coat', category: 'outerwear', warmthLevel: 'heavy' })],
  )

  assert.equal(result.usesWardrobe, false)
  assert.ok(result.items.some((entry) => entry.includes('very light clothing')))
  assert.equal(result.items.some((entry) => entry.includes('wool coat')), false)
})

test('skips wardrobe items that conflict with the saved style', () => {
  const preferences = {
    warmthPreference: 'neutral',
    rainProtection: false,
    clothingStyle: 'formal',
  }
  const result = getRecommendations(
    weather({ apparentTemperature: 48 }),
    weather({ apparentTemperature: 48 }),
    preferences,
    [item({
      name: 'track pants',
      category: 'bottom',
      warmthLevel: 'medium',
      clothingStyle: 'athletic',
    })],
  )

  assert.equal(result.usesWardrobe, false)
  assert.ok(result.items.some((entry) => entry.includes('formal')))
  assert.equal(result.items.some((entry) => entry.includes('track pants')), false)
})

test('a warmer preference can make a light jacket no longer fit', () => {
  const places = [weather({ apparentTemperature: 60 }), weather({ apparentTemperature: 60 })]
  const wardrobe = [item({
    name: 'linen jacket',
    category: 'outerwear',
    warmthLevel: 'light',
  })]

  const neutral = getRecommendations(...places, {
    warmthPreference: 'neutral',
    rainProtection: false,
    clothingStyle: null,
  }, wardrobe)
  const warmer = getRecommendations(...places, {
    warmthPreference: 'warmer',
    rainProtection: false,
    clothingStyle: null,
  }, wardrobe)

  assert.equal(neutral.usesWardrobe, true)
  assert.ok(neutral.items.includes('From your wardrobe, wear your linen jacket as a layer.'))
  assert.equal(warmer.usesWardrobe, false)
  assert.equal(warmer.items[0], 'Wear a jacket or sweater.')
})

test('uses a rain-ready wardrobe item only when rain protection is needed', () => {
  const destination = weather({
    apparentTemperature: 75,
    precipitationProbabilityMax: 10,
  })
  const wardrobe = [
    item({ name: 'wool coat', category: 'outerwear', warmthLevel: 'heavy' }),
    item({
      id: '2',
      name: 'rain shell',
      category: 'outerwear',
      warmthLevel: 'light',
      rainProtection: true,
    }),
  ]

  const standard = getRecommendations(weather(), destination, {
    warmthPreference: 'neutral',
    rainProtection: false,
    clothingStyle: null,
  }, wardrobe)
  const protectedTrip = getRecommendations(weather(), destination, {
    warmthPreference: 'neutral',
    rainProtection: true,
    clothingStyle: null,
  }, wardrobe)

  assert.equal(standard.usesWardrobe, false)
  assert.equal(standard.items.some((entry) => entry.includes('rain')), false)
  assert.equal(protectedTrip.usesWardrobe, true)
  assert.ok(protectedTrip.items.includes('From your wardrobe, bring your rain shell for rain.'))
  assert.equal(protectedTrip.items.some((entry) => entry.includes('umbrella')), false)
  assert.equal(protectedTrip.items.some((entry) => entry.includes('wool coat')), false)
})

test('wardrobe lines keep a stable packing category', () => {
  assert.equal(
    categorizeRecommendation('From your wardrobe, wear your wool coat as a layer.'),
    'layers',
  )
  assert.equal(
    categorizeRecommendation('From your wardrobe, wear your casual coat as a layer.'),
    'layers',
  )
  assert.equal(
    categorizeRecommendation('From your wardrobe, bring your rain shell for rain.'),
    'weatherProtection',
  )
  assert.equal(
    categorizeRecommendation('From your wardrobe, wear your sandals.'),
    'essentials',
  )
})
