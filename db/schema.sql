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
