# Database plan

> **Update:** a MongoDB implementation of the Studio repository, the design-system store and the font store now exists (`apps/dashboard/src/server/mongo`, enabled with `DS_STORAGE=mongo`). The PostgreSQL plan below was not built; read it as a design option.

Moving the Studio's and the store's state from JSON files on disk to a database. Written from the code on branch `chat-widget-port`. It is a plan: nothing here is implemented, and the open decisions are at the end.

## 1. Current state (what the database replaces)

Two storage layers, both filesystem-backed and both behind an interface, so the app code can change at the implementation only.

**Studio data** (`STUDIO_DATA_ROOT`, `apps/dashboard/src/server/studio/fs-repository.ts`, interface `StudioRepository` in `repository.ts`):

| File | Holds | Mutability |
|---|---|---|
| `tenants.json` | all tenant records (name, host, `systemId`, `systems`) | mutable, read-modify-write under the `registry` lock |
| `drafts/<system>.json` | the draft of a design system (DTCG tokens, edits, pins) | mutable |
| `versions/<system>/<version>.json` | a publish record (`VersionRecord`) | immutable |
| `embed/<tenant>.json` | `allowedOrigins`, hashed `keys`, `widget`, `systemWidgets` (the customisation) | mutable, under a per-tenant lock |
| `locks/<name>.lock` | exclusive locks across processes | transient |

**Design-system store** (`DS_STORE_ROOT`, `store-fs.ts` in the design-tokens package, interface `DesignSystemStore` in `system.ts`):

- `ds/<id>/<version>/` with `tokens.css`, `tokens.json`, `manifest.json` (immutable once published).
- `ds/<id>/current.json`: the version pointer (rollback moves it).
- `fonts/<system>/<sha256>.woff2`: uploaded fonts, content-addressed.

**In-memory state** (not on disk, and not part of this plan's first phase, but it needs the same decision): the replay guard (single-use `jti`), panel sessions, and rate limits. `DECISIONS.md` calls this out as the reason for the single-instance rule. A shared store for these is in §7.

## 2. Goals and non-goals

**Goals**

1. One database for all Studio and store metadata, so more than one dashboard instance can run.
2. Keep published versions immutable, enforced by the database, not only by convention.
3. Keep the existing interfaces (`StudioRepository`, `DesignSystemStore`), so the change is an implementation swap.
4. A migration that is repeatable and reversible until cut-over.
5. Customisation changes that reach a live customer's site without a re-pasted snippet (decision D1).

**Non-goals (first phase)**

- Replacing the Studio's authentication. Admin auth is a separate item (deferred). The database does not make the Studio safe to expose; §8 explains.
- Moving design-system CSS and fonts into the database. Those are binaries or generated files and go to object storage behind the CDN.
- Multi-region replication.

## 3. Technology choice

**Recommended: PostgreSQL** (managed or self-hosted), with `jsonb` for document-shaped records.

Reasons:

- The data is mostly documents (drafts, embed settings, widget settings), which `jsonb` stores without a rewrite, and the rest is relational (tenants, systems, versions, keys).
- Unique constraints, transactions and row locks replace the lock files cleanly (§5).
- Runs free or cheap on the hosts discussed earlier (Oracle VM, or a small managed instance later).
- Easy export for backups and for the migration script.

Rejected: a document database. The relational parts (versions unique per system, tenant to system ownership) benefit from constraints, and there is no scale problem that needs a document store.

Access layer: a query builder or a thin driver (for example `postgres` or `pg` with typed queries). Migrations are versioned SQL files, applied in order and recorded in a table.

## 4. Target schema

```sql
-- Tenants (one row per registered host)
CREATE TABLE tenants (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]+$'),
  name        text NOT NULL,
  host        text NOT NULL UNIQUE,              -- exact Host header value, lowercase
  system_id   text NOT NULL,                     -- default system (= tenant id)
  is_seed     boolean NOT NULL DEFAULT false,    -- the platform seed tenant
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  version     integer NOT NULL DEFAULT 1         -- optimistic concurrency
);

-- Design systems: one row per system (tenant default or <tenant>--<variant>)
CREATE TABLE design_systems (
  id          text PRIMARY KEY,
  tenant_id   text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  label       text,
  current_version text,                          -- replaces current.json
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Drafts: one per system, mutable
CREATE TABLE drafts (
  system_id   text PRIMARY KEY REFERENCES design_systems(id) ON DELETE CASCADE,
  body        jsonb NOT NULL,                    -- StudioDraft as stored today
  updated_at  timestamptz NOT NULL DEFAULT now(),
  version     integer NOT NULL DEFAULT 1
);

-- Versions: immutable. The database enforces it with a trigger that rejects UPDATE and DELETE.
CREATE TABLE versions (
  system_id   text NOT NULL REFERENCES design_systems(id) ON DELETE CASCADE,
  version     text NOT NULL,                     -- semver, checked by assertValidVersion
  body        jsonb NOT NULL,                    -- VersionRecord (manifest, origins, contrast summary)
  artifacts   jsonb NOT NULL,                    -- { "tokens.css": {sha256, key}, ... } pointers, not bytes
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (system_id, version)
);

-- Fonts: metadata only; the bytes live in object storage under their sha256
CREATE TABLE fonts (
  system_id   text NOT NULL REFERENCES design_systems(id) ON DELETE CASCADE,
  sha256      text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  family      text NOT NULL,
  weight      text,
  style       text,
  bytes       integer NOT NULL CHECK (bytes > 0 AND bytes <= 2097152),  -- 2 MB limit, as today
  object_key  text NOT NULL,
  PRIMARY KEY (system_id, sha256)
);

-- Embed settings: one row per tenant
CREATE TABLE embed_settings (
  tenant_id       text PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  allowed_origins text[] NOT NULL DEFAULT '{}',
  widget          jsonb,                         -- EmbedWidget (the default system's customisation)
  system_widgets  jsonb NOT NULL DEFAULT '{}',   -- { "<system id>": EmbedWidget }
  updated_at      timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1
);

-- Settings history: every save of a tenant's widget settings, for rollback and audit.
-- Rows are append-only; the current settings are the row with the highest revision.
CREATE TABLE embed_settings_history (
  tenant_id   text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  system_id   text NOT NULL,                     -- the tenant's default system or a variant
  revision    integer NOT NULL CHECK (revision > 0),   -- the 'version' the endpoint returns
  widget      jsonb NOT NULL,                    -- EmbedWidget as saved
  saved_by    text NOT NULL,
  saved_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, system_id, revision)
);

-- Tenant secrets: hashes only, never plaintext
CREATE TABLE embed_keys (
  id          text PRIMARY KEY,                  -- the key id shown in the Studio
  tenant_id   text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sha256      text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz                        -- revoking ends its tokens and sessions (tkid)
);
CREATE INDEX embed_keys_active ON embed_keys (tenant_id) WHERE revoked_at IS NULL;

-- Audit trail: every write from the Studio, with who and what
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  actor       text NOT NULL,                     -- admin identity (once auth exists); 'migration' or 'cli' before
  action      text NOT NULL,                     -- e.g. 'tenant.delete', 'version.publish', 'embed.update'
  target      text NOT NULL,
  detail      jsonb
);
```

Notes on the schema:

- **`jsonb` for documents** means the existing TypeScript types stay the source of truth. Validation still runs in the app (`readWidget`, `tenantProblems`, the sanitiser), not in SQL. Do not duplicate those rules as CHECK constraints.
- **`current_version` on `design_systems`** replaces `current.json`. The public `/ds/<id>/current.json` is generated from this row, with the same 60 s cache header.
- **`artifacts` holds pointers.** The CSS, JSON and manifest files are stored in object storage, keyed by `<id>/<version>/<file>`, and the version row records each file's sha256. The public URLs stay as they are.
- **`audit_log`** is in the schema from day one, because it was listed as "no audit trail" as a deferred gap. Writing it costs nothing now and fixes a gap later.

## 5. How the current guarantees map to the database

| Today | With the database |
|---|---|
| Atomic writes (`tmp` then `rename`) | Transactions. A write is all-or-nothing. |
| Per-tenant lock files (`wx`, stale takeover) | `SELECT … FOR UPDATE` in a transaction, or `pg_advisory_xact_lock` keyed on the tenant id. The stale-lock logic goes away. |
| Read-modify-write of `tenants.json` under the `registry` lock | One transaction per change, with `version` checked in the `UPDATE ... WHERE version = $n` (optimistic). A conflict retries or fails. |
| Immutable version files (`wx` create) | `PRIMARY KEY (system_id, version)` plus the no-update/no-delete trigger. |
| Corrupt file set aside as `.corrupt-<uuid>` | Not needed: a row either parses or the transaction never commits. Keep a `jsonb` validation on read; a failing row is logged and reported like the corrupt case today. |
| `fileStamp` revalidation of the tenant registry | A `version` or `updated_at` check, or a `LISTEN/NOTIFY` channel. The stamp becomes a cheap query. |
| Fonts content-addressed on disk | The `sha256` primary key and the object key are the same value. Duplicate uploads are a no-op. |

## 6. Artifacts and object storage

- **Bucket layout**: `ds/<system>/<version>/<file>` and `fonts/<system>/<sha256>.woff2`. Immutable objects, `Cache-Control: public, max-age=31536000, immutable`.
- **Pointer**: `current_version` in the database. Widget settings are not on this path: they come from `/api/embed/config` (§7), not from object storage. The public `current.json` stays a small dynamic response (or a short-TTL object written on publish). Do not put it behind the immutable cache.
- **Serving**: the dashboard keeps the same URLs and headers (`/ds/*`, `/fonts/*`). It proxies from object storage, or a CDN in front serves them with the cache headers. Keep the origin rule (§7, D2).
- **Writes**: publish uploads the immutable objects first, verifies their sha256, then commits the version row and `current_version` in one transaction. A crash before the commit leaves orphan objects that a cleanup job removes. A crash after the commit is impossible to lose.

## 7. Customisation delivery (decision D1: runtime fetch, decided)

**Decision: option B.** The loader fetches the widget settings at runtime, the way it already fetches tokens. Customisation is a live setting, not a snippet copy.

Before: the widget customisation is baked into the customer's snippet as `data-*` attributes, so a Studio change reaches a live site only when its owner pastes the new snippet.

After: the loader reads `data-system` and the `data-*` attributes as today, then fetches the settings:

`GET /api/embed/config?system=<id>`

**Endpoint contract**

- **Response**: the `EmbedWidget` for that system, as stored, plus the settings' `version` (a counter that increases on every save). The shape is the `EmbedWidget` type already in `@ds/embed/config`.
- **Cache**: `Cache-Control: public, max-age=60, stale-while-revalidate=600`, the same as `current.json`. A customer's change reaches a live site within about a minute. It is not immutable, because the settings change.
- **CORS**: `Access-Control-Allow-Origin: *`, like `/ds/*`. The response holds only public look-and-feel settings, never secrets or allowed origins.
- **Unknown or unpublished system**: 404, and the loader falls back as below.

**Loader behaviour**

- **Parallel fetch.** The config request runs at the same time as `current.json`, so it does not delay the first paint.
- **Precedence.** Fetched settings override the attributes; an attribute still works as a default when a field is missing from the response. Existing snippets keep working unchanged.
- **Failure.** If the config request fails or times out, the loader uses the snippet's attributes or the defaults and keeps the chat working. It logs one `console.warn`, as it does for an invalid attribute today.
- **Validation.** A fetched value passes the same validation as an attribute (`readWidget`). An invalid stored value falls back to its default per field (`readStoredWidget`).

**Differences from token delivery**

- Tokens are immutable and pinned by version. Settings are mutable, so the endpoint has a short cache and no version pinning for the visitor.
- Rollback of a widget change needs a history of saved settings. This is added to the schema in §4 (`embed_settings_history`).

**What the snippet now carries.** `data-system` stays in the snippet, and the look-and-feel `data-*` attributes stay as defaults, so the snippet still works if the endpoint is down. The tenant secret never appears in the snippet or the page; it stays on the customer's backend (`getToken()`).

## 8. Security notes for the move

- **Secrets**: only SHA-256 hashes are stored (as today). The database must never hold plaintext, and backups must not contain it either.
- **Admin access to the database**: a separate role for the app (`ds_app`, no DDL), a role for migrations, and the owner role used only by humans. Connections over TLS.
- **Still not safe to expose the Studio.** Moving to a database does not add authentication. The Studio stays off in production until admin auth exists (§1 of `PRODUCTION.md`). The database just makes the authoring instance and production share one source of truth.
- **Audit**: `audit_log` writes come from the same transaction as the change, so a change without an audit row cannot commit.

## 9. Replay guard, sessions and rate limits (separate store)

These are not Studio data, and they are the reason for the single-instance rule. Options:

- **Redis** with TTLs: replay guard keys `jti` with the token's expiry, sessions with their TTL, rate limits with a sliding window. This is what `DECISIONS.md` names.
- **Postgres** tables with `expires_at` and a cleanup job. Fewer moving parts, slower, and fine at small scale. Acceptable as a first step.

Pick one before running more than one dashboard instance. The `createEmbedAuthApi` options (`replayGuard`, `sessions`, `limits`) already take these as implementations, so the change is again an implementation swap.

## 10. Migration

1. **Freeze the data model**: finalise §4 and decisions D1 and D2 (§11).
2. **Write the migrations** as versioned SQL files, applied in order, recorded in a `schema_migrations` table.
3. **Write the import script**: reads `tenants.json`, `drafts/`, `versions/`, `embed/`, and the store's `ds/` and `fonts/`, validates each record with the existing validators, and inserts in one transaction per tenant. It reports every record it rejects; it never silently drops one.
4. **Dual-run check** (staging only): run the import against a copy, then compare each record's read-back with the file it came from (deep equal of the JSON, sha256 of the artifacts).
5. **Cut over one tenant at a time** if you can, or in one maintenance window for a small dataset. Keep the file store read-only for 30 days.
6. **Rollback**: switch the repository implementation back to the filesystem one. The files are untouched until you delete them, so rollback is a config change until the cleanup.

## 11. Open decisions

- **D1. Customisation delivery**: decided, runtime fetch (B), see §7.
- **D2. Origin for `/ds/*` and `/fonts/*`**: same origin as the dashboard (keeps the loader's `cdnBase` rule, simplest), or a separate CDN origin (requires a code change to the loader's URL derivation and every host's CSP). Recommend same origin, served through a CDN.
- **D3. Replay and rate-limit store**: Redis or Postgres (§9).
- **D4. Hosting for Postgres**: a container on the Oracle VM for the pilot, or a managed Postgres when the service has paying users. The schema works on either.
- **D5. Object storage**: which provider (Oracle Object Storage fits the Oracle VM; any S3-compatible store works).

## 12. Testing

- The existing repository tests should run against both implementations, so the interface contract is tested once and the filesystem and database versions must pass the same cases.
- Add tests for: immutable versions (update and delete rejected), concurrent tenant edits (one wins, the other gets a conflict), font upload idempotency, a crash between object upload and commit (no version visible), and the import script's report on a corrupt record.
- The import script's dual-run check (§10 step 4) is a release gate, not just a test.
- **Runtime config (§7)**: the endpoint returns the saved settings with `Cache-Control: max-age=60`; a save is visible on a live page within that window; an unknown system returns 404; a failed or slow config request leaves the chat on its attributes and defaults; an old snippet (attributes only) still renders identically; an invalid stored field falls back to its default per field, and the loader logs one warning.
- **History (§4)**: a save appends one `embed_settings_history` row with the next revision, and rollback re-saves an old revision as a new one (no edits to history).

## 13. Timeline (rough, one developer)

| Step | Effort |
|---|---|
| Decide D1 to D5 | a meeting |
| Schema and migrations | 2–3 days |
| Postgres `StudioRepository` and `DesignSystemStore` with the shared contract tests | 4–6 days |
| Object storage for artifacts and fonts | 2–3 days |
| Import script and dual-run check | 2–3 days |
| Runtime settings endpoint, history table and loader change (D1 = B, decided) | 4–5 days |
| Redis or Postgres for replay, sessions and rate limits | 2–4 days |
| Staging soak, then cut-over | 1 week |

These are estimates for planning, not commitments.
