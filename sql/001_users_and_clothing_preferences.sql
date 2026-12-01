-- Per-user accounts and clothing preferences.
-- Does not modify the existing comparisons table.
-- Apply this manually to the WeatherWear Postgres database before using
-- the new account and preference API routes.

CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_username_format CHECK (username ~ '^[A-Za-z0-9_]{3,32}$')
);

CREATE UNIQUE INDEX users_username_lower_idx ON users (lower(username));

CREATE TABLE sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);

CREATE TABLE clothing_preferences (
  user_id bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  comfort_temperature numeric,
  warmth_preference text NOT NULL DEFAULT 'neutral',
  rain_protection boolean NOT NULL DEFAULT false,
  clothing_style text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT clothing_preferences_comfort_range CHECK (
    comfort_temperature IS NULL
    OR (comfort_temperature >= 30 AND comfort_temperature <= 100)
  ),
  CONSTRAINT clothing_preferences_warmth CHECK (
    warmth_preference IN ('warmer', 'cooler', 'neutral')
  ),
  CONSTRAINT clothing_preferences_style CHECK (
    clothing_style IS NULL
    OR clothing_style IN ('casual', 'formal', 'athletic')
  )
);
