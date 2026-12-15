# ShopFlow: Windows laptop pe chalane ki guide

Step by step chalo. Har step ke baad agla karo. Redis, Postgres ya Docker ke bina bhi poora project chal jata hai.

## 1. Zaroori software (ek baar)

Pehle ke projects ke liye ye install ho chuke hain to ye step chhod do.

1. **Python 3.12**: python.org/downloads se. Install karte waqt **"Add python.exe to PATH"** wala box tick karna.
2. **Node.js (LTS)**: nodejs.org se LTS version.

PowerShell kholo (Start menu mein "PowerShell" likho) aur check karo:

```powershell
python --version
node --version
```

## 2. Project folder laptop pe lao

`shopflow` folder ko laptop pe copy karo, jaise `C:\Projects\shopflow`.

## 3. Backend (Django) chalao

```powershell
cd C:\Projects\shopflow\backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
copy .env.example .env
python manage.py migrate
python manage.py seed_demo
python manage.py runserver
```

> `activate` pe "running scripts is disabled" error aaye to ek baar ye chalao, phir dobara activate karo:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

`seed_demo` sample products, coupons, ek customer aur ek admin bana deta hai. Isko dobara chalane se kuch duplicate nahi hota.

Ab browser mein kholo:

- **http://localhost:8000/api/docs/**: saari APIs ka Swagger page. Yahan se APIs try kar sakte ho.
- **http://localhost:8000/admin/**: Django admin. Login `admin@shopflow.local` / `Admin@12345`.

Ye PowerShell window khuli rehne do.

## 4. Frontend (React) chalao

Nayi PowerShell window kholo:

```powershell
cd C:\Projects\shopflow\frontend
npm install
npm run dev
```

**http://localhost:5173** kholo. Ye dukaan hai.

- Customer login: `demo@shopflow.local` / `Demo@12345`
- Coupons: `WELCOME10` (10% off, max ₹300) aur `FLAT200` (₹1,999 se upar ₹200 off)
- Admin login se upar menu mein **Shop dashboard** dikhega (sales, low stock, orders ka status badalna).
- Upar chaand/suraj wale button se dark aur light mode badalta hai.

Try karo: product cart mein daalo, checkout pe coupon lagao, Cash on delivery ya Demo online payment chuno, order place karo, phir **My orders** mein tracking aur invoice dekho. Admin se order ko Packed → Shipped → Delivered karo.

## 5. Tests chalao

```powershell
cd C:\Projects\shopflow\backend
.venv\Scripts\activate
pytest
```

66 tests pass hone chahiye. Frontend ke liye:

```powershell
cd C:\Projects\shopflow\frontend
npm test
```

12 tests pass hone chahiye.

## 6. (Optional) Redis + Celery workers ke saath

Bina Redis ke background jobs turant usi request mein chal jaate hain. Asli Celery dikhana ho (interview mein accha lagta hai):

1. Redis chahiye. Sabse aasaan: **Docker Desktop** install karo, phir `docker run -p 6379:6379 redis:7-alpine`. (Windows pe Memurai bhi Redis ki jagah chal jata hai.)
2. `backend\.env` mein `REDIS_URL=redis://localhost:6379/0` likho aur `runserver` restart karo.
3. Nayi PowerShell window, backend folder, `.venv\Scripts\activate`, phir:

```powershell
celery -A config worker --loglevel=info --pool=solo
```

Windows pe `--pool=solo` zaroori hai. Ab order place karoge to worker window mein email aur low-stock wale jobs chalte dikhenge. `http://localhost:8000/api/health/` pe `"background_jobs": "celery worker"` dikhega.

Scheduled jobs (unpaid orders auto-cancel, daily sales report) ke liye ek aur window mein: `celery -A config beat --loglevel=info`

## 7. (Optional) Docker se sab ek saath

Docker Desktop install ho to project folder mein:

```powershell
cd C:\Projects\shopflow
docker compose up --build
```

Isme Django, Celery worker, beat, Redis aur Postgres sab chalte hain. **http://localhost:8000** kholo.

## 8. Resume / interview ke liye points

- Django REST Framework se poora e-commerce backend: JWT auth (refresh rotation, logout blacklist), cart, wishlist, coupons, orders, reviews.
- Order logic service layer mein: `select_for_update` se stock lock, taaki do log aakhri piece ek saath na khareed sakein; order item mein price snapshot.
- Order status machine aur timeline; cancel pe stock wapas, coupon free, demo payment refund.
- Celery + Redis: order emails, low-stock alerts, unpaid orders auto-cancel (beat), daily sales report. Tasks `transaction.on_commit` ke baad chalte hain.
- Redis caching with versioned keys, signals se cache invalidate; `X-Cache` header se HIT/MISS dikhta hai.
- Swagger docs (drf-spectacular), rate limiting, filters/search/sorting, pagination.
- 66 backend tests (pytest) + 12 frontend tests, Docker + docker-compose.

## Dikkat aaye to

- **`npm install` error**: Node LTS version hai na, check karo. Folder OneDrive ke andar ho to bahar `C:\Projects` mein rakho.
- **Frontend pe "Cannot reach the server"**: backend wali window mein `runserver` chal raha hai na, check karo.
- **Port 8000 busy**: `python manage.py runserver 8001` chalao, aur `frontend\vite.config.js` mein 8000 ko 8001 kar do.
- **Login nahi ho raha**: `python manage.py seed_demo` ek baar aur chalao.
