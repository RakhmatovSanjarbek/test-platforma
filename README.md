# Test platformasi

O'quv markaz va xususiy maktablar uchun DTM uslubidagi test tizimi: test bazasi, shaxsiy savollar kitobi va titul, telefon orqali skanerlash, Telegram bot orqali natija.

Hozirgi holat: **1-bosqich «Asos»** tayyor — tashkilotlar va litsenziya, rollar va kirish, sinflar, o'quvchilar va fanlar. Interfeys 3 tilda: o'zbek (lotin), o'zbek (kirill), rus.

## Tarkibi

| Papka | Nima | Texnologiya |
| --- | --- | --- |
| `backend/` | Server va API | Python 3.12, Django 5.2, Django REST Framework, django-tenants, PostgreSQL 16 |
| `web/` | Egasi, direktor, administrator va o'qituvchi paneli | React 19, TypeScript, Vite, Tailwind CSS |
| `mobile/` | Titul skaneri (keyingi bosqich) | Flutter |
| `bot/` | Natija boti (keyingi bosqich) | aiogram |

Har bir tashkilot PostgreSQL da **alohida sxemada** saqlanadi va o'z manzilida ochiladi:

- Egasi paneli: `http://localhost:5173`
- Tashkilot: `http://<manzil>.localhost:5173` (masalan `http://ilm.localhost:5173`)

Brauzer sifatida **Chrome** ishlating: u `*.localhost` manzillarini o'zi taniydi.

## 1-usul: Docker bilan ishga tushirish (tavsiya)

Kerak: [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
cp .env.example .env        # OWNER_PASSWORD ni o'zgartiring (kamida 10 belgi)
docker compose up --build
```

Birinchi ishga tushirishda baza yaratiladi va egasi akkaunti ochiladi. So'ng `http://localhost:5173` ga `.env` dagi `OWNER_USERNAME` va `OWNER_PASSWORD` bilan kiring.

## 2-usul: Dockersiz (macOS)

```bash
# PostgreSQL
brew install postgresql@16
brew services start postgresql@16
createdb testplatforma

# Server
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export POSTGRES_USER=$(whoami)
python manage.py migrate_schemas --shared
python manage.py bootstrap --owner-password "OzingizningParolingiz2026"
python manage.py runserver

# Veb-panel (yangi terminalda)
cd web
npm install
npm run dev
```

## Birinchi tekshiruv

1. `http://localhost:5173` — egasi sifatida kiring va «Yangi tashkilot» tugmasini bosing.
2. Tizim direktor uchun login va bir martalik parol beradi.
3. Tashkilot manziliga (`http://<manzil>.localhost:5173`) direktor sifatida kiring va yangi parol o'rnating.
4. Direktor administrator qo'shadi; administrator o'qituvchilar, fanlar, sinflar va o'quvchilarni kiritadi.

## Tillar

Interfeys matnlari kodda o'zbek lotinida yoziladi: `t("Sinflar")`.

- **Kirill** varianti avtomatik hosil bo'ladi (`web/src/i18n/translit.ts`).
- **Rus** tarjimalari `web/src/i18n/ru.ts` da. Yangi matn qo'shilganda tekshiring:

```bash
cd web && npm run i18n:check
```

## Testlar

```bash
cd backend && source .venv/bin/activate
python manage.py test tests
```

## Xavfsizlik bo'yicha asosiy qoidalar

- Har bir tashkilot alohida sxemada; token faqat o'zi berilgan tashkilotda ishlaydi.
- Parollar Argon2 bilan xeshlanadi; bir martalik parol 72 soat amal qiladi.
- 5 marta xato kiritilsa akkaunt 15 daqiqaga bloklanadi.
- Parol tiklansa yoki o'zgarsa, eski seanslar darhol yopiladi.
- Litsenziya muddati tugasa 7 kun faqat ko'rish rejimi, so'ng to'liq blok.
- O'quvchilar o'chirilmaydi, faqat arxivlanadi. Barcha muhim amallar jurnalga yoziladi.

Production uchun `.env` da `DJANGO_DEBUG=0`, kuchli `DJANGO_SECRET_KEY` va haqiqiy `BASE_DOMAIN` qo'ying.
