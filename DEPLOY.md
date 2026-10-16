# Serverga chiqarish

Server: Ubuntu 24.04, kamida 2 CPU / 4 GB RAM (DigitalOcean, Hetzner va h.k.).
Hammasi Docker'da ishlaydi: PostgreSQL, Django (gunicorn), Telegram bot, Caddy (veb-panel + avtomatik SSL).

## 1. Kod GitHub'da

PyCharm: **Git → GitHub → Share Project on GitHub** → *Private* belgilang → Share.

## 2. Serverni tayyorlash (bir marta)

Mac terminalida (`<IP>` — server manzili, `<login>` — GitHub loginingiz):

```bash
cd ~/PycharmProjects/test-platforma
scp deploy/setup.sh root@<IP>:/root/
ssh -t root@<IP> "bash /root/setup.sh git@github.com:<login>/test-platforma.git"
```

Skript so'raydi:
1. **Deploy key** — ko'rsatilgan qatorni GitHub → repozitoriy → Settings → Deploy keys → Add deploy key ga qo'shing, Enter bosing.
2. Egasi logini va paroli, email.

Oxirida manzil chiqadi: `https://<IP-chiziqcha bilan>.sslip.io` (domen kerak emas — sslip.io bepul).
Tashkilotlar: `https://<manzil>.<IP-chiziqcha bilan>.sslip.io`.

## 3. Avtomatik deploy (GitHub Actions)

GitHub → repozitoriy → Settings → Secrets and variables → Actions → **New repository secret**:

| Nomi | Qiymati |
| --- | --- |
| `SERVER_HOST` | server IP manzili |
| `SSH_KEY` | setup.sh oxirida chiqqan kalit (BEGIN ... END qatorlari bilan) |

Shundan keyin har **push** da: testlar → veb-panel yig'iladi → hammasi o'tsa serverga chiqadi (3–6 daqiqa).
Test yiqilsa — serverga chiqmaydi, eski versiya ishlab turadi. Natija: GitHub → **Actions**.

## Kundalik buyruqlar

Serverda: `ssh root@<IP>`, so'ng `cd /opt/test-platforma`

```bash
C="docker compose -f docker-compose.prod.yml"
$C ps                         # holat
$C logs -f --tail 100 backend # server loglari (bot: bot, SSL: web)
$C restart bot                # bot tokenini o'zgartirgandan keyin
sudo -u deploy bash deploy/update.sh   # qo'lda yangilash
ls -lh /opt/backups           # zaxira nusxalar (har kuni 03:30)
```

Tiklash: `deploy/restore.md`.

## Domen ulash (keyinroq)

DNS'da ikkita **A** yozuv: `@` → IP va `*` → IP. So'ng `.env` da `BASE_DOMAIN` ni o'zgartiramiz — tashkilotlar manzilini ko'chirish buyrug'ini o'sha paytda qo'shamiz.
