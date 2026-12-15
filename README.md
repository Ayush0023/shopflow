# ShopFlow

**Live demo:** https://shopflow-iiop.onrender.com  
Demo login: `demo@shopflow.local` / `Demo@12345`

An e-commerce backend built with **Django REST Framework**, with a React storefront on top.
Shoppers browse, search and filter products, keep a cart and a wishlist, apply coupons, check out with
cash on delivery or a pretend online payment, and track their orders. Shop staff manage everything from the
Django admin and a small sales dashboard. Background jobs (emails, stock alerts, clean-up) run on **Celery + Redis**.

No real payment gateway is used: online payment is a demo step that only marks the order as paid.

## What it shows

| Area | What's inside |
| --- | --- |
| REST API | DRF viewsets and routers, nested serializers, slug lookups, pagination, ordering, search, django-filter filters, OpenAPI docs (Swagger UI at `/api/docs/`) |
| Auth | Email login with JWT (simplejwt): access + refresh tokens, rotation, logout blacklist, register, profile, change password, rate-limited auth endpoints |
| Shop rules | Service layer for orders: stock locked with `select_for_update`, price snapshots on order items, coupons (percent/flat, cap, minimum order, expiry, usage limit, once per customer), free delivery above ₹999, max 10 per item |
| Order flow | Status machine (pending → confirmed → packed → shipped → delivered, or cancelled) with a timeline of events; cancelling puts stock back, frees the coupon and refunds a demo payment |
| Background jobs | Celery tasks for order emails, status-change emails, low-stock alerts, auto-cancel of unpaid orders (beat, every 30 min) and a daily sales report; tasks run after the DB commit (`transaction.on_commit`) |
| Caching | Redis cache for catalog lists with versioned keys that are bumped by signals when products, categories or reviews change; `X-Cache: HIT/MISS` header |
| Admin | Django admin with low-stock filter, bulk actions (feature/hide products, mark orders packed/shipped/delivered/cancelled), inline order items and events |
| Storefront | React 19 + Vite: catalog, filters, product pages, reviews, cart (guest cart merges on login), wishlist, checkout, demo payment, order tracking, printable invoice, account, staff dashboard; dark and light mode |
| Tests | 66 backend tests (pytest-django) and 12 frontend tests (Vitest + Testing Library) |
| Deploy-ready | Dockerfile (gunicorn + WhiteNoise) and docker-compose with Postgres, Redis, Celery worker and beat |

## Run it locally

Everything works without Redis or Postgres: SQLite is the default, the cache is in-memory and Celery tasks run inline.

```bash
# backend (Python 3.12+)
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
python manage.py migrate
python manage.py seed_demo        # sample shop, customer and admin
python manage.py runserver        # http://localhost:8000/api/docs/  and  /admin/

# frontend (Node 20+), in a second terminal
cd frontend
npm install
npm run dev                       # http://localhost:5173
```

Sample logins after `seed_demo`:

- Customer: `demo@shopflow.local` / `Demo@12345`
- Admin: `admin@shopflow.local` / `Admin@12345` (also opens `/admin/` and the shop dashboard)
- Coupons: `WELCOME10` (10% off, up to ₹300) and `FLAT200` (₹200 off orders above ₹1,999)

### With Redis and real Celery workers

```bash
# start Redis (Docker is the easiest way): docker run -p 6379:6379 redis:7-alpine
# in backend/.env:  REDIS_URL=redis://localhost:6379/0
celery -A config worker --loglevel=info --pool=solo   # --pool=solo is needed on Windows
celery -A config beat --loglevel=info                 # scheduled jobs
```

`GET /api/health/` reports which database, cache and job runner are in use. Emails are printed in the worker's console.

### With Docker

```bash
docker compose up --build    # web + worker + beat + Redis + Postgres, then open http://localhost:8000
```

## Deploy for free (Render + Neon)

One Render web service runs the Docker image (API, admin and the built React app). Celery jobs run inline when
`REDIS_URL` is not set, so no Redis is needed for the free setup.

1. Create a free Postgres database on [Neon](https://neon.tech) and copy its connection string (pooling off).
2. On [Render](https://render.com): New > Web Service > this repo, runtime Docker, Free plan, health check `/api/health/`.
   Leave Docker Command empty so the Dockerfile's command runs (migrate, load the sample shop, start gunicorn).
3. Environment variables:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the Neon connection string |
| `DJANGO_SECRET_KEY` | a long random string |
| `SECURE_COOKIES` | `true` |

Render's own host name is added to `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS` automatically (`RENDER_EXTERNAL_HOSTNAME`).
Uploaded images live on the container's disk, so they reset when a free instance restarts.

## Tests

```bash
cd backend && pytest          # 66 tests
cd frontend && npm test       # 12 tests (UI tests run against the in-browser demo API)
```

## API overview

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register/`, `/login/`, `/refresh/`, `/logout/` | JWT auth |
| GET/PATCH | `/api/auth/me/` | profile |
| CRUD | `/api/auth/addresses/` | one default address |
| GET | `/api/categories/`, `/api/products/` | `?search= &category= &min_price= &max_price= &in_stock= &min_rating= &ordering=` |
| GET | `/api/products/{slug}/`, `/related/`, `/reviews/` | POST a review when logged in (verified-purchase badge) |
| GET/POST/DELETE | `/api/wishlist/` | |
| GET/DELETE | `/api/cart/`; POST `/api/cart/items/`; PATCH/DELETE `/api/cart/items/{id}/`; POST `/api/cart/merge/` | |
| GET | `/api/coupons/` | active coupons |
| POST | `/api/orders/quote/`, `/api/orders/checkout/` | price breakdown, place order |
| GET | `/api/orders/`, `/api/orders/{number}/`, `/invoice/` | own orders (`?all=1` for staff) |
| POST | `/api/orders/{number}/pay/`, `/cancel/`, `/status/` | demo payment, cancel, staff status change |
| GET | `/api/dashboard/` | staff sales numbers |

Full schema: `/api/schema/`, interactive docs: `/api/docs/`.

## Project layout

```
backend/
  config/            settings, urls, celery app
  apps/accounts/     custom user (email login), addresses, JWT views
  apps/catalog/      categories, products, reviews, wishlist, cache signals, filters
  apps/cart/         cart and cart items
  apps/orders/       coupons, orders, services.py (order rules), tasks.py (Celery), invoice
  apps/core/         health check, pagination, error format, seed_demo command
  tests/             pytest suite
  scripts/export_demo_data.py   exports the sample shop for the frontend preview
frontend/
  src/pages, src/components, src/lib (API client, store), src/demo (in-browser API for the preview)
```

## Preview build

`npm run build:demo` builds a static copy of the storefront that runs entirely in the browser with the sample data
(no Django needed), used for the click-through preview. Regenerate its data with
`python scripts/export_demo_data.py` after `seed_demo`.
