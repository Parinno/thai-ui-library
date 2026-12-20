-- v1 store: shape from #12 "Data model". Idempotent; safe to apply again.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS product (
  id         bigserial PRIMARY KEY,
  name       text NOT NULL,
  domain     text NOT NULL UNIQUE,
  category   text,
  kinds      text[] NOT NULL DEFAULT '{website}',
  source     text,
  crux_rank  integer
);

CREATE TABLE IF NOT EXISTS run (
  id           bigserial PRIMARY KEY,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  options      jsonb NOT NULL DEFAULT '{}',
  progress     jsonb NOT NULL DEFAULT '{}',  -- per Product domain: stage -> state
  report       jsonb
);

CREATE TABLE IF NOT EXISTS page (
  id          bigserial PRIMARY KEY,
  product_id  bigint NOT NULL REFERENCES product(id),
  url         text NOT NULL,
  picked_by   text NOT NULL DEFAULT 'auto' CHECK (picked_by IN ('auto', 'config')),
  UNIQUE (product_id, url)
);

CREATE TABLE IF NOT EXISTS screen (
  id          bigserial PRIMARY KEY,
  page_id     bigint NOT NULL REFERENCES page(id),
  viewport    text NOT NULL CHECK (viewport IN ('desktop', 'mobile')),
  tile_index  integer NOT NULL CHECK (tile_index >= 0),
  UNIQUE (page_id, viewport, tile_index)
);

CREATE TABLE IF NOT EXISTS screen_version (
  id                bigserial PRIMARY KEY,
  screen_id         bigint NOT NULL REFERENCES screen(id),
  run_id            bigint REFERENCES run(id),
  captured_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  perceptual_hash   text,
  image_key_full    text NOT NULL,
  image_key_public  text,
  blur_state        text NOT NULL DEFAULT 'pending' CHECK (blur_state IN ('pending', 'done', 'failed')),
  raw_flavor        text,
  raw_subtag        text,
  tile_text         text NOT NULL DEFAULT '',
  thai_ratio        double precision CHECK (thai_ratio BETWEEN 0 AND 1),
  embedding         vector(768)
);

-- Data service (capture dir -> Postgres -> blur -> published store). Additive; safe to apply again.
-- capture_id: "<capture folder name>/<shot file name>#t<tile index>", the Version's provenance key.
-- capture: what the collector recorded for that shot (url, final url, title, status, viewport, device, shot result, tile crop).
-- image_key_full stays the private, unblurred source (here the whole-page shot); the blurred copies only exist once blur_state = 'done'.
ALTER TABLE screen_version ADD COLUMN IF NOT EXISTS capture_id text;
ALTER TABLE screen_version ADD COLUMN IF NOT EXISTS capture jsonb;
ALTER TABLE screen_version ADD COLUMN IF NOT EXISTS image_key_blurred text;
ALTER TABLE screen_version ADD COLUMN IF NOT EXISTS faces_blurred integer;
ALTER TABLE screen_version ADD COLUMN IF NOT EXISTS width integer;
ALTER TABLE screen_version ADD COLUMN IF NOT EXISTS height integer;
ALTER TABLE screen_version ADD COLUMN IF NOT EXISTS blur_error text;
CREATE UNIQUE INDEX IF NOT EXISTS screen_version_capture_id ON screen_version (capture_id) WHERE capture_id IS NOT NULL;

-- Product icons (data service `icons`): one row per Product domain. icon_key is the file in the published store
-- (images/icons/<sha256>.png); failure says why the last attempt found nothing (it never erases an icon already there).
CREATE TABLE IF NOT EXISTS product_icon (
  domain      text PRIMARY KEY,
  icon_key    text,
  width       integer,
  height      integer,
  source      text,
  source_url  text,
  failure     text,
  checked_at  timestamptz NOT NULL DEFAULT now()
);

-- Blank Sections (src/blank-section.mjs). Keyed by the public image, so one row covers every Version that shows those
-- bytes, the published sample's included. publish leaves a blank one out of library.json; the image files stay.
-- To list one again, set blank = false.
CREATE TABLE IF NOT EXISTS section_check (
  image_key   text PRIMARY KEY,
  blank       boolean NOT NULL,
  checked_at  timestamptz NOT NULL DEFAULT now()
);
