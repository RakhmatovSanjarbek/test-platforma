# Test Platforma

O'quv markazlari va xususiy maktablar uchun ko'p tashkilotli (multi-tenant) test va imtihon boshqaruv platformasi. Tashkilotlar, o'quvchilar, test bazasi, imtihon jarayoni va natijalarni yagona tizimda boshqarishga mo'ljallangan.

## Imkoniyatlar
- Tashkilotlar va ularning alohida kabinetlari.
- Egasi, direktor, administrator va o'qituvchi rollari.
- O'quvchilar, sinflar va fanlarni boshqarish.
- Savollar bazasi va test variantlari.
- Imtihonlar, auditoriya va joylashuv rejalari.
- OMR/titul varaqalarini qayta ishlash modullari.
- Natijalar, tahlil va sertifikat/diplom generatsiyasi.
- Telegram bot moduli.
- O'zbek lotin, o'zbek kirill va rus tillari.
- Audit jurnali va tenant ma'lumotlarini ajratish.

## Texnologiyalar
- Backend: Python, Django 5.2, Django REST Framework, django-tenants
- Database: PostgreSQL 16
- Frontend: React 19, TypeScript, Vite, Tailwind CSS
- Data fetching: TanStack Query
- Hujjatlar: OpenPyXL, xlrd, python-pptx
- Rasm qayta ishlash: OpenCV, NumPy
- Deployment: Docker Compose, Caddy, Cloudflare Tunnel

## Tuzilma
- backend/ — API, autentifikatsiya, tashkilot, maktab, imtihon va audit modullari
- web/ — egasi va tashkilot foydalanuvchilari uchun interfeys
- deploy/ — server, backup va restore skriptlari
- docker-compose.yml — lokal ishlab chiqish muhiti

## Ishga tushirish
Talablar: Docker Desktop va Git.

```bash
git clone https://github.com/RakhmatovSanjarbek/test-platforma.git
cd test-platforma
cp .env.example .env
```

.env ichidagi parol va maxfiy qiymatlarni o'zgartiring, keyin:

```bash
docker compose up --build
```

Lokal manzillar:
- Egasi paneli: http://localhost:5173
- Backend API: http://localhost:8000
- Tashkilot paneli: http://<tenant>.localhost:5173

## Testlar
```bash
cd backend
python manage.py test tests
```

Frontend:
```bash
cd web
npm install
npm run typecheck
npm run i18n:check
npm run build
```

## Xavfsizlik
Tenant ma'lumotlari alohida PostgreSQL sxemalarida saqlanadi. Parollar Argon2 bilan xeshlanadi. Maxfiy sozlamalarni .env orqali boshqaring; haqiqiy .env faylini Git'ga yubormang.

Loyiha faol ishlab chiqilmoqda. Qo'shimcha deployment ma'lumotlari DEPLOY.md va deploy/ ichida.
