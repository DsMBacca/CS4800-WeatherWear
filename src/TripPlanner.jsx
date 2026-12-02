import { useEffect, useState } from 'react'
import {
  addIsoDays,
  DEFAULT_DAY_VIEW,
  FORECAST_DAYS,
  FORECAST_UNAVAILABLE,
  MAX_TRIP_DAYS,
  pageTripDays,
  TRIP_PACKING_CATEGORIES,
  validateTripDates,
} from './utils/tripPlan.js'

function localToday() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

function formatTripDate(value) {
  if (typeof value !== 'string') return 'Unknown date'
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return value
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

async function readJson(response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function fetchJson(url, options) {
  const response = await fetch(url, options)
  const data = await readJson(response)
  if (!response.ok) {
    throw new Error(data?.error || 'Request failed. Please try again later.')
  }
  return data
}

function validateTripForm(destination, startDate, endDate) {
  const name = destination.trim()
  if (!name || name.length > 120) {
    return 'Destination must be 1–120 characters.'
  }
  const dates = validateTripDates(startDate, endDate, localToday())
  if (!dates.ok) return dates.error
  return ''
}

function TripDetails({ trip, packingId, onTogglePacked, onDelete, deleting }) {
  const [dayView, setDayView] = useState(DEFAULT_DAY_VIEW)
  const [dayOffset, setDayOffset] = useState(0)
  const place = [trip.location?.city, trip.location?.region].filter(Boolean).join(', ')
  const groups = TRIP_PACKING_CATEGORIES.map((category) => ({
    ...category,
    items: trip.packingList.filter((item) => item.category === category.id),
  })).filter((category) => category.items.length > 0)
  const page = pageTripDays(trip.days, { view: dayView, offset: dayOffset })
  const rangeStart = page.total === 0 ? 0 : page.offset + 1
  const rangeEnd = page.offset + page.days.length
  const step = dayView === 'all' ? page.total : dayView

  function chooseView(nextView) {
    setDayView(nextView)
    setDayOffset(0)
  }

  return (
    <div className="trip-detail">
      <div className="trip-detail-header">
        <div>
          <h3>{trip.destination}</h3>
          <p className="field-hint">
            {formatTripDate(trip.startDate)} – {formatTripDate(trip.endDate)}
            {place ? ` · ${place}` : ''}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onDelete}
          disabled={deleting}
        >
          {deleting ? 'Deleting…' : 'Delete trip'}
        </button>
      </div>

      {trip.wardrobeCount === 0 && (
        <p className="field-hint">
          Your wardrobe is empty, so this plan uses the standard clothing rules.
        </p>
      )}
      {trip.usesWardrobe && (
        <p className="field-hint">Some days use items from your wardrobe.</p>
      )}

      <div className="trip-day-toolbar">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setDayOffset(Math.max(0, page.offset - step))}
          disabled={!page.canPrevious}
        >
          Previous
        </button>
        <div className="trip-view-options" role="group" aria-label="Days to show">
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={dayView === 3}
            onClick={() => chooseView(3)}
          >
            3 days
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={dayView === 7}
            onClick={() => chooseView(7)}
          >
            7 days
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={dayView === 'all'}
            onClick={() => chooseView('all')}
          >
            All days
          </button>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setDayOffset(page.offset + step)}
          disabled={!page.canNext}
        >
          Next
        </button>
      </div>
      <p className="field-hint">
        Showing days {rangeStart}–{rangeEnd} of {page.total}.
      </p>

      <div className="trip-days">
        {page.days.map((day) => (
          <article key={day.date} className="trip-day">
            <h4>{formatTripDate(day.date)}</h4>
            {day.forecastAvailable === false ? (
              <p className="trip-unavailable">{FORECAST_UNAVAILABLE}</p>
            ) : (
              <>
                <p className="trip-stats">
                  <span>{day.high}&deg;F / {day.low}&deg;F</span>
                  <span>{day.precipitationProbability}% precip</span>
                  <span>{day.precipitation} in</span>
                </p>
                <ul>
                  {day.items.map((item, index) => (
                    <li key={`${item}-${index}`}>{item}</li>
                  ))}
                </ul>
              </>
            )}
          </article>
        ))}
      </div>

      <h3 className="auth-title">Packing list</h3>
      <div className="wardrobe-groups">
        {groups.map((group) => (
          <section key={group.id} className="wardrobe-group" aria-label={group.label}>
            <h4>{group.label}</h4>
            <div className="trip-pack-list">
              {group.items.map((item) => (
                <label key={item.id} className={`choice${item.packed ? ' trip-pack-item--packed' : ''}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(item.packed)}
                    onChange={() => onTogglePacked(item)}
                    disabled={packingId === item.id}
                  />
                  <span className="trip-pack-copy">
                    <span>{item.label}</span>
                    <span className="field-hint">
                      Qty {item.quantity}
                      {item.dayCount > 1 ? ` · ${item.dayCount} days` : ''}
                      {item.fromWardrobe ? ' · From your wardrobe' : ''}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

export default function TripPlanner({ userId }) {
  const today = localToday()
  const latestStart = addIsoDays(today, MAX_TRIP_DAYS - 1)
  const [destination, setDestination] = useState('')
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState(today)
  const latestEnd = addIsoDays(startDate || today, MAX_TRIP_DAYS - 1)
  const [trips, setTrips] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [message, setMessage] = useState('')
  const [packingId, setPackingId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [request, setRequest] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function loadTrips() {
      setLoading(true)
      setError('')
      setSelectedId(null)
      try {
        const data = await fetchJson('/api/trips')
        if (!cancelled) setTrips(Array.isArray(data?.trips) ? data.trips : [])
      } catch (err) {
        if (!cancelled) {
          setTrips([])
          setError(err instanceof Error ? err.message : 'Could not load your trips.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadTrips()
    return () => {
      cancelled = true
    }
  }, [request, userId])

  const selected = trips.find((trip) => trip.id === selectedId) ?? null

  function rememberTrip(trip) {
    setTrips((current) => {
      const without = current.filter((entry) => entry.id !== trip.id)
      return [trip, ...without]
    })
    setSelectedId(trip.id)
  }

  async function handleCreate(event) {
    event.preventDefault()
    const formProblem = validateTripForm(destination, startDate, endDate)
    if (formProblem) {
      setFormError(formProblem)
      setMessage('')
      return
    }

    setSaving(true)
    setFormError('')
    setMessage('')
    setActionError('')
    try {
      const trip = await fetchJson('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination: destination.trim(),
          startDate,
          endDate,
        }),
      })
      rememberTrip(trip)
      setMessage('Trip saved. The day-by-day plan and packing list are ready.')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save that trip.')
    } finally {
      setSaving(false)
    }
  }

  async function handleTogglePacked(item) {
    if (!selected) return
    setPackingId(item.id)
    setActionError('')
    try {
      const updated = await fetchJson('/api/trips', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selected.id,
          itemId: item.id,
          packed: !item.packed,
        }),
      })
      setTrips((current) => current.map((trip) => (trip.id === updated.id ? updated : trip)))
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update that packing item.')
    } finally {
      setPackingId(null)
    }
  }

  async function handleDelete() {
    if (!selected) return
    if (!window.confirm(`Delete the trip to ${selected.destination}?`)) return
    setDeletingId(selected.id)
    setActionError('')
    try {
      await fetchJson(`/api/trips?id=${encodeURIComponent(selected.id)}`, { method: 'DELETE' })
      setTrips((current) => current.filter((trip) => trip.id !== selected.id))
      setSelectedId(null)
      setMessage('Trip deleted.')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete that trip.')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section id="trip-planner" className="panel trip-planner section-target" aria-labelledby="trip-planner-heading">
      <header className="panel-header">
        <h2 id="trip-planner-heading">Trip packing planner</h2>
        <p className="panel-subtitle">A day-by-day forecast and packing list</p>
      </header>

      {loading && (
        <p className="status-message" role="status">Loading your trips…</p>
      )}
      {!loading && error && (
        <>
          <p className="status-message status-message--error" role="alert">{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setRequest((value) => value + 1)}>
            Try again
          </button>
        </>
      )}

      {!loading && !error && (
        <>
          <form className="location-form" onSubmit={handleCreate}>
            <div className="trip-fields">
              <div className="field-group">
                <label htmlFor="trip-destination">Destination</label>
                <input
                  id="trip-destination"
                  type="text"
                  maxLength={120}
                  value={destination}
                  onChange={(event) => {
                    setDestination(event.target.value)
                    setFormError('')
                  }}
                  disabled={saving}
                  placeholder="Enter a destination"
                />
              </div>
              <div className="field-group">
                <label htmlFor="trip-start">Start date</label>
                <input
                  id="trip-start"
                  type="date"
                  min={today}
                  max={latestStart}
                  value={startDate}
                  onChange={(event) => {
                    setStartDate(event.target.value)
                    setFormError('')
                  }}
                  disabled={saving}
                />
              </div>
              <div className="field-group">
                <label htmlFor="trip-end">End date</label>
                <input
                  id="trip-end"
                  type="date"
                  min={startDate || today}
                  max={latestEnd}
                  value={endDate}
                  onChange={(event) => {
                    setEndDate(event.target.value)
                    setFormError('')
                  }}
                  disabled={saving}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Planning…' : 'Plan trip'}
              </button>
            </div>
            <p className="field-hint">
              Plans use the destination forecast, your clothing preferences, and wardrobe
              items that fit each day. Trips can run up to {MAX_TRIP_DAYS} days. Dates past
              the {FORECAST_DAYS}-day forecast are saved and marked when a forecast is not
              available yet.
            </p>
          </form>

          {message && (
            <p className="status-message status-message--success" role="status">{message}</p>
          )}
          {formError && (
            <p className="status-message status-message--error" role="alert">{formError}</p>
          )}
          {actionError && (
            <p className="status-message status-message--error" role="alert">{actionError}</p>
          )}

          <h3 className="auth-title">Saved trips</h3>
          {trips.length === 0 && (
            <p className="status-message">
              No saved trips yet. Enter a destination and dates to build a packing plan.
            </p>
          )}
          {trips.length > 0 && (
            <div className="trip-saved-list">
              {trips.map((trip) => (
                <button
                  key={trip.id}
                  type="button"
                  className={`trip-saved${trip.id === selectedId ? ' trip-saved--active' : ''}`}
                  aria-pressed={trip.id === selectedId}
                  onClick={() => {
                    setSelectedId(trip.id)
                    setActionError('')
                  }}
                >
                  <span>{trip.destination}</span>
                  <span>{formatTripDate(trip.startDate)} – {formatTripDate(trip.endDate)}</span>
                </button>
              ))}
            </div>
          )}

          {selected && (
            <TripDetails
              key={selected.id}
              trip={selected}
              packingId={packingId}
              deleting={deletingId === selected.id}
              onTogglePacked={handleTogglePacked}
              onDelete={handleDelete}
            />
          )}
        </>
      )}
    </section>
  )
}
