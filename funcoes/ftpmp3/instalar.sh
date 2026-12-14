#!/usr/bin/env bash
# PlayRide · instala (ou atualiza) o serviço da música do teste de FTP no Google Cloud.
# Corre no Cloud Shell (console.cloud.google.com → ícone >_ em cima à direita), dentro desta pasta:
#   bash instalar.sh
# Pode correr-se outra vez sem problema (só atualiza o que faltar).
set -euo pipefail
PROJETO=perfil-de-aula
REGIAO=europe-west1
BALDE=perfil-de-aula.firebasestorage.app
SA=playride-ftpmp3
SA_EMAIL="$SA@$PROJETO.iam.gserviceaccount.com"
cd "$(dirname "$0")"

echo "▶ Projeto $PROJETO"
gcloud config set project "$PROJETO" >/dev/null

echo "▶ A ligar as APIs (a primeira vez demora 1-2 min)…"
gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com iamcredentials.googleapis.com firebasedatabase.googleapis.com >/dev/null

echo "▶ Conta de serviço $SA_EMAIL"
gcloud iam service-accounts describe "$SA_EMAIL" >/dev/null 2>&1 || \
  gcloud iam service-accounts create "$SA" --display-name="PlayRide: música do teste de FTP" >/dev/null
# ler os PIN no Realtime Database
gcloud projects add-iam-policy-binding "$PROJETO" --member="serviceAccount:$SA_EMAIL" \
  --role=roles/firebasedatabase.viewer --condition=None >/dev/null
# ler o MP3 no Storage (o link assinado usa esta permissão)
gcloud storage buckets add-iam-policy-binding "gs://$BALDE" --member="serviceAccount:$SA_EMAIL" \
  --role=roles/storage.objectViewer >/dev/null
# assinar os links com a própria conta (sem chaves guardadas em lado nenhum)
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" --member="serviceAccount:$SA_EMAIL" \
  --role=roles/iam.serviceAccountTokenCreator >/dev/null

echo "▶ A publicar a função ftpmp3 (2-4 min)…"
gcloud functions deploy ftpmp3 --gen2 --region="$REGIAO" --runtime=go126 --source=. \
  --entry-point=FtpMp3 --trigger-http --allow-unauthenticated --service-account="$SA_EMAIL" \
  --memory=256Mi --max-instances=5 --timeout=20s --quiet >/dev/null

echo "▶ Teste rápido (sem sessão tem de responder 401):"
URL="https://$REGIAO-$PROJETO.cloudfunctions.net/ftpmp3"
curl -s -o /dev/null -w "   %{http_code}\n" -X POST "$URL"
echo "✅ Pronto: $URL"
echo "   Na app do professor: Gestão → Teste de FTP deve mostrar \"🟢 Serviço da música ligado\"."
