-- Per-user multi-day trips and their packing lists.
-- Does not modify users, sessions, clothing_preferences, wardrobe_items, or comparisons.
-- Apply this manually before using /api/trips.

CREATE TABLE trips (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  destination text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  location jsonb NOT NULL,
  daily_plan jsonb NOT NULL,
  packing_list jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trips_destination_length CHECK (
    char_length(btrim(destination)) BETWEEN 1 AND 120
  ),
  CONSTRAINT trips_date_order CHECK (end_date >= start_date),
  CONSTRAINT trips_length CHECK ((end_date - start_date) <= 13)
);

-- Serves list, update, and delete lookups by owner, and user deletion.
CREATE INDEX trips_user_start_idx ON trips (user_id, start_date DESC);
