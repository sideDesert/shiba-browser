#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

kube=(kubectl --context shiba --namespace shiba-backend)
cluster_url=$(kubectl --context shiba config view --minify -o 'jsonpath={.clusters[0].cluster.server}')
cluster_ca=$(kubectl --context shiba config view --minify --flatten --raw -o 'jsonpath={.clusters[0].cluster.certificate-authority-data}')
: "${cluster_url:?The shiba context needs an API server URL}"
: "${cluster_ca:?The shiba context needs the cluster CA certificate}"

"${kube[@]}" apply -f k8s/civo-deployer.yml

encoded_token=
for ((attempt = 0; attempt < 15; attempt++)); do
  encoded_token=$("${kube[@]}" get secret shiba-ci-token -o 'jsonpath={.data.token}')
  if [[ -n "$encoded_token" ]]; then
    break
  fi
  sleep 2
done
: "${encoded_token:?Kubernetes did not issue the shiba-ci token}"
token=$(printf '%s' "$encoded_token" | openssl base64 -d -A)

gh secret set CIVO_KUBECONFIG --repo sideDesert/shiba-browser --env production <<EOF
apiVersion: v1
kind: Config
clusters:
  - name: shiba
    cluster:
      server: $cluster_url
      certificate-authority-data: $cluster_ca
users:
  - name: shiba-ci
    user:
      token: $token
contexts:
  - name: shiba-ci
    context:
      cluster: shiba
      user: shiba-ci
      namespace: shiba-backend
current-context: shiba-ci
EOF
