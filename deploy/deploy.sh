#!/usr/bin/env bash
# Deploy SIPLAS Makassar ke Google Cloud Run + Pub/Sub. Jalankan dari Cloud Shell di root repo.
# Pemakaian: PROJECT_ID=proyek-anda REGION=asia-southeast2 GEMINI_API_KEY=xxx bash deploy/deploy.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:?isi PROJECT_ID}"
REGION="${REGION:-asia-southeast2}"   # Jakarta
REPO="siplas"
IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/siplas:latest"

gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com pubsub.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com
gcloud artifacts repositories describe "$REPO" --location "$REGION" >/dev/null 2>&1 || \
  gcloud artifacts repositories create "$REPO" --repository-format docker --location "$REGION"

gcloud builds submit --tag "$IMAGE" .

# Izin: akun layanan Cloud Run boleh publish event; agen Pub/Sub boleh memindahkan pesan gagal ke DLQ
PNUM=$(gcloud projects describe "$PROJECT_ID" --format 'value(projectNumber)')
RUN_SA="$PNUM-compute@developer.gserviceaccount.com"
PUBSUB_SA="service-$PNUM@gcp-sa-pubsub.iam.gserviceaccount.com"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:$RUN_SA" --role roles/pubsub.publisher --condition None >/dev/null

COMMON="--image $IMAGE --region $REGION --allow-unauthenticated --memory 512Mi"
BASE_ENV="EVENT_BUS=pubsub,GOOGLE_CLOUD_PROJECT=$PROJECT_ID"

# Catatan MVP: data JSON di /tmp hanya ada di instance itu sendiri, jadi layanan ber-state
# dikunci tepat 1 instance (min=max=1) agar saldo/data konsisten selama demo.
for svc in setoran poin iuran ai analitik notifikasi; do
  EXTRA=""
  [ "$svc" = "ai" ] && EXTRA=",GEMINI_API_KEY=${GEMINI_API_KEY:-}"
  gcloud run deploy "siplas-$svc" $COMMON --min-instances 1 --max-instances 1 --set-env-vars "SERVICE=$svc,$BASE_ENV$EXTRA"
done

url() { gcloud run services describe "siplas-$1" --region "$REGION" --format 'value(status.url)'; }
IURAN_POIN="POIN_URL=$(url poin)"
gcloud run services update siplas-iuran --region "$REGION" --update-env-vars "$IURAN_POIN"

GW_ENV="SERVICE=gateway,$BASE_ENV"
for svc in setoran poin iuran ai analitik notifikasi; do
  GW_ENV="$GW_ENV,$(echo "$svc" | tr a-z A-Z)_URL=$(url "$svc")"
done
gcloud run deploy siplas-gateway $COMMON --max-instances 3 --set-env-vars "$GW_ENV"

# Topic & push subscription (sesuai lib/config.js SUBSCRIPTIONS) + dead-letter topic
gcloud pubsub topics describe siplas-dlq >/dev/null 2>&1 || gcloud pubsub topics create siplas-dlq
gcloud pubsub topics add-iam-policy-binding siplas-dlq --member "serviceAccount:$PUBSUB_SA" --role roles/pubsub.publisher >/dev/null
declare -A SUBS=(
  [pickup-requested]="notifikasi analitik"
  [waste-classified]="analitik"
  [waste-deposited]="poin analitik notifikasi"
  [points-credited]="notifikasi analitik"
  [points-redeemed]="notifikasi analitik"
  [dues-paid]="notifikasi analitik"
)
for topic in "${!SUBS[@]}"; do
  gcloud pubsub topics describe "$topic" >/dev/null 2>&1 || gcloud pubsub topics create "$topic"
  for svc in ${SUBS[$topic]}; do
    sub="$topic-$svc"
    gcloud pubsub subscriptions describe "$sub" >/dev/null 2>&1 || gcloud pubsub subscriptions create "$sub" \
      --topic "$topic" --push-endpoint "$(url "$svc")/events" \
      --dead-letter-topic siplas-dlq --max-delivery-attempts 10 --min-retry-delay 2s --max-retry-delay 30s
    gcloud pubsub subscriptions add-iam-policy-binding "$sub" --member "serviceAccount:$PUBSUB_SA" --role roles/pubsub.subscriber >/dev/null
  done
done

echo "Selesai. Buka: $(url gateway)"
