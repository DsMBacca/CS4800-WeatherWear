import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPackingPlan, categorizeRecommendation } from '../src/utils/recommendations.js'

test('sorts recommendation text into packing categories', () => {
  assert.equal(
    categorizeRecommendation('Wear a heavy coat, warm layers, and gloves.'),
    'layers',
  )
  assert.equal(
    categorizeRecommendation('Wear light, breathable clothing.'),
    'essentials',
  )
  assert.equal(
    categorizeRecommendation('Bring an umbrella or rain jacket.'),
    'weatherProtection',
  )
  assert.equal(
    categorizeRecommendation('Bring sunscreen and sunglasses.'),
    'weatherProtection',
  )
  assert.equal(
    categorizeRecommendation('Choose casual pieces such as jeans, a t-shirt, or a hoodie.'),
    'optional',
  )
})

test('builds a packing plan from a saved comparison array', () => {
  const plan = buildPackingPlan([
    'Your destination feels at least 10°F colder than your current location.',
    'Wear a jacket or sweater.',
    'Bring a windbreaker.',
  ])

  assert.equal(
    plan.summary,
    'Your destination feels at least 10°F colder than your current location.',
  )
  assert.deepEqual(plan.groups.layers, ['Wear a jacket or sweater.'])
  assert.deepEqual(plan.groups.weatherProtection, ['Bring a windbreaker.'])
  assert.deepEqual(plan.groups.essentials, [])
  assert.equal(plan.hasItems, true)
})

test('builds a packing plan from stored JSON text', () => {
  const plan = buildPackingPlan(
    JSON.stringify([
      'Wear very light clothing and bring extra water.',
      'Bring sunscreen and sunglasses.',
    ]),
  )

  assert.equal(plan.summary, null)
  assert.deepEqual(plan.groups.essentials, [
    'Wear very light clothing and bring extra water.',
  ])
  assert.deepEqual(plan.groups.weatherProtection, [
    'Bring sunscreen and sunglasses.',
  ])
})
