-- Per-user clothing items for outfit recommendations.
-- Does not modify users, sessions, clothing_preferences, or comparisons.
-- Apply this manually before using /api/wardrobe.

CREATE TABLE wardrobe_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL,
  warmth_level text NOT NULL,
  rain_protection boolean NOT NULL,
  clothing_style text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wardrobe_items_name_length CHECK (
    char_length(btrim(name)) BETWEEN 1 AND 80
  ),
  CONSTRAINT wardrobe_items_category CHECK (
    category IN ('top', 'bottom', 'outerwear', 'shoes', 'accessory')
  ),
  CONSTRAINT wardrobe_items_warmth CHECK (
    warmth_level IN ('light', 'medium', 'heavy')
  ),
  CONSTRAINT wardrobe_items_style CHECK (
    clothing_style IN ('casual', 'formal', 'athletic', 'versatile')
  )
);

-- Serves list, update, and delete lookups by owner, and user deletion.
CREATE INDEX wardrobe_items_user_category_idx
  ON wardrobe_items (user_id, category);
