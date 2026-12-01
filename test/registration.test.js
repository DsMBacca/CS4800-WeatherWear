import assert from 'node:assert/strict'
import test from 'node:test'
import { accountFailure, safeErrorLog } from '../lib/accountErrors.js'
import {
  messageFromAccountResponse,
  parseRegistration,
  validatePassword,
} from '../lib/accountValidation.js'
import { hashPassword, insertUser, verifyPassword } from '../lib/auth.js'

const symbolPassword = 'P@ss w0rd!'

test('accepts a password that contains special characters', () => {
  assert.equal(validatePassword(symbolPassword), '')
  assert.equal(validatePassword('!@#$%^&*'), '')

  const parsed = parseRegistration({
    username: 'ada_wear',
    password: symbolPassword,
  })

  assert.equal(parsed.ok, true)
  assert.equal(parsed.password, symbolPassword)
})

test('rejects a password that is too short', () => {
  const parsed = parseRegistration({
    username: 'ada_wear',
    password: 'Ab1!',
  })

  assert.equal(parsed.ok, false)
  assert.equal(parsed.status, 400)
  assert.equal(parsed.error, 'Password must be 8–128 characters.')
})

test('rejects a password that is too long', () => {
  const parsed = parseRegistration({
    username: 'ada_wear',
    password: `!${'a'.repeat(128)}`,
  })

  assert.equal(parsed.ok, false)
  assert.equal(parsed.status, 400)
  assert.equal(parsed.error, 'Password must be 8–128 characters.')
})

test('rejects missing or invalid registration data', () => {
  assert.deepEqual(parseRegistration(null), {
    ok: false,
    status: 400,
    error: 'Username is required.',
  })
  assert.equal(
    parseRegistration({ password: symbolPassword }).error,
    'Username is required.',
  )
  assert.equal(
    parseRegistration({ username: 'ada_wear' }).error,
    'Password is required.',
  )
  assert.equal(
    parseRegistration({ username: 'ada_wear', password: '' }).error,
    'Password is required.',
  )
  assert.equal(
    parseRegistration({ username: 'bad name', password: symbolPassword }).error,
    'Username must be 3–32 characters and use only letters, numbers, and underscores.',
  )
  assert.equal(
    parseRegistration({ username: 'user!', password: symbolPassword }).error,
    'Username must be 3–32 characters and use only letters, numbers, and underscores.',
  )
})

test('returns a clear duplicate-username error without database details', () => {
  const failure = accountFailure(
    {
      code: '23505',
      constraint: 'users_username_lower_idx',
      table: 'users',
      detail: 'Key (username)=(ada_wear) already exists.',
      message: `duplicate key for ${symbolPassword}`,
    },
    'register',
  )

  assert.equal(failure.status, 409)
  assert.equal(failure.error, 'That username is already taken.')
  assert.equal(JSON.stringify(failure.log).includes('ada_wear'), false)
  assert.equal(JSON.stringify(failure.log).includes(symbolPassword), false)
  assert.deepEqual(failure.log, {
    code: '23505',
    table: 'users',
    constraint: 'users_username_lower_idx',
  })
})

test('logs only safe database fields', () => {
  const log = safeErrorLog({
    code: '42P01',
    table: 'users',
    message: 'relation "users" does not exist',
    detail: 'password=secret',
  })

  assert.deepEqual(log, {
    code: '42P01',
    table: 'users',
  })
  assert.equal(JSON.stringify(log).includes('secret'), false)
})

test('shows the registration error returned by the API', () => {
  assert.equal(
    messageFromAccountResponse(
      { error: 'That username is already taken.', password: symbolPassword },
      'fallback',
    ),
    'That username is already taken.',
  )
  assert.equal(messageFromAccountResponse({}, 'fallback'), 'fallback')
  assert.equal(messageFromAccountResponse(null, 'fallback'), 'fallback')
})

test('stores a special-character password with scrypt and parameters', async () => {
  const stored = await hashPassword(symbolPassword)
  assert.notEqual(stored, symbolPassword)
  assert.match(stored, /^[a-f0-9]+:[a-f0-9]+$/)
  assert.equal(await verifyPassword(symbolPassword, stored), true)
  assert.equal(await verifyPassword('wrong-password', stored), false)

  const calls = []
  const user = await insertUser(
    {
      query(sql, params) {
        calls.push({ sql, params })
        return { rows: [{ id: 1, username: params[0] }] }
      },
    },
    'ada_wear',
    stored,
  )

  assert.equal(user.username, 'ada_wear')
  assert.match(calls[0].sql, /\$1/)
  assert.match(calls[0].sql, /\$2/)
  assert.equal(calls[0].sql.includes(symbolPassword), false)
  assert.deepEqual(calls[0].params, ['ada_wear', stored])
})
