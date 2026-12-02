-- Allow trips to extend past the 16-day forecast window.
-- Days without a provider forecast are stored without invented weather.
-- Does not modify users, sessions, clothing_preferences, wardrobe_items, or comparisons.

ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_length;

ALTER TABLE trips
  ADD CONSTRAINT trips_length CHECK ((end_date - start_date) <= 20);
