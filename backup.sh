#!/bin/bash
set -euo pipefail
# ─────────────────────────────────────────────
# backup.sh — Sauvegarde de RHS Controler (base de données + fichiers envoyés)
# Usage : ./backup.sh            (depuis /opt/rhs)
# Automatique chaque nuit :  crontab -e  puis ajouter
#   30 2 * * * cd /opt/rhs && ./backup.sh >> sauvegardes/backup.log 2>&1
# ─────────────────────────────────────────────
cd "$(dirname "$0")"
GARDER=${GARDER_SAUVEGARDES:-14}           # nombre de sauvegardes conservées
COMPOSE="docker compose -f docker-compose.prod.yml"
DOSSIER="sauvegardes/$(date +%Y%m%d-%H%M)"
mkdir -p "$DOSSIER"

set -a; source .env.prod; set +a

echo "[$(date '+%F %T')] Sauvegarde dans $DOSSIER"

# 1. Base de données (format compressé, restaurable avec pg_restore)
$COMPOSE exec -T postgres pg_dump -U rhs -d rhs_planning -Fc > "$DOSSIER/base.dump"

# 2. Fichiers envoyés (rapports, documents des sites, dossiers du personnel, logos…)
# (volume monté sur /app/uploads dans le conteneur backend de CE projet)
VOLUME=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app/uploads"}}{{.Name}}{{end}}{{end}}' "$($COMPOSE ps -q backend)" 2>/dev/null || true)
if [ -n "$VOLUME" ]; then
  docker run --rm -v "$VOLUME":/data:ro -v "$PWD/$DOSSIER":/sortie alpine \
    tar czf /sortie/uploads.tar.gz -C /data .
else
  echo "ATTENTION : volume des fichiers introuvable (backend arrêté ?) — fichiers non sauvegardés"
fi

# Contrôle : une sauvegarde vide est une erreur
[ -s "$DOSSIER/base.dump" ] || { echo "ERREUR : sauvegarde de la base vide"; exit 1; }
echo "[$(date '+%F %T')] OK : $(du -sh "$DOSSIER" | cut -f1)"

# 3. Rotation : on ne garde que les $GARDER plus récentes
ls -1d sauvegardes/20* 2>/dev/null | head -n -"$GARDER" | xargs -r rm -rf

# Restauration (en cas de besoin) :
#   docker compose -f docker-compose.prod.yml exec -T postgres pg_restore -U rhs -d rhs_planning --clean --if-exists < sauvegardes/AAAAMMJJ-HHMM/base.dump
#   docker run --rm -v <volume_uploads>:/data -v $PWD/sauvegardes/AAAAMMJJ-HHMM:/s alpine sh -c 'cd /data && tar xzf /s/uploads.tar.gz'
