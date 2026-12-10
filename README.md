# Shiba Browser

Shiba lets people share a virtual browser in a chatroom. A Go backend starts a Chromium pod in Kubernetes, and LiveKit streams the browser to participants.

- [Web frontend](frontend/)
- [Go server](cmd/server/)
- [Browser container](etc/browser-container/)
- [Kubernetes manifests](k8s/)
- [Local development tasks](Taskfile.yml)
