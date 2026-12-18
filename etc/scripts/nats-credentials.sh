#!/usr/bin/env bash
set -euo pipefail
umask 077
k=(kubectl --context "${1:?explicit Kubernetes context required}" -n shiba-backend)
existing=$("${k[@]}" get secret nats-client nats-tls --ignore-not-found -o name)
if [[ -n "$existing" ]]; then
  [[ $(echo "$existing" | wc -l) -eq 2 ]] || { echo "Incomplete NATS secrets; restore the missing secret" >&2; exit 1; }
  exit 0
fi
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cd "$dir"
printf 'n%s' "$(openssl rand -hex 32)" > password
openssl req -x509 -newkey rsa:3072 -nodes -days 1095 -subj /CN=shiba-nats-ca -keyout ca.key -out ca.crt
openssl req -newkey rsa:2048 -nodes -subj /CN=nats-secure -keyout tls.key -out tls.csr
printf '%s\n' 'subjectAltName=DNS:nats-secure,DNS:nats-secure.shiba-backend,DNS:nats-secure.shiba-backend.svc' 'extendedKeyUsage=serverAuth' > extensions
openssl x509 -req -in tls.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 365 -extfile extensions -out tls.crt
"${k[@]}" create secret tls nats-tls --cert=tls.crt --key=tls.key
"${k[@]}" create secret generic nats-client --from-file=password --from-file=ca.crt
