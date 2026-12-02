import assert from 'node:assert/strict'
import test from 'node:test'
import { createTripHandler } from '../api/trips.js'
import { loadDestinationForecast } from '../lib/forecast.js'
import { addIsoDays, assembleTripDays, buildTripPlan, FORECAST_DAYS, FORECAST_UNAVAILABLE, pageTripDays, validateTripDates } from '../src/utils/tripPlan.js'

const TODAY = '2026-12-01'

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
    },
  }
}

function hotDay(date) {
  return {
    date,
    high: 92,
    low: 78,
    apparentTemperature: 94,
    precipitationProbability: 5,
    precipitation: 0,
    uvIndex: 3,
    windSpeed: 6,
  }
}

test('rejects dates that are not real calendar days', () => {
  assert.equal(validateTripDates('12/01/2026', '2026-12-02', TODAY).ok, false)
  assert.match(validateTripDates('2026-02-31', '2026-02-31', TODAY).error, /Start date/)
  assert.match(validateTripDates('2026-12-01', '2026-13-01', TODAY).error, /End date/)
})

test('rejects a start date before today and an end date before the start', () => {
  assert.match(
    validateTripDates('2026-11-30', '2026-12-02', TODAY).error,
    /today or later/,
  )
  assert.match(
    validateTripDates('2026-12-05', '2026-12-01', TODAY).error,
    /on or after the start date/,
  )
})

test('rejects trips longer than 21 days', () => {
  assert.match(
    validateTripDates(TODAY, addIsoDays(TODAY, 21), TODAY).error,
    /21 days/,
  )
})

test('accepts a trip that extends past the forecast window', () => {
  const result = validateTripDates(TODAY, addIsoDays(TODAY, 17), TODAY)
  assert.equal(result.ok, true)
  assert.equal(result.days, 18)
})

test('accepts a three-day trip that starts today', () => {
  const result = validateTripDates(TODAY, '2026-12-03', TODAY)
  assert.equal(result.ok, true)
  assert.equal(result.days, 3)
})

test('uses standard recommendations and repeated quantities when the wardrobe is empty', () => {
  const plan = buildTripPlan({
    days: [hotDay('2026-12-01'), hotDay('2026-12-02'), hotDay('2026-12-03')],
    preferences: null,
    wardrobe: [],
  })

  assert.equal(plan.usesWardrobe, false)
  assert.equal(plan.wardrobeCount, 0)
  assert.equal(plan.days.length, 3)
  assert.equal(plan.days.every((day) => day.usesWardrobe === false), true)
  assert.equal(plan.days[0].high, 92)
  assert.equal(plan.days[0].low, 78)
  assert.equal(plan.days[0].precipitationProbability, 5)
  assert.equal(
    plan.days.some((day) => day.items.some((item) => item.startsWith('From your wardrobe'))),
    false,
  )

  const lightClothes = plan.packingList.find((item) => item.id === 'generic-very-light')
  const socks = plan.packingList.find((item) => item.id === 'essentials-socks')
  assert.equal(lightClothes.quantity, 3)
  assert.equal(lightClothes.category, 'top')
  assert.equal(socks.quantity, 3)
  assert.equal(socks.packed, false)
})

test('builds a day-by-day wardrobe plan and packs one of each owned item', () => {
  const wardrobe = [
    {
      id: '1',
      name: 'wool coat',
      category: 'outerwear',
      warmthLevel: 'heavy',
      rainProtection: false,
      clothingStyle: 'versatile',
    },
    {
      id: '2',
      name: 'linen shirt',
      category: 'top',
      warmthLevel: 'light',
      rainProtection: false,
      clothingStyle: 'versatile',
    },
    {
      id: '3',
      name: 'rain shell',
      category: 'outerwear',
      warmthLevel: 'light',
      rainProtection: true,
      clothingStyle: 'versatile',
    },
  ]
  const plan = buildTripPlan({
    days: [
      {
        date: '2026-12-01',
        high: 35,
        low: 22,
        apparentTemperature: 30,
        precipitationProbability: 0,
        precipitation: 0,
        uvIndex: 1,
        windSpeed: 4,
      },
      {
        ...hotDay('2026-12-02'),
        precipitationProbability: 10,
      },
    ],
    preferences: {
      warmthPreference: 'neutral',
      rainProtection: true,
      clothingStyle: 'casual',
    },
    wardrobe,
  })

  assert.equal(plan.usesWardrobe, true)
  assert.equal(plan.wardrobeCount, 3)
  assert.equal(
    plan.days[0].items.some((item) => item.includes('wool coat')),
    true,
  )
  assert.equal(
    plan.days[0].items.some((item) => item.includes('linen shirt')),
    false,
  )
  assert.equal(
    plan.days[1].items.some((item) => item.includes('linen shirt')),
    true,
  )
  assert.equal(
    plan.days[1].items.some((item) => item.includes('wool coat')),
    false,
  )
  assert.equal(
    plan.days[1].items.some((item) => item.includes('rain shell')),
    true,
  )

  const coat = plan.packingList.find((item) => item.id === 'wardrobe-1')
  const shirt = plan.packingList.find((item) => item.id === 'wardrobe-2')
  const shell = plan.packingList.find((item) => item.id === 'wardrobe-3')
  assert.equal(coat.quantity, 1)
  assert.equal(coat.category, 'outerwear')
  assert.equal(coat.fromWardrobe, true)
  assert.equal(shirt.quantity, 1)
  assert.equal(shirt.category, 'top')
  assert.equal(shell.quantity, 1)
  assert.equal(shell.category, 'outerwear')
  assert.equal(
    plan.packingList.some((item) => item.label === 'Umbrella or rain jacket'),
    false,
  )
})

test('requires authentication before reading trips', async () => {
  const queries = []
  const handler = createTripHandler({
    requireUser: async (req, res) => {
      res.status(401).json({ error: 'Sign in to continue.' })
      return null
    },
    query: async (sql, params) => {
      queries.push({ sql, params })
      return { rows: [], rowCount: 0 }
    },
  })
  const res = mockRes()
  await handler({ method: 'GET', query: {}, body: {} }, res)

  assert.equal(res.statusCode, 401)
  assert.equal(res.body.error, 'Sign in to continue.')
  assert.equal(queries.length, 0)
})

test('deletes a trip only for the signed-in user', async () => {
  const queries = []
  const handler = createTripHandler({
    requireUser: async () => ({ id: '42', username: 'ada' }),
    query: async (sql, params) => {
      queries.push({ sql, params })
      return { rows: [], rowCount: 0 }
    },
  })
  const res = mockRes()
  await handler({
    method: 'DELETE',
    query: { id: '9' },
    body: { userId: '999' },
  }, res)

  assert.equal(res.statusCode, 404)
  assert.match(queries[0].sql, /DELETE FROM trips WHERE id = \$1 AND user_id = \$2/)
  assert.deepEqual(queries[0].params, ['9', '42'])
})

test('rejects an invalid date range before saving a trip', async () => {
  const queries = []
  const handler = createTripHandler({
    requireUser: async () => ({ id: '42', username: 'ada' }),
    query: async (sql, params) => {
      queries.push({ sql, params })
      return { rows: [], rowCount: 0 }
    },
    today: TODAY,
  })
  const res = mockRes()
  await handler({
    method: 'POST',
    query: {},
    body: {
      destination: 'Miami',
      startDate: '2026-12-05',
      endDate: '2026-12-01',
      userId: '999',
    },
  }, res)

  assert.equal(res.statusCode, 400)
  assert.match(res.body.error, /on or after the start date/)
  assert.equal(queries.length, 0)
})

test('saves a generated packing plan for the signed-in user', async () => {
  const queries = []
  const handler = createTripHandler({
    requireUser: async () => ({ id: '42', username: 'ada' }),
    today: TODAY,
    loadForecast: async () => ({
      location: {
        city: 'Miami',
        region: 'Florida',
        country: 'United States',
        latitude: 25.7,
        longitude: -80.2,
        timezone: 'America/New_York',
      },
      days: [hotDay(TODAY), hotDay('2026-12-02')],
    }),
    query: async (sql, params) => {
      queries.push({ sql, params })
      if (sql.includes('count(*)')) return { rows: [{ total: 0 }] }
      if (sql.includes('FROM clothing_preferences')) return { rows: [] }
      if (sql.includes('FROM wardrobe_items')) return { rows: [] }
      if (sql.includes('INSERT INTO trips')) {
        return {
          rows: [{
            id: '15',
            destination: params[1],
            start_date: params[2],
            end_date: params[3],
            location: JSON.parse(params[4]),
            daily_plan: JSON.parse(params[5]),
            packing_list: JSON.parse(params[6]),
            created_at: '2026-12-01T00:00:00.000Z',
            updated_at: '2026-12-01T00:00:00.000Z',
          }],
        }
      }
      throw new Error(`Unexpected query: ${sql}`)
    },
  })
  const res = mockRes()
  await handler({
    method: 'POST',
    query: {},
    body: {
      destination: 'Miami',
      startDate: TODAY,
      endDate: '2026-12-02',
      userId: '999',
      password: 'secret-password',
    },
  }, res)

  const insert = queries.find((entry) => entry.sql.includes('INSERT INTO trips'))
  assert.equal(insert.params[0], '42')
  assert.equal(res.statusCode, 201)
  assert.equal(res.body.wardrobeCount, 0)
  assert.equal(res.body.usesWardrobe, false)
  assert.equal(res.body.days[0].high, 92)
  assert.equal(res.body.days[0].precipitationProbability, 5)
  assert.equal(
    res.body.packingList.find((item) => item.id === 'generic-very-light').quantity,
    2,
  )
  const body = JSON.stringify(res.body)
  assert.equal(body.includes('secret-password'), false)
  assert.equal(body.includes('999'), false)
  assert.equal(body.includes('password'), false)
})

test('updates a packed item only on a trip owned by the signed-in user', async () => {
  const queries = []
  const stored = [{
    id: 'essentials-socks',
    category: 'essentials',
    label: 'Socks',
    quantity: 2,
    dayCount: 2,
    fromWardrobe: false,
    packed: false,
  }]
  const handler = createTripHandler({
    requireUser: async () => ({ id: '42', username: 'ada' }),
    query: async (sql, params) => {
      queries.push({ sql, params })
      if (sql.includes('SELECT packing_list')) {
        assert.deepEqual(params, ['7', '42'])
        return { rows: [{ packing_list: stored }] }
      }
      if (sql.includes('UPDATE trips')) {
        const packingList = JSON.parse(params[2])
        return {
          rows: [{
            id: params[0],
            destination: 'Miami',
            start_date: TODAY,
            end_date: '2026-12-02',
            location: { city: 'Miami' },
            daily_plan: { days: [], usesWardrobe: false, wardrobeCount: 0 },
            packing_list: packingList,
            created_at: '2026-12-01T00:00:00.000Z',
            updated_at: '2026-12-01T00:00:00.000Z',
          }],
        }
      }
      throw new Error(`Unexpected query: ${sql}`)
    },
  })
  const res = mockRes()
  await handler({
    method: 'PUT',
    query: {},
    body: { id: '7', itemId: 'essentials-socks', packed: true, userId: '999' },
  }, res)

  assert.equal(res.statusCode, 200)
  assert.equal(res.body.packingList[0].packed, true)
  assert.equal(res.body.packingList[0].label, 'Socks')
  assert.match(queries[1].sql, /WHERE id = \$1 AND user_id = \$2/)
  assert.equal(queries[1].params[1], '42')
})

test('does not expose database errors', async () => {
  const handler = createTripHandler({
    requireUser: async () => ({ id: '42', username: 'ada' }),
    query: async () => {
      const error = new Error('password authentication failed for user "postgres"')
      error.code = '28P01'
      throw error
    },
  })
  const res = mockRes()
  await handler({ method: 'GET', query: {}, body: {} }, res)

  assert.equal(res.statusCode, 500)
  assert.equal(res.body.error, 'Could not save or load trips. Please try again later.')
  const body = JSON.stringify(res.body)
  assert.equal(body.includes('postgres'), false)
  assert.equal(body.includes('28P01'), false)
})

test('does not surface upstream forecast details', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('geocoding')) {
      return {
        ok: true,
        json: async () => ({
          results: [{ name: 'Miami', latitude: 1, longitude: 2, timezone: 'UTC' }],
        }),
      }
    }
    return {
      ok: false,
      json: async () => ({ reason: 'secret-token' }),
    }
  }

  await assert.rejects(
    () => loadDestinationForecast('Miami', TODAY, TODAY, fetchImpl),
    (error) => {
      assert.equal(
        error.publicMessage,
        'Could not load the daily forecast. Please try again later.',
      )
      assert.equal(String(error.publicMessage).includes('secret-token'), false)
      return true
    },
  )
})

function datedDays(count, start = TODAY) {
  return Array.from({ length: count }, (_, index) => hotDay(addIsoDays(start, index)))
}

test('pages trip days in order and can return to the 3-day view', () => {
  const days = datedDays(10)
  const first = pageTripDays(days, { view: 3, offset: 0 })
  assert.deepEqual(first.days.map((day) => day.date), datedDays(3).map((day) => day.date))
  assert.equal(first.canPrevious, false)
  assert.equal(first.canNext, true)

  const second = pageTripDays(days, { view: 3, offset: 3 })
  assert.equal(second.days[0].date, addIsoDays(TODAY, 3))
  assert.equal(second.canPrevious, true)
  assert.equal(second.canNext, true)

  const last = pageTripDays(days, { view: 3, offset: 9 })
  assert.deepEqual(last.days.map((day) => day.date), [addIsoDays(TODAY, 9)])
  assert.equal(last.canNext, false)
  assert.equal(last.canPrevious, true)

  const week = pageTripDays(days, { view: 7, offset: 0 })
  assert.equal(week.days.length, 7)
  assert.equal(week.days[0].date, TODAY)
  assert.equal(week.canNext, true)

  const all = pageTripDays(days, { view: 'all', offset: 6 })
  assert.equal(all.days.length, 10)
  assert.equal(all.canPrevious, false)
  assert.equal(all.canNext, false)

  const backToThree = pageTripDays(days, { view: 3, offset: 0 })
  assert.equal(backToThree.days.length, 3)
  assert.equal(backToThree.days[0].date, TODAY)
})

test('shows a whole short trip and disables both directions', () => {
  const page = pageTripDays(datedDays(2), { view: 3, offset: 0 })
  assert.equal(page.days.length, 2)
  assert.equal(page.canPrevious, false)
  assert.equal(page.canNext, false)
  assert.deepEqual(page.days.map((day) => day.date), [TODAY, addIsoDays(TODAY, 1)])
})

test('keeps checklist state while the visible day window changes', () => {
  const plan = buildTripPlan({
    days: datedDays(8),
    preferences: null,
    wardrobe: [],
  })
  const socks = plan.packingList.find((item) => item.id === 'essentials-socks')
  socks.packed = true

  const first = pageTripDays(plan.days, { view: 3, offset: 0 })
  const next = pageTripDays(plan.days, { view: 3, offset: 3 })
  const week = pageTripDays(plan.days, { view: 7, offset: 0 })

  assert.equal(first.days.length, 3)
  assert.equal(next.days[0].date, addIsoDays(TODAY, 3))
  assert.equal(week.days.length, 7)
  assert.equal(socks.packed, true)
  assert.equal(plan.packingList.find((item) => item.id === 'essentials-socks').packed, true)
  assert.equal(plan.days.length, 8)
})

test('labels dates past the forecast range without inventing weather', () => {
  const tripLength = FORECAST_DAYS + 2
  const end = addIsoDays(TODAY, tripLength - 1)
  const forecast = datedDays(FORECAST_DAYS).reverse()
  const calendar = assembleTripDays(TODAY, end, forecast)
  const plan = buildTripPlan({
    days: calendar,
    preferences: null,
    wardrobe: [],
  })

  assert.equal(plan.days.length, tripLength)
  assert.deepEqual(
    plan.days.map((day) => day.date),
    Array.from({ length: tripLength }, (_, index) => addIsoDays(TODAY, index)),
  )
  assert.equal(plan.days[0].forecastAvailable, true)
  assert.equal(plan.days[0].high, 92)
  const unavailable = plan.days.slice(FORECAST_DAYS)
  assert.equal(unavailable.length, 2)
  for (const day of unavailable) {
    assert.equal(day.forecastAvailable, false)
    assert.equal(day.high, undefined)
    assert.equal(day.low, undefined)
    assert.equal(day.precipitationProbability, undefined)
    assert.deepEqual(day.items, [])
  }
  assert.equal(FORECAST_UNAVAILABLE, 'Forecast unavailable this far ahead.')
  assert.equal(
    plan.packingList.find((item) => item.id === 'generic-very-light').quantity,
    FORECAST_DAYS,
  )
  assert.equal(
    plan.packingList.find((item) => item.id === 'essentials-socks').packed,
    false,
  )
})

test('saves a trip that runs past the forecast without filling missing days', async () => {
  const end = addIsoDays(TODAY, FORECAST_DAYS + 1)
  let requestedEnd = ''
  const handler = createTripHandler({
    requireUser: async () => ({ id: '42', username: 'ada' }),
    today: TODAY,
    loadForecast: async (destination, startDate, forecastEnd) => {
      requestedEnd = forecastEnd
      assert.equal(destination, 'Miami')
      assert.equal(startDate, TODAY)
      return {
        location: { city: 'Miami', region: 'Florida', country: 'United States', latitude: 1, longitude: 2, timezone: 'UTC' },
        days: datedDays(FORECAST_DAYS),
      }
    },
    query: async (sql, params) => {
      if (sql.includes('count(*)')) return { rows: [{ total: 0 }] }
      if (sql.includes('FROM clothing_preferences')) return { rows: [] }
      if (sql.includes('FROM wardrobe_items')) return { rows: [] }
      if (sql.includes('INSERT INTO trips')) {
        return {
          rows: [{
            id: '18',
            destination: params[1],
            start_date: params[2],
            end_date: params[3],
            location: JSON.parse(params[4]),
            daily_plan: JSON.parse(params[5]),
            packing_list: JSON.parse(params[6]),
            created_at: '2026-12-01T00:00:00.000Z',
            updated_at: '2026-12-01T00:00:00.000Z',
          }],
        }
      }
      throw new Error(`Unexpected query: ${sql}`)
    },
  })
  const res = mockRes()
  await handler({
    method: 'POST',
    query: {},
    body: { destination: 'Miami', startDate: TODAY, endDate: end },
  }, res)

  assert.equal(res.statusCode, 201)
  assert.equal(requestedEnd, addIsoDays(TODAY, FORECAST_DAYS - 1))
  assert.equal(res.body.days.length, FORECAST_DAYS + 2)
  assert.equal(res.body.days.at(-1).forecastAvailable, false)
  assert.equal(res.body.days.at(-1).high, undefined)
  assert.equal(res.body.days[0].high, 92)
  assert.equal(res.body.packingList.find((item) => item.id === 'essentials-socks').packed, false)
})
