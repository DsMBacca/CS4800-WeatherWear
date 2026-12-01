import { useEffect, useMemo, useState } from 'react'
import { messageFromAccountResponse, validatePassword, validateUsername } from '../lib/accountValidation.js'
import { getRecommendations } from './utils/recommendations'
import './App.css'

const EMPTY_DRAFT = {
  comfortTemperature: '',
  warmthPreference: 'neutral',
  rainProtection: false,
  clothingStyle: '',
}

function getWeatherCondition(code) {
  if (code === 0 || code === 1) return 'Clear'
  if (code === 2 || code === 3 || code === 45 || code === 48) return 'Cloudy'
  if (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99)
  ) {
    return 'Rain'
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) {
    return 'Snow'
  }
  return 'Cloudy'
}

async function fetchWeather(location) {
  const response = await fetch(
    `/api/weather?location=${encodeURIComponent(location)}`,
  )

  let data
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const message =
      data?.error ||
      (response.status === 404
        ? `No matching location found for "${location}".`
        : `Failed to fetch weather for "${location}".`)
    throw new Error(message)
  }

  return data
}

function formatPlace(location) {
  if (!location) return ''
  const parts = [location.city, location.region].filter(Boolean)
  return parts.join(', ')
}

function formatSavedDate(value) {
  if (!value) return 'Unknown date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown date'
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function buildRecommendationArray(recommendations) {
  if (!recommendations) return []
  const items = [...recommendations.items]
  if (recommendations.comparison) {
    items.unshift(recommendations.comparison)
  }
  return items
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

function validateAccount(username, password) {
  return validateUsername(username) || validatePassword(password)
}

async function postAccount(url, payload, fallback) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await readJson(response)

  if (!response.ok) {
    throw new Error(messageFromAccountResponse(data, fallback))
  }

  return data
}

function validateDraft(draft) {
  const comfort = String(draft.comfortTemperature).trim()
  if (comfort !== '') {
    const value = Number(comfort)
    if (!Number.isInteger(value) || value < 30 || value > 100) {
      return 'Comfort temperature must be a whole number from 30 to 100, or left blank.'
    }
  }

  if (!['neutral', 'warmer', 'cooler'].includes(draft.warmthPreference)) {
    return 'Choose a warmth preference.'
  }

  if (!['', 'casual', 'formal', 'athletic'].includes(draft.clothingStyle)) {
    return 'Choose a clothing style.'
  }

  return ''
}

function draftFromPreferences(preferences) {
  return {
    comfortTemperature:
      preferences?.comfortTemperature == null
        ? ''
        : String(preferences.comfortTemperature),
    warmthPreference: preferences?.warmthPreference || 'neutral',
    rainProtection: Boolean(preferences?.rainProtection),
    clothingStyle: preferences?.clothingStyle || '',
  }
}

function storedPreferencesFromResponse(preferences) {
  if (!preferences?.saved) return null

  return {
    comfortTemperature: preferences.comfortTemperature,
    warmthPreference: preferences.warmthPreference || 'neutral',
    rainProtection: Boolean(preferences.rainProtection),
    clothingStyle: preferences.clothingStyle || null,
  }
}

async function fetchRecentComparisons() {
  const response = await fetch('/api/comparisons')
  let data
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    throw new Error(data?.error || 'Failed to load recent comparisons.')
  }

  return Array.isArray(data) ? data : []
}

function WeatherCard({ title, data }) {
  if (!data) {
    return (
      <article className="weather-card">
        <h2>{title}</h2>
        <div className="weather-card-body" />
      </article>
    )
  }

  const { location, weather } = data
  const condition = getWeatherCondition(weather.weatherCode)

  return (
    <article className="weather-card">
      <h2>{title}</h2>
      <div className="weather-card-body weather-card-body--filled">
        <p className="weather-place">{formatPlace(location)}</p>
        <p className="weather-condition">{condition}</p>
        <dl className="weather-details">
          <div>
            <dt>Temperature</dt>
            <dd>{weather.temperature}&deg;F</dd>
          </div>
          <div>
            <dt>Feels like</dt>
            <dd>{weather.apparentTemperature}&deg;F</dd>
          </div>
          <div>
            <dt>High / Low</dt>
            <dd>
              {weather.high}&deg;F / {weather.low}&deg;F
            </dd>
          </div>
          <div>
            <dt>Wind</dt>
            <dd>{weather.windSpeed} mph</dd>
          </div>
          <div>
            <dt>Precip chance</dt>
            <dd>{weather.precipitationProbabilityMax}%</dd>
          </div>
          <div>
            <dt>UV index</dt>
            <dd>{weather.uvIndexMax}</dd>
          </div>
        </dl>
      </div>
    </article>
  )
}

function ProfilePanel({
  accountLoading,
  accountError,
  user,
  authMode,
  username,
  password,
  authSubmitting,
  authError,
  loggingOut,
  preferencesLoading,
  preferencesError,
  preferencesSaved,
  preferencesUpdatedAt,
  preferenceDraft,
  preferencesSaving,
  preferencesMessage,
  preferencesSaveError,
  onRetryAccount,
  onAuthModeChange,
  onUsernameChange,
  onPasswordChange,
  onAuthSubmit,
  onLogout,
  onRetryPreferences,
  onDraftChange,
  onSavePreferences,
}) {
  return (
    <section className="panel" aria-label="Profile">
      <h2>Profile</h2>

      {accountLoading && (
        <p className="status-message" role="status">
          Checking your account…
        </p>
      )}

      {!accountLoading && accountError && (
        <>
          <p className="status-message status-message--error" role="alert">
            {accountError}
          </p>
          <button type="button" className="btn btn-secondary" onClick={onRetryAccount}>
            Try again
          </button>
        </>
      )}

      {!accountLoading && user && (
        <div className="account-bar">
          <p className="account-identity">Signed in as {user.username}</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onLogout}
            disabled={loggingOut}
          >
            {loggingOut ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      )}

      {!accountLoading && user && authError && (
        <p className="status-message status-message--error" role="alert">
          {authError}
        </p>
      )}

      {!accountLoading && !user && (
        <form className="location-form" onSubmit={onAuthSubmit}>
          <p className="field-hint">
            Sign in to save clothing preferences for your next visit. Weather
            comparisons stay available either way.
          </p>

          <div className="field-group">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => onUsernameChange(event.target.value)}
              disabled={authSubmitting}
            />
          </div>

          <div className="field-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              disabled={authSubmitting}
            />
          </div>

          {authError && (
            <p className="status-message status-message--error" role="alert">
              {authError}
            </p>
          )}

          <button type="submit" className="btn btn-primary" disabled={authSubmitting}>
            {authSubmitting
              ? authMode === 'register'
                ? 'Creating account…'
                : 'Signing in…'
              : authMode === 'register'
                ? 'Create account'
                : 'Sign in'}
          </button>

          <button
            type="button"
            className="text-button"
            onClick={() =>
              onAuthModeChange(authMode === 'login' ? 'register' : 'login')
            }
            disabled={authSubmitting}
          >
            {authMode === 'login'
              ? 'Need an account? Create one'
              : 'Already have an account? Sign in'}
          </button>
        </form>
      )}

      {!accountLoading && user && preferencesLoading && (
        <p className="status-message" role="status">
          Loading your clothing preferences…
        </p>
      )}

      {!accountLoading && user && !preferencesLoading && preferencesError && (
        <>
          <p className="status-message status-message--error" role="alert">
            {preferencesError} Recommendations are using the standard rules until
            your preferences load.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRetryPreferences}
          >
            Try again
          </button>
        </>
      )}

      {!accountLoading && user && !preferencesLoading && !preferencesError && (
        <form className="location-form" onSubmit={onSavePreferences}>
          {!preferencesSaved && (
            <p className="status-message">
              No clothing preferences saved yet. Choose your settings below and
              save them for your next visit.
            </p>
          )}
          {preferencesSaved && (
            <p className="status-message" role="status">
              {preferencesUpdatedAt
                ? `Last saved ${formatSavedDate(preferencesUpdatedAt)}.`
                : 'Clothing preferences saved for this account.'}
            </p>
          )}

          <div className="field-group">
            <label htmlFor="comfort-temperature">
              Preferred comfort temperature (°F)
            </label>
            <input
              id="comfort-temperature"
              type="number"
              min="30"
              max="100"
              step="1"
              placeholder="Optional"
              value={preferenceDraft.comfortTemperature}
              onChange={(event) =>
                onDraftChange('comfortTemperature', event.target.value)
              }
              disabled={preferencesSaving}
            />
            <p className="field-hint">
              Leave blank to keep the standard temperature bands. A higher number
              recommends warmer clothes.
            </p>
          </div>

          <fieldset className="choice-group" disabled={preferencesSaving}>
            <legend>Warmer or cooler clothing</legend>
            <label className="choice">
              <input
                type="radio"
                name="warmth-preference"
                value="neutral"
                checked={preferenceDraft.warmthPreference === 'neutral'}
                onChange={() => onDraftChange('warmthPreference', 'neutral')}
              />
              No preference
            </label>
            <label className="choice">
              <input
                type="radio"
                name="warmth-preference"
                value="warmer"
                checked={preferenceDraft.warmthPreference === 'warmer'}
                onChange={() => onDraftChange('warmthPreference', 'warmer')}
              />
              I prefer warmer clothing
            </label>
            <label className="choice">
              <input
                type="radio"
                name="warmth-preference"
                value="cooler"
                checked={preferenceDraft.warmthPreference === 'cooler'}
                onChange={() => onDraftChange('warmthPreference', 'cooler')}
              />
              I prefer cooler clothing
            </label>
          </fieldset>

          <label className="choice">
            <input
              type="checkbox"
              checked={preferenceDraft.rainProtection}
              onChange={(event) =>
                onDraftChange('rainProtection', event.target.checked)
              }
              disabled={preferencesSaving}
            />
            Include rain protection more often
          </label>

          <div className="field-group">
            <label htmlFor="clothing-style">Clothing style</label>
            <select
              id="clothing-style"
              value={preferenceDraft.clothingStyle}
              onChange={(event) => onDraftChange('clothingStyle', event.target.value)}
              disabled={preferencesSaving}
            >
              <option value="">No style preference</option>
              <option value="casual">Casual</option>
              <option value="formal">Formal</option>
              <option value="athletic">Athletic</option>
            </select>
          </div>

          {preferencesMessage && (
            <p className="status-message status-message--success" role="status">
              {preferencesMessage}
            </p>
          )}
          {preferencesSaveError && (
            <p className="status-message status-message--error" role="alert">
              {preferencesSaveError}
            </p>
          )}

          <button type="submit" className="btn btn-primary" disabled={preferencesSaving}>
            {preferencesSaving ? 'Saving preferences…' : 'Save preferences'}
          </button>
        </form>
      )}
    </section>
  )
}

function App() {
  const [currentLocation, setCurrentLocation] = useState('')
  const [destination, setDestination] = useState('')
  const [currentWeather, setCurrentWeather] = useState(null)
  const [destinationWeather, setDestinationWeather] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [recentComparisons, setRecentComparisons] = useState([])
  const [recentLoading, setRecentLoading] = useState(true)
  const [recentError, setRecentError] = useState('')
  const [accountLoading, setAccountLoading] = useState(true)
  const [accountError, setAccountError] = useState('')
  const [accountRequest, setAccountRequest] = useState(0)
  const [user, setUser] = useState(null)
  const [authMode, setAuthMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [authSubmitting, setAuthSubmitting] = useState(false)
  const [authError, setAuthError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [preferences, setPreferences] = useState(null)
  const [preferencesSaved, setPreferencesSaved] = useState(false)
  const [preferencesUpdatedAt, setPreferencesUpdatedAt] = useState(null)
  const [preferencesLoading, setPreferencesLoading] = useState(false)
  const [preferencesError, setPreferencesError] = useState('')
  const [preferencesRequest, setPreferencesRequest] = useState(0)
  const [preferenceDraft, setPreferenceDraft] = useState(EMPTY_DRAFT)
  const [preferencesSaving, setPreferencesSaving] = useState(false)
  const [preferencesMessage, setPreferencesMessage] = useState('')
  const [preferencesSaveError, setPreferencesSaveError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadRecentComparisons() {
      setRecentLoading(true)
      setRecentError('')

      try {
        const comparisons = await fetchRecentComparisons()
        if (!cancelled) {
          setRecentComparisons(comparisons)
        }
      } catch (err) {
        if (!cancelled) {
          setRecentError(
            err instanceof Error
              ? err.message
              : 'Failed to load recent comparisons.',
          )
        }
      } finally {
        if (!cancelled) {
          setRecentLoading(false)
        }
      }
    }

    loadRecentComparisons()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadAccount() {
      setAccountLoading(true)
      setAccountError('')

      try {
        const data = await fetchJson('/api/auth/me')
        if (cancelled) return

        if (data?.user) {
          setPreferencesLoading(true)
          setUser(data.user)
        } else {
          setUser(null)
          setPreferences(null)
          setPreferencesSaved(false)
          setPreferencesUpdatedAt(null)
          setPreferenceDraft(EMPTY_DRAFT)
        }
      } catch (err) {
        if (!cancelled) {
          setUser(null)
          setAccountError(
            err instanceof Error
              ? err.message
              : 'Account request failed. Please try again later.',
          )
        }
      } finally {
        if (!cancelled) {
          setAccountLoading(false)
        }
      }
    }

    loadAccount()

    return () => {
      cancelled = true
    }
  }, [accountRequest])

  const userId = user?.id ?? null

  useEffect(() => {
    let cancelled = false

    async function loadPreferences() {
      if (!userId) {
        setPreferences(null)
        setPreferencesSaved(false)
        setPreferencesUpdatedAt(null)
        setPreferenceDraft(EMPTY_DRAFT)
        setPreferencesError('')
        setPreferencesLoading(false)
        return
      }

      setPreferencesLoading(true)
      setPreferencesError('')
      setPreferencesMessage('')
      setPreferencesSaveError('')

      try {
        const data = await fetchJson('/api/preferences')
        if (cancelled) return

        setPreferences(storedPreferencesFromResponse(data))
        setPreferencesSaved(Boolean(data?.saved))
        setPreferencesUpdatedAt(data?.updatedAt ?? null)
        setPreferenceDraft(draftFromPreferences(data))
      } catch (err) {
        if (!cancelled) {
          setPreferences(null)
          setPreferencesSaved(false)
          setPreferencesUpdatedAt(null)
          setPreferencesError(
            err instanceof Error
              ? err.message
              : 'Could not load clothing preferences.',
          )
        }
      } finally {
        if (!cancelled) {
          setPreferencesLoading(false)
        }
      }
    }

    loadPreferences()

    return () => {
      cancelled = true
    }
  }, [preferencesRequest, userId])

  const recommendations = useMemo(() => {
    if (!currentWeather || !destinationWeather) return null
    if (accountLoading || (user && preferencesLoading)) return null
    return getRecommendations(
      currentWeather,
      destinationWeather,
      user ? preferences : null,
    )
  }, [
    accountLoading,
    currentWeather,
    destinationWeather,
    preferences,
    preferencesLoading,
    user,
  ])

  const recommendationsPending =
    Boolean(currentWeather && destinationWeather) &&
    (accountLoading || (Boolean(user) && preferencesLoading))

  async function handleCompareWeather(event) {
    event.preventDefault()

    const from = currentLocation.trim()
    const to = destination.trim()

    if (!from || !to) {
      setError('Please enter both a current location and a destination.')
      return
    }

    setLoading(true)
    setError('')
    setSaveMessage('')
    setSaveError('')
    setCurrentWeather(null)
    setDestinationWeather(null)

    try {
      const [currentData, destinationData] = await Promise.all([
        fetchWeather(from),
        fetchWeather(to),
      ])
      setCurrentWeather(currentData)
      setDestinationWeather(destinationData)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while fetching weather.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleSaveComparison() {
    if (!currentWeather || !destinationWeather || !recommendations) {
      return
    }

    setSaving(true)
    setSaveMessage('')
    setSaveError('')

    try {
      const response = await fetch('/api/comparisons', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentLocation: formatPlace(currentWeather.location),
          destinationLocation: formatPlace(destinationWeather.location),
          currentTemperature: currentWeather.weather.temperature,
          destinationTemperature: destinationWeather.weather.temperature,
          recommendations: buildRecommendationArray(recommendations),
        }),
      })

      let data
      try {
        data = await response.json()
      } catch {
        data = null
      }

      if (!response.ok) {
        throw new Error(data?.error || 'Failed to save comparison.')
      }

      setSaveMessage('Comparison saved successfully.')
      const comparisons = await fetchRecentComparisons()
      setRecentComparisons(comparisons)
      setRecentError('')
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Failed to save comparison.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleAuthSubmit(event) {
    event.preventDefault()

    const accountErrorMessage = validateAccount(username, password)
    if (accountErrorMessage) {
      setAuthError(accountErrorMessage)
      return
    }

    setAuthSubmitting(true)
    setAuthError('')

    const fallback = authMode === 'register'
      ? "We couldn't create your account. Please try again later."
      : "We couldn't sign you in. Please try again later."

    try {
      const data = await postAccount(
        authMode === 'register' ? '/api/auth/register' : '/api/auth/login',
        {
          username: username.trim(),
          password,
        },
        fallback,
      )
      setPassword('')
      setPreferencesLoading(true)
      setUser(data.user)
      setAccountError('')
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : fallback)
    } finally {
      setAuthSubmitting(false)
    }
  }

  async function handleLogout() {
    setLoggingOut(true)
    setAuthError('')

    try {
      await fetchJson('/api/auth/logout', { method: 'POST' })
      setUser(null)
      setPreferences(null)
      setPreferencesSaved(false)
      setPreferencesUpdatedAt(null)
      setPreferenceDraft(EMPTY_DRAFT)
      setPreferencesError('')
      setPreferencesMessage('')
      setPreferencesSaveError('')
      setPassword('')
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not log out.')
    } finally {
      setLoggingOut(false)
    }
  }

  function handleSavePreferences(event) {
    event.preventDefault()

    const draftError = validateDraft(preferenceDraft)
    if (draftError) {
      setPreferencesSaveError(draftError)
      setPreferencesMessage('')
      return
    }

    const comfort = String(preferenceDraft.comfortTemperature).trim()
    const payload = {
      comfortTemperature: comfort === '' ? null : Number(comfort),
      warmthPreference: preferenceDraft.warmthPreference,
      rainProtection: preferenceDraft.rainProtection,
      clothingStyle: preferenceDraft.clothingStyle || null,
    }

    setPreferencesSaving(true)
    setPreferencesMessage('')
    setPreferencesSaveError('')

    fetchJson('/api/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((data) => {
        setPreferences(storedPreferencesFromResponse(data))
        setPreferencesSaved(true)
        setPreferencesUpdatedAt(data?.updatedAt ?? null)
        setPreferenceDraft(draftFromPreferences(data))
        setPreferencesMessage(
          'Preferences saved. Clothing recommendations now use these settings.',
        )
      })
      .catch((err) => {
        setPreferencesSaveError(
          err instanceof Error ? err.message : 'Could not save clothing preferences.',
        )
      })
      .finally(() => {
        setPreferencesSaving(false)
      })
  }

  const canSave =
    Boolean(currentWeather && destinationWeather && recommendations) && !loading

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">WeatherWear</h1>
        <p className="app-tagline">Compare conditions. Dress for your destination.</p>
      </header>

      <ProfilePanel
        accountLoading={accountLoading}
        accountError={accountError}
        user={user}
        authMode={authMode}
        username={username}
        password={password}
        authSubmitting={authSubmitting}
        authError={authError}
        loggingOut={loggingOut}
        preferencesLoading={preferencesLoading}
        preferencesError={preferencesError}
        preferencesSaved={preferencesSaved}
        preferencesUpdatedAt={preferencesUpdatedAt}
        preferenceDraft={preferenceDraft}
        preferencesSaving={preferencesSaving}
        preferencesMessage={preferencesMessage}
        preferencesSaveError={preferencesSaveError}
        onRetryAccount={() => setAccountRequest((value) => value + 1)}
        onAuthModeChange={(mode) => {
          setAuthMode(mode)
          setAuthError('')
        }}
        onUsernameChange={setUsername}
        onPasswordChange={setPassword}
        onAuthSubmit={handleAuthSubmit}
        onLogout={handleLogout}
        onRetryPreferences={() => setPreferencesRequest((value) => value + 1)}
        onDraftChange={(field, value) => {
          setPreferenceDraft((current) => ({ ...current, [field]: value }))
          setPreferencesSaveError('')
        }}
        onSavePreferences={handleSavePreferences}
      />

      <form className="location-form" onSubmit={handleCompareWeather}>
        <div className="field-group">
          <label htmlFor="current-location">Current Location</label>
          <input
            id="current-location"
            type="text"
            placeholder="Enter your current location"
            value={currentLocation}
            onChange={(event) => setCurrentLocation(event.target.value)}
            disabled={loading}
          />
        </div>

        <div className="field-group">
          <label htmlFor="destination">Destination</label>
          <input
            id="destination"
            type="text"
            placeholder="Enter your destination"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            disabled={loading}
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Comparing…' : 'Compare Weather'}
        </button>
      </form>

      {loading && (
        <p className="status-message" role="status">
          Loading weather for both locations…
        </p>
      )}

      {error && (
        <p className="status-message status-message--error" role="alert">
          {error}
        </p>
      )}

      <section className="weather-cards" aria-label="Weather comparison">
        <WeatherCard title="Current Location" data={currentWeather} />
        <WeatherCard title="Destination" data={destinationWeather} />
      </section>

      <section className="recommendations" aria-label="Clothing recommendations">
        <h2>What Should I Wear?</h2>
        {recommendationsPending && (
          <p className="status-message" role="status">
            {accountLoading
              ? 'Checking your account before preparing recommendations…'
              : 'Loading your saved preferences before preparing recommendations…'}
          </p>
        )}
        {recommendations ? (
          <div className="recommendations-body recommendations-body--filled">
            {recommendations.comparison && (
              <p className="recommendations-comparison">
                {recommendations.comparison}
              </p>
            )}
            <ul className="recommendations-list">
              {recommendations.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {user && preferencesSaved && (
              <p className="field-hint">Using your saved clothing preferences.</p>
            )}
          </div>
        ) : (
          <div className="recommendations-body" />
        )}

        {canSave && (
          <div className="save-comparison">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveComparison}
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save Comparison'}
            </button>
            {saveMessage && (
              <p className="status-message status-message--success" role="status">
                {saveMessage}
              </p>
            )}
            {saveError && (
              <p className="status-message status-message--error" role="alert">
                {saveError}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="recent-comparisons" aria-label="Recent comparisons">
        <h2>Recent Comparisons</h2>
        {recentLoading && (
          <p className="status-message" role="status">
            Loading recent comparisons…
          </p>
        )}
        {!recentLoading && recentError && (
          <p className="status-message status-message--error" role="alert">
            {recentError}
          </p>
        )}
        {!recentLoading && !recentError && recentComparisons.length === 0 && (
          <p className="status-message">
            No saved comparisons yet. Compare two locations and save one to see
            it here.
          </p>
        )}
        {!recentLoading && !recentError && recentComparisons.length > 0 && (
          <ul className="recent-list">
            {recentComparisons.map((comparison) => (
              <li key={comparison.id} className="recent-item">
                <p className="recent-route">
                  <span>{comparison.currentLocation}</span>
                  <span className="recent-arrow" aria-hidden="true">
                    →
                  </span>
                  <span>{comparison.destinationLocation}</span>
                </p>
                <dl className="recent-details">
                  <div>
                    <dt>Current temp</dt>
                    <dd>{comparison.currentTemperature}&deg;F</dd>
                  </div>
                  <div>
                    <dt>Destination temp</dt>
                    <dd>{comparison.destinationTemperature}&deg;F</dd>
                  </div>
                  <div>
                    <dt>Saved</dt>
                    <dd>{formatSavedDate(comparison.createdAt)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export default App
