import { useEffect, useMemo, useState } from 'react'
import { messageFromAccountResponse, validatePassword, validateUsername } from '../lib/accountValidation.js'
import { buildPackingPlan, getRecommendations, PACKING_CATEGORIES } from './utils/recommendations'
import { COMPARISON_PAGE_SIZE, pageEntries, previewEntries } from './utils/sectionPaging.js'
import TripPlanner from './TripPlanner.jsx'
import './App.css'

const EMPTY_DRAFT = {
  comfortTemperature: '',
  warmthPreference: 'neutral',
  rainProtection: false,
  clothingStyle: '',
}

const EMPTY_WARDROBE_DRAFT = {
  name: '',
  category: 'top',
  warmthLevel: 'medium',
  rainProtection: false,
  clothingStyle: 'versatile',
}

const WARDROBE_CATEGORIES = [
  { id: 'top', label: 'Tops' },
  { id: 'bottom', label: 'Bottoms' },
  { id: 'outerwear', label: 'Outerwear' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'accessory', label: 'Accessories' },
]

const WARDROBE_WARMTH = [
  { id: 'light', label: 'Light' },
  { id: 'medium', label: 'Medium' },
  { id: 'heavy', label: 'Heavy' },
]

const WARDROBE_STYLES = [
  { id: 'casual', label: 'Casual' },
  { id: 'formal', label: 'Formal' },
  { id: 'athletic', label: 'Athletic' },
  { id: 'versatile', label: 'Versatile' },
]

function wardrobeOptionLabel(options, id) {
  return options.find((option) => option.id === id)?.label || id
}

function validateWardrobeDraft(draft) {
  const name = typeof draft.name === 'string' ? draft.name.trim() : ''
  if (!name || name.length > 80) {
    return 'Clothing name must be 1–80 characters.'
  }
  if (!WARDROBE_CATEGORIES.some((category) => category.id === draft.category)) {
    return 'Choose a category: top, bottom, outerwear, shoes, or accessory.'
  }
  if (!WARDROBE_WARMTH.some((level) => level.id === draft.warmthLevel)) {
    return 'Choose a warmth level: light, medium, or heavy.'
  }
  if (typeof draft.rainProtection !== 'boolean') {
    return 'Choose whether this item has rain protection.'
  }
  if (!WARDROBE_STYLES.some((style) => style.id === draft.clothingStyle)) {
    return 'Choose a clothing style: casual, formal, athletic, or versatile.'
  }
  return ''
}

function recommendationPendingMessage({
  accountLoading,
  preferencesLoading,
  wardrobeLoading,
}) {
  if (accountLoading) {
    return 'Checking your account before preparing recommendations…'
  }
  if (preferencesLoading && wardrobeLoading) {
    return 'Loading your saved preferences and wardrobe before preparing recommendations…'
  }
  if (preferencesLoading) {
    return 'Loading your saved preferences before preparing recommendations…'
  }
  return 'Loading your wardrobe before preparing recommendations…'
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

function recommendationMeta(text) {
  const value = text.toLowerCase()
  if (value.startsWith('from your wardrobe,')) {
    if (value.endsWith(' for rain.')) return { label: 'Wardrobe', tone: 'rain' }
    return { label: 'Wardrobe', tone: 'wardrobe' }
  }
  if (value.includes('umbrella') || value.includes('rain')) {
    return { label: 'Rain', tone: 'rain' }
  }
  if (value.includes('sunscreen') || value.includes('sunglasses')) {
    return { label: 'Sun', tone: 'sun' }
  }
  if (value.includes('wind')) {
    return { label: 'Wind', tone: 'wind' }
  }
  if (
    value.includes('casual') ||
    value.includes('formal') ||
    value.includes('athletic')
  ) {
    return { label: 'Style', tone: 'style' }
  }
  return { label: 'Clothing', tone: 'clothing' }
}

function PackingGroups({ plan, variant }) {
  const filled = PACKING_CATEGORIES.filter(
    (category) => plan.groups[category.id].length > 0,
  )
  const Heading = variant === 'saved' ? 'h4' : 'h3'

  if (filled.length === 0) {
    return (
      <p className="field-hint">No packing items were stored with this comparison.</p>
    )
  }

  return (
    <div className={`packing-groups packing-groups--${variant}`}>
      {filled.map((category) => (
        <section key={category.id} className="packing-group" aria-label={category.label}>
          <Heading>{category.label}</Heading>
          {variant === 'saved' ? (
            <ul className="saved-plan-list">
              {plan.groups[category.id].map((item, index) => (
                <li key={`${item}-${index}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <ul className="recommendations-list">
              {plan.groups[category.id].map((item, index) => {
                const meta = recommendationMeta(item)
                return (
                  <li key={`${item}-${index}`} className={`recommend-card recommend-card--${meta.tone}`}>
                    <span className={`recommend-badge recommend-badge--${meta.tone}`}>
                      {meta.label}
                    </span>
                    <p>{item}</p>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}

function ConditionIcon({ condition }) {
  return (
    <span className={`condition-badge condition-badge--${condition.toLowerCase()}`}>
      <svg
        className="condition-icon"
        viewBox="0 0 48 48"
        aria-hidden="true"
        focusable="false"
      >
        {condition === 'Clear' && (
          <>
            <circle cx="24" cy="24" r="8" />
            <path d="M24 6v5M24 37v5M6 24h5M37 24h5M11 11l3.5 3.5M33.5 33.5 37 37M37 11l-3.5 3.5M14.5 33.5 11 37" />
          </>
        )}
        {condition === 'Rain' && (
          <>
            <path d="M16 30h16a8 8 0 0 0 1.2-15.9 11 11 0 0 0-21.2 3A7 7 0 0 0 16 30Z" />
            <path d="M18 34l-2 6M24 34l-2 6M30 34l-2 6" />
          </>
        )}
        {condition === 'Snow' && (
          <>
            <path d="M16 28h16a8 8 0 0 0 1.2-15.9 11 11 0 0 0-21.2 3A7 7 0 0 0 16 28Z" />
            <path d="M18 34v6M15.5 35.8l5 2.8M15.5 38.2l5-2.8M30 34v6M27.5 35.8l5 2.8M27.5 38.2l5-2.8" />
          </>
        )}
        {condition !== 'Clear' && condition !== 'Rain' && condition !== 'Snow' && (
          <>
            <path d="M17 31h16a8 8 0 0 0 .8-16 11 11 0 0 0-20.6 2.6A6.5 6.5 0 0 0 17 31Z" />
            <path d="M14 24h8" />
          </>
        )}
      </svg>
    </span>
  )
}

function WeatherCard({ title, data }) {
  if (!data) {
    return (
      <article className="weather-card weather-card--empty">
        <header className="weather-card-top">
          <h2>{title}</h2>
          <ConditionIcon condition="Cloudy" />
        </header>
        <div className="weather-card-body">
          <p className="empty-copy">
            Weather details will appear here after you compare locations.
          </p>
        </div>
      </article>
    )
  }

  const { location, weather } = data
  const condition = getWeatherCondition(weather.weatherCode)

  return (
    <article className={`weather-card weather-card--${condition.toLowerCase()}`}>
      <header className="weather-card-top">
        <div>
          <h2>{title}</h2>
          <p className="weather-place">{formatPlace(location)}</p>
        </div>
        <ConditionIcon condition={condition} />
      </header>
      <div className="weather-card-body weather-card-body--filled">
        <p className="weather-condition">{condition}</p>
        <dl className="weather-details">
          <div className="stat-temp">
            <dt>Temperature</dt>
            <dd>
              {weather.temperature}
              <span className="temp-unit">&deg;F</span>
            </dd>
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

function wardrobeLevel(count) {
  if (count <= 0) return 'empty'
  if (count <= 3) return 'few'
  if (count <= 6) return 'some'
  return 'full'
}

function wardrobeSummary(count) {
  if (count <= 0) return 'Your wardrobe is empty.'
  if (count === 1) return '1 piece is hanging in your wardrobe.'
  if (count <= 3) return `${count} pieces are hanging in your wardrobe.`
  if (count <= 6) return `${count} pieces are filling your wardrobe.`
  return `Your wardrobe is full with ${count} pieces.`
}

function WardrobeShelf({ items }) {
  const count = items.length
  const level = wardrobeLevel(count)

  return (
    <figure className={`closet closet--${level}`}>
      <figcaption className="closet-summary">{wardrobeSummary(count)}</figcaption>
      <div className="closet-frame" aria-hidden="true">
        <div className="closet-bay closet-bay--hang">
          <span className="closet-rod" />
          <span className="closet-hook closet-hook--1" />
          <span className="closet-hook closet-hook--2" />
          <span className="closet-hook closet-hook--3" />
          <span className="closet-garment closet-garment--shirt closet-piece closet-piece--few" />
          <span className="closet-garment closet-garment--jacket closet-piece closet-piece--few" />
          <span className="closet-garment closet-garment--shirt closet-garment--light closet-piece closet-piece--some" />
          <span className="closet-garment closet-garment--jacket closet-garment--gold closet-piece closet-piece--some" />
          <span className="closet-garment closet-garment--shirt closet-piece closet-piece--full" />
          <span className="closet-garment closet-garment--jacket closet-garment--light closet-piece closet-piece--full" />
        </div>
        <div className="closet-bay closet-bay--store">
          <div className="closet-shelf">
            <span className="closet-stack closet-piece closet-piece--few" />
            <span className="closet-stack closet-stack--light closet-piece closet-piece--few" />
            <span className="closet-stack closet-stack--gold closet-piece closet-piece--full" />
          </div>
          <div className="closet-shelf">
            <span className="closet-stack closet-stack--gold closet-piece closet-piece--few" />
            <span className="closet-stack closet-piece closet-piece--some" />
            <span className="closet-stack closet-stack--light closet-piece closet-piece--full" />
          </div>
          <div className="closet-shelf closet-shelf--shoes">
            <span className="closet-shoes closet-piece closet-piece--some" />
            <span className="closet-shoes closet-shoes--light closet-piece closet-piece--full" />
          </div>
        </div>
        <div className="closet-drawers">
          <span />
          <span />
          <span />
        </div>
      </div>
    </figure>
  )
}

function WardrobeSection({
  loading,
  error,
  items,
  draft,
  editingId,
  saving,
  message,
  saveError,
  deletingId,
  onRetry,
  onDraftChange,
  onSubmit,
  onEdit,
  onCancelEdit,
  onDelete,
}) {
  const [expandedCategories, setExpandedCategories] = useState({})
  useEffect(() => {
    if (!editingId) return
    document.getElementById('wardrobe-name')?.focus()
  }, [editingId])

  const grouped = WARDROBE_CATEGORIES.map((category) => {
    const categoryItems = items
      .filter((item) => item.category === category.id)
      .sort((a, b) => {
        const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
        if (byName !== 0) return byName
        return String(a.id).localeCompare(String(b.id))
      })
    return { ...category, items: categoryItems }
  }).filter((category) => category.items.length > 0)

  return (
    <div className="wardrobe-section">
      <p className="field-hint">
        Save clothes you own. WeatherWear uses them in outfit recommendations when
        they fit the weather, your warmth preference, rain protection, and style.
      </p>

      {loading && (
        <p className="status-message" role="status">
          Loading your wardrobe…
        </p>
      )}

      {!loading && error && (
        <>
          <p className="status-message status-message--error" role="alert">
            {error} Recommendations are using the standard clothing rules until
            your wardrobe loads.
          </p>
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            Try again
          </button>
        </>
      )}

      {!loading && !error && (
        <>
          <WardrobeShelf items={items} />
          <form className="location-form settings-form" onSubmit={onSubmit}>
            <h4 className="auth-title">
              {editingId ? 'Edit clothing item' : 'Add a clothing item'}
            </h4>

            <div className="field-group">
              <label htmlFor="wardrobe-name">Clothing name</label>
              <input
                id="wardrobe-name"
                type="text"
                maxLength={80}
                autoComplete="off"
                placeholder="Black hoodie"
                value={draft.name}
                onChange={(event) => onDraftChange('name', event.target.value)}
                disabled={saving}
              />
            </div>

            <div className="field-group">
              <label htmlFor="wardrobe-category">Category</label>
              <select
                id="wardrobe-category"
                value={draft.category}
                onChange={(event) => onDraftChange('category', event.target.value)}
                disabled={saving}
              >
                {WARDROBE_CATEGORIES.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="wardrobe-warmth">Warmth level</label>
              <select
                id="wardrobe-warmth"
                value={draft.warmthLevel}
                onChange={(event) => onDraftChange('warmthLevel', event.target.value)}
                disabled={saving}
              >
                {WARDROBE_WARMTH.map((level) => (
                  <option key={level.id} value={level.id}>
                    {level.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="choice choice--toggle">
              <input
                type="checkbox"
                checked={draft.rainProtection}
                onChange={(event) => onDraftChange('rainProtection', event.target.checked)}
                disabled={saving}
              />
              Rain protection
            </label>

            <div className="field-group">
              <label htmlFor="wardrobe-style">Clothing style</label>
              <select
                id="wardrobe-style"
                value={draft.clothingStyle}
                onChange={(event) => onDraftChange('clothingStyle', event.target.value)}
                disabled={saving}
              >
                {WARDROBE_STYLES.map((style) => (
                  <option key={style.id} value={style.id}>
                    {style.label}
                  </option>
                ))}
              </select>
            </div>

            {message && (
              <p className="status-message status-message--success" role="status">
                {message}
              </p>
            )}
            {saveError && (
              <p className="status-message status-message--error" role="alert">
                {saveError}
              </p>
            )}

            <button type="submit" className="btn btn-primary" disabled={saving || Boolean(deletingId)}>
              {saving
                ? editingId
                  ? 'Saving changes…'
                  : 'Adding item…'
                : editingId
                  ? 'Save changes'
                  : 'Add to wardrobe'}
            </button>
            {editingId && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onCancelEdit}
                disabled={saving}
              >
                Cancel
              </button>
            )}
          </form>

          {items.length === 0 && (
            <p className="status-message">
              No clothing items saved yet. Add pieces you own and WeatherWear will
              use them when they fit the forecast.
            </p>
          )}

          {grouped.length > 0 && (
            <div className="wardrobe-groups">
              {grouped.map((category) => {
                const expanded = Boolean(expandedCategories[category.id])
                const preview = previewEntries(category.items, { expanded })
                return (
                <section key={category.id} className="wardrobe-group" aria-label={category.label}>
                  <h4>{category.label}</h4>
                  <ul className="wardrobe-list">
                    {preview.items.map((item) => (
                      <li key={item.id} className="wardrobe-card">
                        <p className="wardrobe-name">{item.name}</p>
                        <p className="wardrobe-meta">
                          {wardrobeOptionLabel(WARDROBE_WARMTH, item.warmthLevel)} warmth
                          {' · '}
                          {wardrobeOptionLabel(WARDROBE_STYLES, item.clothingStyle)}
                          {' · '}
                          {item.rainProtection ? 'Rain protection' : 'No rain protection'}
                        </p>
                        <div className="wardrobe-actions">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => onEdit(item)}
                            disabled={saving || deletingId === item.id}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => onDelete(item)}
                            disabled={saving || deletingId !== null}
                          >
                            {deletingId === item.id ? 'Removing…' : 'Delete'}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {preview.canExpand && (
                    <button
                      type="button"
                      className="btn btn-secondary wardrobe-more"
                      aria-expanded={expanded}
                      onClick={() => setExpandedCategories((current) => ({
                        ...current,
                        [category.id]: !expanded,
                      }))}
                    >
                      {expanded ? 'Show fewer' : `View more (${preview.hiddenCount})`}
                    </button>
                  )}
                </section>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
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
  detailsOpen,
  onToggleDetails,
}) {
  return (
    <section className="panel section-target" id="account" aria-label="Account">
      <header className="panel-header">
        <h2>Account</h2>
        <p className="panel-subtitle">
          {user
            ? 'Account, preferences, and wardrobe'
            : 'Account and clothing preferences'}
        </p>
      </header>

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
          <div className="account-identity-wrap">
            <span className="avatar" aria-hidden="true">
              {user.username.slice(0, 1).toUpperCase()}
            </span>
            <p className="account-identity">Signed in as {user.username}</p>
          </div>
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
        <form className="location-form settings-form" onSubmit={onAuthSubmit}>
          <h3 className="auth-title">
            {authMode === 'register' ? 'Create an account' : 'Sign in'}
          </h3>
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

      {!accountLoading && user && preferencesError && (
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

      {!accountLoading && user && !preferencesError && (
        <button
          type="button"
          className="btn btn-secondary"
          aria-expanded={detailsOpen}
          aria-controls="account-details"
          onClick={onToggleDetails}
        >
          {detailsOpen ? 'Hide clothing preferences' : 'Show clothing preferences'}
        </button>
      )}

      {!accountLoading && user && !preferencesError && detailsOpen && (
        <div id="account-details" className="account-details">
      {preferencesLoading && (
        <p className="status-message" role="status">
          Loading your clothing preferences…
        </p>
      )}

      {!preferencesLoading && (
        <form className="location-form settings-form" onSubmit={onSavePreferences}>
          <h3 className="auth-title">Clothing preferences</h3>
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

          <label className="choice choice--toggle">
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
        </div>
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
  const [wardrobeItems, setWardrobeItems] = useState([])
  const [wardrobeLoading, setWardrobeLoading] = useState(false)
  const [wardrobeError, setWardrobeError] = useState('')
  const [wardrobeRequest, setWardrobeRequest] = useState(0)
  const [wardrobeDraft, setWardrobeDraft] = useState(EMPTY_WARDROBE_DRAFT)
  const [wardrobeEditingId, setWardrobeEditingId] = useState(null)
  const [wardrobeSaving, setWardrobeSaving] = useState(false)
  const [wardrobeMessage, setWardrobeMessage] = useState('')
  const [wardrobeSaveError, setWardrobeSaveError] = useState('')
  const [wardrobeDeletingId, setWardrobeDeletingId] = useState(null)
  const [accountDetailsOpen, setAccountDetailsOpen] = useState(false)
  const [comparisonPage, setComparisonPage] = useState(0)
  const [showAllComparisons, setShowAllComparisons] = useState(false)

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
          setWardrobeLoading(true)
          setUser(data.user)
        } else {
          setUser(null)
          setPreferences(null)
          setPreferencesSaved(false)
          setPreferencesUpdatedAt(null)
          setPreferenceDraft(EMPTY_DRAFT)
          setWardrobeItems([])
          setWardrobeError('')
          setWardrobeDraft(EMPTY_WARDROBE_DRAFT)
          setWardrobeEditingId(null)
          setWardrobeLoading(false)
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

  useEffect(() => {
    let cancelled = false

    async function loadWardrobe() {
      if (!userId) {
        setWardrobeItems([])
        setWardrobeError('')
        setWardrobeDraft(EMPTY_WARDROBE_DRAFT)
        setWardrobeEditingId(null)
        setWardrobeMessage('')
        setWardrobeSaveError('')
        setWardrobeLoading(false)
        return
      }

      setWardrobeLoading(true)
      setWardrobeError('')
      setWardrobeMessage('')
      setWardrobeSaveError('')
      setWardrobeDraft(EMPTY_WARDROBE_DRAFT)
      setWardrobeEditingId(null)

      try {
        const data = await fetchJson('/api/wardrobe')
        if (cancelled) return
        setWardrobeItems(Array.isArray(data?.items) ? data.items : [])
      } catch (err) {
        if (!cancelled) {
          setWardrobeItems([])
          setWardrobeError(
            err instanceof Error ? err.message : 'Could not load your wardrobe.',
          )
        }
      } finally {
        if (!cancelled) {
          setWardrobeLoading(false)
        }
      }
    }

    loadWardrobe()

    return () => {
      cancelled = true
    }
  }, [userId, wardrobeRequest])

  const recommendations = useMemo(() => {
    if (!currentWeather || !destinationWeather) return null
    if (accountLoading || (user && (preferencesLoading || wardrobeLoading))) return null
    return getRecommendations(
      currentWeather,
      destinationWeather,
      user ? preferences : null,
      user && !wardrobeError ? wardrobeItems : [],
    )
  }, [
    accountLoading,
    currentWeather,
    destinationWeather,
    preferences,
    preferencesLoading,
    user,
    wardrobeError,
    wardrobeItems,
    wardrobeLoading,
  ])

  const recommendationsPending =
    Boolean(currentWeather && destinationWeather) &&
    (accountLoading || (Boolean(user) && (preferencesLoading || wardrobeLoading)))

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

      setSaveMessage('Comparison saved successfully. The packing plan is stored with it.')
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
      setWardrobeLoading(true)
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
      setWardrobeItems([])
      setWardrobeError('')
      setWardrobeDraft(EMPTY_WARDROBE_DRAFT)
      setWardrobeEditingId(null)
      setWardrobeMessage('')
      setWardrobeSaveError('')
      setWardrobeDeletingId(null)
      setWardrobeLoading(false)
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

  function handleWardrobeDraftChange(field, value) {
    setWardrobeDraft((current) => ({ ...current, [field]: value }))
    setWardrobeSaveError('')
  }

  function handleEditWardrobe(item) {
    setWardrobeEditingId(item.id)
    setWardrobeDraft({
      name: item.name,
      category: item.category,
      warmthLevel: item.warmthLevel,
      rainProtection: Boolean(item.rainProtection),
      clothingStyle: item.clothingStyle,
    })
    setWardrobeMessage('')
    setWardrobeSaveError('')
  }

  function handleCancelWardrobeEdit() {
    setWardrobeEditingId(null)
    setWardrobeDraft(EMPTY_WARDROBE_DRAFT)
    setWardrobeSaveError('')
  }

  function handleSaveWardrobe(event) {
    event.preventDefault()

    const draftError = validateWardrobeDraft(wardrobeDraft)
    if (draftError) {
      setWardrobeSaveError(draftError)
      setWardrobeMessage('')
      return
    }

    const editingId = wardrobeEditingId
    const payload = {
      name: wardrobeDraft.name.trim(),
      category: wardrobeDraft.category,
      warmthLevel: wardrobeDraft.warmthLevel,
      rainProtection: wardrobeDraft.rainProtection,
      clothingStyle: wardrobeDraft.clothingStyle,
    }
    if (editingId) payload.id = editingId

    setWardrobeSaving(true)
    setWardrobeMessage('')
    setWardrobeSaveError('')

    fetchJson('/api/wardrobe', {
      method: editingId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((item) => {
        setWardrobeItems((current) => (
          editingId
            ? current.map((entry) => (entry.id === item.id ? item : entry))
            : [...current, item]
        ))
        setWardrobeDraft(EMPTY_WARDROBE_DRAFT)
        setWardrobeEditingId(null)
        setWardrobeMessage(
          editingId
            ? 'Wardrobe item updated. Recommendations will use this change.'
            : 'Added to your wardrobe. Recommendations will use this item when it fits the weather.',
        )
      })
      .catch((err) => {
        setWardrobeSaveError(
          err instanceof Error ? err.message : 'Could not save that clothing item.',
        )
      })
      .finally(() => {
        setWardrobeSaving(false)
      })
  }

  async function handleDeleteWardrobe(item) {
    if (!window.confirm(`Remove ${item.name} from your wardrobe?`)) return

    setWardrobeDeletingId(item.id)
    setWardrobeSaveError('')

    try {
      await fetchJson(`/api/wardrobe?id=${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      })
      setWardrobeItems((current) => current.filter((entry) => entry.id !== item.id))
      if (wardrobeEditingId === item.id) {
        setWardrobeEditingId(null)
        setWardrobeDraft(EMPTY_WARDROBE_DRAFT)
      }
      setWardrobeMessage(`Removed ${item.name} from your wardrobe.`)
    } catch (err) {
      setWardrobeSaveError(
        err instanceof Error ? err.message : 'Could not remove that clothing item.',
      )
    } finally {
      setWardrobeDeletingId(null)
    }
  }

  const canSave =
    Boolean(currentWeather && destinationWeather && recommendations) && !loading

  const comparisonWindow = pageEntries(recentComparisons, {
    page: comparisonPage,
    pageSize: COMPARISON_PAGE_SIZE,
    showAll: showAllComparisons,
  })

  function goToSection(id) {
    if (id === 'account') setAccountDetailsOpen(true)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="page">
      <a className="skip-link" href="#planner">
        Skip to location comparison
      </a>

      <header className="hero">
        <div className="hero-art" aria-hidden="true">
          <span className="sun" />
          <span className="cloud cloud-a" />
          <span className="cloud cloud-b" />
        </div>
        <div className="hero-inner">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 48 48" focusable="false">
                <circle cx="20" cy="16" r="6" />
                <path d="M8 16h4M28 16h4M20 4v4M20 24v4M11 7l2.5 2.5M26.5 22.5 29 25M29 7l-2.5 2.5M13.5 22.5 11 25" />
                <path d="M18 38h18a7 7 0 0 0 .6-14 10 10 0 0 0-19.2 2.4A6 6 0 0 0 18 38Z" />
              </svg>
            </span>
            <div>
              <p className="eyebrow">Weather planning</p>
              <h1 className="app-title">WeatherWear</h1>
            </div>
          </div>
          <p className="app-tagline">Compare conditions. Dress for your destination.</p>
          <p className="hero-copy">
            Check the forecast where you are and where you are headed, then get a
            clear packing list for the trip. Save clothing preferences and the
            clothes you own so the next comparison can use your wardrobe.
          </p>
          <ul className="hero-points">
            <li>
              <span className="step-num" aria-hidden="true">1</span>
              Compare two places
            </li>
            <li>
              <span className="step-num" aria-hidden="true">2</span>
              Read both forecasts
            </li>
            <li>
              <span className="step-num" aria-hidden="true">3</span>
              Pack for the destination
            </li>
          </ul>
        </div>
      </header>

      <main className="app">
        <nav className="section-nav" aria-label="Page sections">
          {[
            ['planner', 'Compare Weather'],
            ['trip-planner', 'Trip Planner'],
            ['wardrobe', 'Wardrobe'],
            ['saved-comparisons', 'Saved Comparisons'],
            ['account', 'Account'],
          ].map(([id, label]) => (
            <button key={id} type="button" onClick={() => goToSection(id)}>
              {label}
            </button>
          ))}
        </nav>

        <section className="planner section-target" id="planner" aria-labelledby="planner-heading">
          <div className="planner-intro">
            <h2 id="planner-heading">Plan your outfit</h2>
            <p>Enter both places to compare today&apos;s weather.</p>
          </div>
          <form
            className="location-form planner-form"
            onSubmit={handleCompareWeather}
            aria-describedby={error ? 'compare-error' : undefined}
          >
            <div className="planner-fields">
              <div className="field-group planner-field">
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

              <div className="planner-bridge" aria-hidden="true">
                <span>to</span>
              </div>

              <div className="field-group planner-field">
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
                <span>{loading ? 'Comparing…' : 'Compare Weather'}</span>
                {!loading && (
                  <svg className="btn-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                    <path d="M4 10h12M12 5l5 5-5 5" />
                  </svg>
                )}
              </button>
            </div>
          </form>

          {loading && (
            <p className="status-message" role="status">
              Loading weather for both locations…
            </p>
          )}

          {error && (
            <p id="compare-error" className="status-message status-message--error" role="alert">
              {error}
            </p>
          )}
        </section>

        <section className="weather-cards" aria-label="Weather comparison">
          <WeatherCard title="Current Location" data={currentWeather} />
          <p className="weather-vs" aria-hidden="true">vs</p>
          <WeatherCard title="Destination" data={destinationWeather} />
        </section>

        <section className="recommendations" aria-label="Clothing recommendations">
          <div className="recommendations-header">
            <p className="eyebrow">Outfit guidance</p>
            <h2>What Should I Wear?</h2>
            <p className="recommendations-lead">
              Suggestions follow the destination forecast, how it compares with
              where you are now, and any clothing preferences or wardrobe items
              saved on your account.
            </p>
          </div>
          {recommendationsPending && (
            <p className="status-message" role="status">
              {recommendationPendingMessage({
                accountLoading,
                preferencesLoading,
                wardrobeLoading,
              })}
            </p>
          )}
          {recommendations ? (
            <div className="recommendations-body recommendations-body--filled">
              {recommendations.comparison && (
                <p className="recommendations-comparison">
                  {recommendations.comparison}
                </p>
              )}
              <PackingGroups plan={buildPackingPlan(recommendations)} variant="live" />
              {recommendations.usesWardrobe && (
                <p className="field-hint">Using items from your wardrobe.</p>
              )}
              {user && preferencesSaved && (
                <p className="field-hint">Using your saved clothing preferences.</p>
              )}
            </div>
          ) : (
            <div
              className={`recommendations-body${
                recommendationsPending ? ' recommendations-body--pending' : ''
              }`}
            >
              {!recommendationsPending && (
                <p className="empty-copy">
                  Compare a current location and a destination to see what to wear.
                </p>
              )}
            </div>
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
              <p className="field-hint">
                Saving keeps this packing plan with the comparison.
              </p>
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

        {!accountLoading && user && <TripPlanner userId={user.id} />}
        {!accountLoading && !user && (
          <section id="trip-planner" className="panel trip-planner section-target" aria-labelledby="trip-planner-heading">
            <header className="panel-header">
              <h2 id="trip-planner-heading">Trip packing planner</h2>
              <p className="panel-subtitle">A day-by-day forecast and packing list</p>
            </header>
            <p className="field-hint">
              Sign in to plan a multi-day trip from your wardrobe and the destination forecast.
            </p>
          </section>
        )}

        <section className="panel wardrobe-panel section-target" id="wardrobe" aria-labelledby="wardrobe-heading">
          <header className="panel-header">
            <h2 id="wardrobe-heading">Digital wardrobe</h2>
            <p className="panel-subtitle">Clothes WeatherWear can recommend</p>
          </header>
          {user ? (
            <WardrobeSection
              loading={wardrobeLoading}
              error={wardrobeError}
              items={wardrobeItems}
              draft={wardrobeDraft}
              editingId={wardrobeEditingId}
              saving={wardrobeSaving}
              message={wardrobeMessage}
              saveError={wardrobeSaveError}
              deletingId={wardrobeDeletingId}
              onRetry={() => setWardrobeRequest((value) => value + 1)}
              onDraftChange={handleWardrobeDraftChange}
              onSubmit={handleSaveWardrobe}
              onEdit={handleEditWardrobe}
              onCancelEdit={handleCancelWardrobeEdit}
              onDelete={handleDeleteWardrobe}
            />
          ) : (
            <>
              <WardrobeShelf items={[]} />
              <p className="field-hint">Sign in to save the clothes you own.</p>
            </>
          )}
        </section>

        <div className="dashboard-grid">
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
            detailsOpen={accountDetailsOpen}
            onToggleDetails={() => setAccountDetailsOpen((open) => !open)}
          />

          <section className="recent-comparisons section-target" id="saved-comparisons" aria-label="Recent comparisons">
            <header className="panel-header">
              <h2>Recent Comparisons</h2>
              <p className="panel-subtitle">A timeline of trips you saved</p>
            </header>
            {!accountLoading && !user && !recentLoading && !recentError && recentComparisons.length > 0 && (
              <p className="field-hint">
                Sign in to view the packing plan saved with each comparison.
              </p>
            )}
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
              <>
                <ol className="recent-list">
                  {comparisonWindow.items.map((comparison) => {
                    const packingPlan = user
                      ? buildPackingPlan(comparison.recommendations)
                      : null

                    return (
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
                      {packingPlan && (
                        <div className="saved-plan">
                          <h3>Packing plan</h3>
                          {packingPlan.summary && (
                            <p className="saved-plan-summary">{packingPlan.summary}</p>
                          )}
                          <PackingGroups plan={packingPlan} variant="saved" />
                        </div>
                      )}
                      </li>
                    )
                  })}
                </ol>
                {recentComparisons.length > COMPARISON_PAGE_SIZE && (
                  <div className="section-pager">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setComparisonPage(comparisonWindow.page - 1)}
                      disabled={!comparisonWindow.canPrevious}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      aria-pressed={showAllComparisons}
                      onClick={() => {
                        setShowAllComparisons((current) => !current)
                        setComparisonPage(0)
                      }}
                    >
                      {showAllComparisons ? 'Show 3' : 'View all'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setComparisonPage(comparisonWindow.page + 1)}
                      disabled={!comparisonWindow.canNext}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <footer className="app-footer">
          <p>WeatherWear compares today&apos;s conditions and suggests what to pack.</p>
        </footer>
      </main>
    </div>
  )
}

export default App
