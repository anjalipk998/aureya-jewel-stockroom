# Migrate Aureya Jewel Stockroom to FastAPI + MySQL

Keep every screen, workflow and calculation as it is. Replace the Lovable Cloud backend with a standalone Python API that you deploy separately. The frontend switches over through the existing `StockRepository` contract.

## Current state (from inspection)

- Stock data: `src/data/stock-repository.ts` (contract) and `src/data/cloud-stock-repository.ts` (the only stock module that uses the cloud client). `StockProvider` uses the contract.
- Direct backend client uses outside the repository:
  - `src/components/auth-dialog.tsx`: signIn, signUp, resetPasswordForEmail, Google/Lovable OAuth, `@lovable.dev/cloud-auth-js` styles.
  - `src/routes/reset-password.tsx`: PASSWORD_RECOVERY event, updateUser.
  - `src/components/manager-shell.tsx`: sign-out and user display.
  - `src/start.ts`: `attachSupabaseAuth` function middleware.
  - `src/integrations/supabase/*`, `src/integrations/lovable/*`, `@supabase/supabase-js` in package.json.
- Database logic lives in triggers that the API must reproduce: `next_aj_code`, `protect_item`, `record_stock_sale`, `adjust_stock_sale`, `restore_stock_sale`.

## 1. Backend (`backend/`, Python 3.12)

```text
backend/
  app/
    main.py            FastAPI app, CORS, routers, /health, OpenAPI metadata
    config.py          pydantic-settings (DATABASE_URL, JWT_SECRET, JWT_ACCESS_TTL, JWT_REFRESH_TTL,
                       CORS_ORIGINS, UPLOAD_DIR, MAX_UPLOAD_MB, SMTP_*, FRONTEND_URL, APP_TZ=Asia/Kolkata)
    db.py              SQLAlchemy 2 engine/session (mysql+pymysql), session-per-request dependency
    models.py          User, RefreshToken, PasswordResetToken, Item, Sale, ItemCodeCounter
    schemas.py         Pydantic v2 request/response models (field names match frontend types)
    security.py        argon2 hashing (passlib/argon2-cffi), JWT encode/decode (PyJWT), current_user dependency
    services/
      items.py         code allocation, create/update/soft-delete, invariants
      sales.py         transactional create/update/delete with SELECT ... FOR UPDATE
      dashboard.py     aggregates
      photos.py        storage on disk/volume (pluggable for S3 later), ownership checks
      mailer.py        SMTP sender; when SMTP is not configured, logs a warning and returns 503 (no fake sending)
    routers/  auth.py items.py sales.py categories.py dashboard.py reports.py photos.py health.py
  alembic/ + alembic.ini   0001_initial schema
  tests/                   pytest + httpx against MySQL test DB (testcontainers or compose service)
  Dockerfile               python:3.12-slim, uvicorn, non-root user
  docker-compose.yml       api + mysql:8 (+ volume for uploads), healthchecks
  pyproject.toml, .env.example, README.md
```

### Schema (MySQL 8, InnoDB, utf8mb4)

- `users`: id CHAR(36), email UNIQUE, password_hash, created_at.
- `refresh_tokens`: id, user_id, token_hash UNIQUE, expires_at, revoked_at. Rotated on every refresh; reusing a revoked token revokes the whole family.
- `password_reset_tokens`: id, user_id, token_hash, expires_at (30 min), used_at.
- `item_code_counter`: single row, incremented under a row lock, gives the global AJ code (`AJ-` plus 4-digit zero-padded number, longer when it passes 9999, same as today).
- `items`: id, user_id (FK, indexed), code UNIQUE, name(100), category ENUM of the 9 categories, purchased INT ≥0, sold INT ≥0 and ≤ purchased (CHECK), purchase_price/selling_price DECIMAL(12,2) ≥0, photo VARCHAR NULL, notes(1000), deleted BOOL, created_at.
- `sales`: id, user_id, item_id (FK RESTRICT), snapshot item_name/item_code/category/cost_price, quantity >0, unit_price DECIMAL(12,2) ≥0, payment ENUM('Cash','GPay'), date DATE, note(1000), created_at. Index (user_id, date DESC).

### Invariants enforced in services (not by the client)

- The server always sets `user_id` from the JWT. The request schema rejects `user_id`, `code`, `sold`, snapshots and `cost_price`.
- Item update: `purchased >= sold`; code and owner never change; `sold` changes only through sales.
- Sale create: lock the item `FOR UPDATE` (owned, not deleted), check `quantity <= purchased - sold`, check that `date <= today in Asia/Kolkata`, snapshot name/code/category/purchase_price, then `sold += qty`. All in one transaction.
- Sale update: lock the old item and the new item in id order (avoids deadlocks). Restore the old quantity, check the new quantity against stock, re-snapshot from the current item, apply. This matches today's trigger, including the re-snapshot of cost.
- Sale delete: lock the item and run `sold -= quantity`. This also works for soft-deleted items.
- Item delete is a soft delete. Sales stay as they are.
- Accessing another user's resource returns 404 (avoids revealing that ids exist).

## 2. API contract (prefix `/api/v1`, JSON, Bearer access token)

| Method | Path | Notes |
|---|---|---|
| GET | /health | DB ping, no auth |
| POST | /auth/register | {email,password(8–128)} → tokens + user |
| POST | /auth/login | → {access_token, refresh_token, user} |
| POST | /auth/refresh | {refresh_token} → rotated pair |
| POST | /auth/logout | revoke refresh token |
| GET | /auth/me | {id,email} |
| POST | /auth/forgot-password | always 202 (no account enumeration); sends SMTP link `${FRONTEND_URL}/reset-password?token=…` |
| POST | /auth/reset-password | {token,password}; revokes all refresh tokens |
| GET | /categories | fixed list of 9 |
| GET | /items | owner's non-deleted, newest first |
| POST | /items | ItemInput (photo = upload id or null) |
| GET/PUT/DELETE | /items/{id} | DELETE = soft delete |
| GET | /sales?from&to&payment&category&q | newest date first |
| POST | /sales | SaleInput |
| PUT/DELETE | /sales/{id} | SaleUpdate / restore stock |
| GET | /dashboard | unique items, purchased/sold/in-stock units, revenue, gross profit, category In Stock/Sold matrix |
| GET | /reports/inventory.csv, /reports/sales.csv | same columns as current CSV exports |
| POST | /photos (multipart) | JPG/PNG/WebP ≤5 MB, type checked by content (Pillow), returns {path} |
| GET | /photos/{path} | owner only; streamed with `Cache-Control: private` |
| DELETE | /photos/{path} | owner only |

Errors use the format `{detail: string}` with 400/401/403/404/409 (stock conflict)/422. Money values are returned as numbers with 2 decimals so the frontend types stay the same.

Photo display: `<img>` cannot send a Bearer header, so `photoUrl(path)` fetches the image with the token and returns an object URL. This adds no new sharing surface and keeps photos private.

## 3. Frontend changes (no visual changes)

- `src/data/api-client.ts`: fetch wrapper using `VITE_API_BASE_URL`. Attaches the access token, refreshes once on 401 and retries, and maps `{detail}` to Error messages.
- `src/data/auth-session.ts`: stores tokens (access token in memory, refresh token in localStorage), plus `signIn`, `signUp`, `signOut`, `requestReset`, `resetPassword`, `me` and an `onChange` emitter.
- `src/data/rest-stock-repository.ts`: implements `StockRepository` (currentUser/onUserChange via auth-session; CRUD via the API; uploadPhoto → POST /photos; photoUrl → authenticated blob URL with a small cache that is revoked on sign-out).
- `src/data/stock-repository.ts`: export `restStockRepository` when `VITE_API_BASE_URL` is set, otherwise the cloud repository. Once cut-over is verified, remove the cloud repository.
- `src/components/auth-dialog.tsx`: same layout and modes, now calling auth-session. Remove the Google/Lovable buttons and the cloud-auth stylesheet import. After sign-up the user is signed in immediately, because the backend has no email confirmation unless one is added later.
- `src/routes/reset-password.tsx`: read `?token=` from the search params, then call POST /auth/reset-password.
- `src/components/manager-shell.tsx`: sign-out and user email come from auth-session.
- `src/start.ts`: remove the `attachSupabaseAuth` middleware. Keep the error and CSRF middleware.
- Final cleanup, after a full search shows no references are left: delete `src/integrations/supabase`, `src/integrations/lovable`, `src/data/cloud-stock-repository.ts`, `supabase/`, `drizzle/` and `drizzle.config.ts`; run `bun remove @supabase/supabase-js @lovable.dev/cloud-auth-js`; remove the VITE_SUPABASE_* variables; update AGENTS.md and the project knowledge notes that mention Cloud.
- Tests (vitest): rest repository against a mocked fetch (refresh retry, error mapping) and the auth-dialog flows. The existing calculation tests stay unchanged.

## 4. Backend tests (pytest)

- Auth: register/login/refresh rotation/reuse detection/logout/reset token single-use.
- Isolation: user B gets 404 on user A's items, sales and photos; list endpoints never mix users.
- Stock: item create with code sequence; purchased below sold is rejected; overselling is rejected (409); a concurrency test runs two parallel sales for the last unit and only one succeeds.
- Sale edit: increasing, decreasing and moving a sale to another item restores and re-deducts correctly. Delete restores stock. A future date is rejected using IST.
- Photos: wrong type and size are rejected; another user's photo returns 404; delete works.
- Dashboard: totals match a hand-computed fixture (revenue, profit = (price − cost) × qty, category matrix by units).

## 5. Docs and config

- OpenAPI is auto-generated at `/docs` and `/openapi.json`, with tags and examples.
- `backend/.env.example` and a root `.env.example` with `VITE_API_BASE_URL`.
- `backend/README.md` covers: compose up, `alembic upgrade head`, running tests, curl examples for each endpoint, and deployment (Docker image on Render/Railway/Fly/VM, managed MySQL, persistent volume or object storage for photos, HTTPS, CORS origins set to the Lovable published URL, secret rotation).

## Compatibility and limitations

- Lovable hosting runs only the frontend. It cannot run Python or MySQL, so the API must be deployed elsewhere and `VITE_API_BASE_URL` set before publishing. The preview will not work against an API on `localhost` unless the API has a public URL.
- Existing data: the current account has no real stock (it was kept empty), so no data migration is planned. If records exist at cut-over, a one-off export/import script can copy items, sales and photos while keeping ids and codes. User passwords cannot be exported, so users would reset their passwords.
- Google and Lovable sign-in are removed. Only email/password remains.
- The password reset email works only once SMTP settings are provided. Until then, the endpoint returns a clear "email not configured" error.
- Photos stored on local disk need a persistent volume. Many hosts erase local disk on redeploy, so the photo storage module is designed to switch to S3-compatible storage.
- Some Lovable Cloud parts are managed by the platform and may stay in the project settings even after the code no longer uses them.

## Order of work

1. Backend scaffold, schema, auth, items, sales, photos, dashboard, reports, tests, Docker.
2. Frontend REST adapter and auth session behind `VITE_API_BASE_URL`, switching to it only when the variable is set.
3. Migrate the auth dialog, reset page, shell and start middleware.
4. End-to-end check against the running compose stack.
5. Remove the cloud code and dependencies, then update docs, AGENTS.md and the roadmap.
