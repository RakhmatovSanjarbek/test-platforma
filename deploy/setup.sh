#!/usr/bin/env bash
# Yangi serverni bir marta tayyorlash (Ubuntu 24.04, root sifatida):
#   bash setup.sh git@github.com:<login>/test-platforma.git
# Nima qiladi: swap, Docker, xavfsizlik devori, «deploy» foydalanuvchisi, GitHub kalitlari,
# loyihani yuklab olish, .env (maxfiy kalitlar) yaratish, ishga tushirish, kunlik zaxira nusxa.
set -euo pipefail

REPO="${1:?Foydalanish: bash setup.sh git@github.com:<login>/test-platforma.git}"
APP=/opt/test-platforma
say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }

[ "$(id -u)" = 0 ] || { echo "root sifatida ishga tushiring"; exit 1; }

say "1/8 Tizim yangilanmoqda"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get -yq upgrade
apt-get -yq install git curl ufw fail2ban unattended-upgrades

say "2/8 Swap (2 GB) — xotira yetmay qolsa server qotib qolmasin"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "3/8 Docker"
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

say "4/8 Xavfsizlik devori: faqat SSH, HTTP, HTTPS"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw --force enable

say "5/8 «deploy» foydalanuvchisi va kalitlar"
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
D=/home/deploy/.ssh
mkdir -p $D && chmod 700 $D
# a) Server GitHub'dan kodni o'qishi uchun (Deploy key, faqat o'qish)
[ -f $D/id_ed25519 ] || ssh-keygen -q -t ed25519 -N "" -C "server-deploy-key" -f $D/id_ed25519
# b) GitHub Actions serverga kirishi uchun
[ -f $D/actions ] || ssh-keygen -q -t ed25519 -N "" -C "github-actions" -f $D/actions
grep -qf $D/actions.pub $D/authorized_keys 2>/dev/null || cat $D/actions.pub >> $D/authorized_keys
ssh-keyscan -q github.com >> $D/known_hosts 2>/dev/null
chmod 600 $D/authorized_keys
chown -R deploy:deploy $D

echo
echo "-------------------------------------------------------------------------"
echo " GitHub → repozitoriy → Settings → Deploy keys → Add deploy key"
echo " Title: server     Key: (quyidagi qatorni to'liq nusxalang)"
echo
cat $D/id_ed25519.pub
echo "-------------------------------------------------------------------------"
read -rp "Qo'shib bo'lgach Enter bosing... " _

say "6/8 Loyiha yuklab olinmoqda"
mkdir -p $APP && chown deploy:deploy $APP
if [ ! -d $APP/.git ]; then
  sudo -u deploy git clone "$REPO" $APP
fi

say "7/8 Sozlamalar (.env)"
if [ ! -f $APP/.env ]; then
  IP=$(curl -fsS4 https://ifconfig.me || hostname -I | awk '{print $1}')
  DOMAIN="${DOMAIN:-${IP//./-}.sslip.io}"
  read -rp "Egasi (siz) logini [owner]: " OWNER; OWNER=${OWNER:-owner}
  while :; do
    read -rsp "Egasi paroli (kamida 10 belgi): " OWNER_PW; echo
    [ ${#OWNER_PW} -ge 10 ] && break
    echo "Parol juda qisqa."
  done
  read -rp "Email (SSL sertifikat xabarlari uchun): " EMAIL
  cat > $APP/.env <<ENV
DJANGO_DEBUG=0
DJANGO_SECRET_KEY=$(openssl rand -hex 32)
BASE_DOMAIN=$DOMAIN
ACME_EMAIL=$EMAIL
POSTGRES_DB=testplatforma
POSTGRES_USER=postgres
POSTGRES_PASSWORD=$(openssl rand -hex 16)
OWNER_USERNAME=$OWNER
OWNER_PASSWORD=$OWNER_PW
GUNICORN_WORKERS=3
ENV
  chmod 600 $APP/.env && chown deploy:deploy $APP/.env
fi
DOMAIN=$(grep ^BASE_DOMAIN= $APP/.env | cut -d= -f2)

say "8/8 Ishga tushirish (birinchi marta 5–10 daqiqa)"
sudo -u deploy bash $APP/deploy/update.sh
# Kunlik zaxira nusxa — har kuni soat 03:30 da
mkdir -p /opt/backups && chown deploy:deploy /opt/backups
echo "30 3 * * * deploy bash $APP/deploy/backup.sh >> /opt/backups/backup.log 2>&1" > /etc/cron.d/testplatforma-backup

echo
echo "========================================================================="
echo " TAYYOR!  Egasi paneli:  https://$DOMAIN"
echo "          Tashkilotlar:  https://<manzil>.$DOMAIN"
echo
echo " GitHub → Settings → Secrets and variables → Actions → New repository secret:"
echo "   SERVER_HOST = $(curl -fsS4 https://ifconfig.me 2>/dev/null || echo "$DOMAIN")"
echo "   SSH_KEY     = quyidagi kalitning hammasi (BEGIN va END qatorlari bilan):"
echo
cat $D/actions
echo "========================================================================="
