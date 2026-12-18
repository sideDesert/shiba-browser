#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

kube=(kubectl --context shiba --namespace shiba-backend)

"${kube[@]}" apply -f k8s/namespaces.yml

existing_secret=$("${kube[@]}" get secret shiba-secrets --ignore-not-found -o name)
if [[ -z "$existing_secret" ]]; then
  read -rs -p 'Google OAuth client secret: ' google_client_secret
  printf '\n'
  read -r -p 'LiveKit Cloud URL (wss://...): ' livekit_url
  read -rs -p 'LiveKit API key: ' livekit_api_key
  printf '\n'
  read -rs -p 'LiveKit API secret: ' livekit_api_secret
  printf '\n'

  : "${google_client_secret:?Google OAuth client secret is required}"
  : "${livekit_api_key:?LiveKit API key is required}"
  : "${livekit_api_secret:?LiveKit API secret is required}"
  if [[ "$livekit_url" != wss://?* ]]; then
    printf 'Enter the LiveKit Cloud URL starting with wss://.\n' >&2
    exit 1
  fi

  postgres_password=$(openssl rand -hex 32)
  jwt_secret=$(openssl rand -hex 32)

  printf '%s\n' \
    "POSTGRES_PASSWORD=$postgres_password" \
    "DATABASE_URL=postgres://postgres:$postgres_password@database:5432/shiba?sslmode=disable" \
    "JWT_SECRET=$jwt_secret" \
    "GOOGLE_CLIENT_SECRET=$google_client_secret" \
    "LIVEKIT_URL=$livekit_url" \
    "LIVEKIT_API_KEY=$livekit_api_key" \
    "LIVEKIT_API_SECRET=$livekit_api_secret" |
    "${kube[@]}" create secret generic shiba-secrets --from-env-file=/dev/stdin

  unset postgres_password jwt_secret google_client_secret livekit_api_key livekit_api_secret
else
  printf 'Reusing shiba-secrets.\n'
fi

bash etc/scripts/nats-credentials.sh shiba
kubectl --context shiba apply -f k8s/browser-rbac.yml
kubectl --context shiba apply -k k8s
"${kube[@]}" rollout status statefulset/postgres --timeout=300s
"${kube[@]}" rollout status deployment/nats-secure --timeout=300s

# A running Postgres pod may still be initializing its database.
deadline=$((SECONDS + 60))
until "${kube[@]}" --request-timeout=5s exec postgres-0 -- \
  pg_isready -q -h 127.0.0.1 -U postgres -d shiba; do
  if (( SECONDS >= deadline )); then
    printf 'PostgreSQL did not become ready. Check: kubectl --context shiba -n shiba-backend logs postgres-0\n' >&2
    exit 1
  fi
  sleep 2
done

"${kube[@]}" create configmap shiba-migrations --from-file=migrations/ --dry-run=client -o yaml |
  "${kube[@]}" apply -f -
"${kube[@]}" apply -f k8s/migrate-job.yml
"${kube[@]}" wait --for=condition=complete job/shiba-migrate --timeout=180s

printf 'PostgreSQL and NATS are ready. Database migrations completed.\n'
