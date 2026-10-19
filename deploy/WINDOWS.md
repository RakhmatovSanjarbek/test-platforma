# Windows kompyuterni server qilish (Cloudflare Tunnel + o'z domeningiz)

Natija: `https://sanjarbekr.uz` — egasi paneli, `https://<maktab>.sanjarbekr.uz` — har bir maktab.
SSL'ni Cloudflare tekin beradi. Routerda port ochish, oq IP kerak emas.
Quyida `sanjarbekr.uz` o'rniga o'z domeningizni yozing.

Buyruqlar **PowerShell**'da, loyiha papkasida bajariladi (Start → «PowerShell» → `cd` bilan papkaga kiring).

---

## 1. Docker Desktop

1. https://www.docker.com/products/docker-desktop/ → **Download for Windows** → o'rnating (WSL 2 taklif qilsa — rozi bo'ling) → kompyuterni qayta yoqing.
2. Docker Desktop → ⚙ Settings → General → **Start Docker Desktop when you sign in** ✔.
3. Tekshirish: `docker version` — xatosiz chiqsa, tayyor.

Kompyuter uxlamasin: Windows Sozlamalar → Tizim → Quvvat → «Uyqu rejimi» → **Hech qachon**.

## 2. Loyihani yangilash

```powershell
git pull
```

## 3. Domenni Cloudflare'ga ulash (bir marta)

1. https://dash.cloudflare.com → ro'yxatdan o'ting (email + parol).
2. **Add a domain** (Domen qo'shish) → `sanjarbekr.uz` → **Free** rejani tanlang.
3. Cloudflare 2 ta **nameserver** beradi (masalan `anna.ns.cloudflare.com`, `bob.ns.cloudflare.com`).
4. Airnet → Sotib olingan domenlar → domeningiz → DNS-serverlar → **«DNS-serverni ko'rsatish»** → shu 2 tasini yozib saqlang.
5. Cloudflare «domeningiz faol» (Active) deb email yuborguncha kuting — bir necha soatgacha.

## 4. Tunnel yaratish (bir marta)

```powershell
mkdir cloudflared
docker run -it --rm -v "${PWD}\cloudflared:/home/nonroot/.cloudflared" cloudflare/cloudflared:latest tunnel login
```
Ekranda havola chiqadi → brauzerda oching → domeningizni tanlab **Authorize** bosing.

```powershell
docker run -it --rm -v "${PWD}\cloudflared:/home/nonroot/.cloudflared" cloudflare/cloudflared:latest tunnel create testplatforma
```
Javobda `Created tunnel testplatforma with id 1a2b3c4d-....` chiqadi — shu **id**ni nusxalang.

Manzillarni tunnelga yo'naltirish:
```powershell
docker run -it --rm -v "${PWD}\cloudflared:/home/nonroot/.cloudflared" cloudflare/cloudflared:latest tunnel route dns testplatforma sanjarbekr.uz
docker run -it --rm -v "${PWD}\cloudflared:/home/nonroot/.cloudflared" cloudflare/cloudflared:latest tunnel route dns testplatforma "*.sanjarbekr.uz"
```
(Xato bersa: Cloudflare → domen → DNS → Records → **Add record**: Type `CNAME`, Name `@` va ikkinchisi `*`, Target `<id>.cfargotunnel.com`, Proxy ✔.)

Sozlama fayli:
```powershell
copy deploy\cloudflared-config.example.yml cloudflared\config.yml
notepad cloudflared\config.yml
```
`TUNNEL_ID` ni (2 joyda) id bilan, `sanjarbekr.uz` ni (2 joyda) domeningiz bilan almashtiring, saqlang.

## 5. Sozlamalar (.env)

```powershell
copy deploy\env.tunnel.example .env
notepad .env
```
`DJANGO_SECRET_KEY`, `BASE_DOMAIN`, `POSTGRES_PASSWORD`, `OWNER_USERNAME`, `OWNER_PASSWORD` ni to'ldiring, saqlang.
Bu fayl va `cloudflared` papkasi — maxfiy: hech kimga bermang, GitHub'ga chiqmaydi.

## 6. Ishga tushirish

```powershell
docker compose -f docker-compose.tunnel.yml up -d --build
```
Birinchi marta 5–15 daqiqa. Keyin `https://sanjarbekr.uz` ni oching → `.env` dagi egasi login/paroli bilan kiring → maktab yarating → u `https://<maktab>.sanjarbekr.uz` da ochiladi.

Kompyuter qayta yonsa — Windows'ga kirishingiz bilan Docker Desktop hammasini o'zi qayta ishga tushiradi.

## Kundalik buyruqlar

```powershell
docker compose -f docker-compose.tunnel.yml ps                 # holat
docker compose -f docker-compose.tunnel.yml logs -f --tail 50 backend   # loglar (bot: bot, tunnel: tunnel)
git pull; docker compose -f docker-compose.tunnel.yml up -d --build    # yangilash
docker compose -f docker-compose.tunnel.yml restart bot        # bot tokenini kiritgandan keyin
```

## Mac'dagi ma'lumotlarni ko'chirish (ixtiyoriy)

Avval 6-qadam bajarilgan bo'lsin. Mac'da (terminal, `backend` papkasida):
```bash
"$(brew --prefix postgresql@16)/bin/pg_dump" -h localhost -p 5433 -U $(whoami) -Fc testplatforma > baza.dump
tar czf media.tgz media
```
`baza.dump` va `media.tgz` ni Windows'dagi loyiha papkasiga ko'chiring (fleshka, Telegram «Saqlangan xabarlar» va h.k.), so'ng PowerShell'da:
```powershell
docker compose -f docker-compose.tunnel.yml stop backend bot
docker compose -f docker-compose.tunnel.yml cp baza.dump db:/tmp/baza.dump
docker compose -f docker-compose.tunnel.yml exec db sh -c "dropdb -U postgres testplatforma && createdb -U postgres testplatforma && pg_restore -U postgres -d testplatforma --no-owner /tmp/baza.dump"
docker compose -f docker-compose.tunnel.yml run --rm -v "${PWD}:/import" backend sh -c "tar xzf /import/media.tgz -C /app && python manage.py change_domain localhost sanjarbekr.uz"
docker compose -f docker-compose.tunnel.yml up -d
```
Shundan keyin Mac'dagi maktablar, o'quvchilar, natijalar — hammasi serverda, manzillar `<maktab>.sanjarbekr.uz` bo'ladi. Egasi login/paroli ham Mac'dagidek.
