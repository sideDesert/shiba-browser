# Shiba Browser

Shiba is a watch party built around one shared Chromium browser. Any room member can start a screening and open a page and everyone in the call sees it and hears its audio. When the host pauses a video or follows a link, nobody else has to catch up.

- [Preview the interface](#try-the-interface-locally) with sample data and no sign-in.
- [Host a screening locally](#run-a-real-screening-locally) with two accounts and a real browser.
- [See how it works](#how-a-screening-works) from the host's click to each viewer's screen.

![Shiba II screening with a shared view of a hillside town and four video tiles.](docs/screenshots/screening.webp)

## Inside a room

Open **Lounge → Rooms** to create a room or join with an invite code. Select the conversation and choose **Start Screening** or **Join Screening**. Members can use their microphone and camera and chat while the screening runs.

![Film Club conversation, member list and screening controls in Shiba II’s Lounge.](docs/screenshots/lounge.webp)

> **Privacy** — Everyone in the screening can see the entire Chromium display, including sign-in prompts. Closing the browser keeps the host's cookies and other site data for the next session.

## Try the interface locally

With Node.js 22.12+ and npm installed, run these commands from the repository root.

```sh
cd frontend
npm ci
npm run storybook
```

Open [Application in Storybook](http://127.0.0.1:6006/?path=/story/shiba-ii-application--application) to try Lounge with sample data and simulated calls. Start the full stack below to use real accounts and a shared browser.

## Call a friend

Open a direct chat in Lounge and select **Call / Screen**. Choose **Call** for audio and video or **Start Screening** to launch a shared browser too. Microphones and cameras start off. Your friend has 45 seconds to respond through the in-app alert or **Invites**.

Acceptance creates a private two-person room. It stays out of the room list and has no usable invite link. Leaving the call or switching conversations ends the session for both people. Messages stay in the direct chat. The server checks LiveKit presence to reclaim abandoned rooms.

## How a screening works

1. **Join the call.** The Go API checks room membership and issues a LiveKit token scoped to the call. Each participant connects directly to LiveKit for audio and video.
2. **Start the browser.** When a member launches Chromium, the API asks Kubernetes to create a browser pod with the host's persistent profile. Only one screening can use that profile at a time. Inside the pod, GStreamer captures Chromium’s virtual display and audio.
3. **Watch and interact.** LiveKit forwards the pod’s stream to each viewer. The host’s pointer and keyboard events travel back over a LiveKit data channel to an input handler in the pod. Clicking a link navigates the same Chromium instance everyone is watching.

PostgreSQL stores users, room membership and message history. NATS carries events between backend components. The frontend and Go API handle room operations separately from the media stream. [Browser pod creation](internal/service/container_service.go) · [Capture pipeline](etc/browser-container/entrypoint.sh) · [Frontend media client](frontend/src/features/rooms/media/browser-call.ts)

## Run a real screening locally

You’ll need OpenSSL, Docker running, `kind`, `kubectl`, [Task](https://taskfile.dev/) v3, and the frontend dependencies installed above. Run the `task` commands from the repository root. The local stack includes its own LiveKit server.

### 1. Set up credentials

Create a Google OAuth **Web application** client. Register this exact redirect URI, including the port.

```text
http://localhost:5173/auth/google/callback
```

From the repository root, create the local secrets file if it doesn't already exist.

```sh
cp -n .env.secrets.example .env.secrets
```

Edit `.env.secrets` and add any missing keys from the table. Use a different random value for each secret.

| Variable | Local value |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The ID and secret from the same Google OAuth client. |
| `POSTGRES_PASSWORD` | A local database password. A hex string is easy to use in the connection URL. |
| `DATABASE_URL` | `postgres://postgres:<password>@database:5432/shiba?sslmode=disable`, replacing `<password>` with the value above. |
| `JWT_SECRET` | A random signing secret. Generate one with `openssl rand -hex 32`. |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Choose a local key such as `shiba-local` and generate a separate secret with `openssl rand -hex 32`. Shiba and the local LiveKit server read the same pair. |
| `LIVEKIT_URL` | `ws://livekit.shiba-backend:7880` for connections inside the cluster. |

The example includes a blank `LIVEKIT_URL`. Set it explicitly so the Secret doesn't override the [ConfigMap](k8s/configmap.yml) with an empty value. The web client uses `ws://localhost:7880` through the port forward.

### 2. Start the cluster

```sh
task up              # Create the local kind cluster
task deploy          # Build the API, deploy services and run database migrations
task deploy-browser  # Build Chromium's image and load it into the cluster
task status          # Inspect the nodes and pods
```

The browser image is available now. Its pod starts on demand when a member launches a browser in a call.

### 3. Connect two people

Run each command in a separate terminal and leave it running.

| Command | What it connects |
| --- | --- |
| `task port-forward` | Makes the Go API reachable on localhost port 8080. |
| `task livekit-forward` | Forwards LiveKit signaling and media on ports 7880 and 7881. |
| `task frontend` | Starts the web app with the local LiveKit address. |

1. Open [Shiba](http://localhost:5173) in two browser profiles and sign in with different Google accounts.
2. Create a room in the first profile. Use its invite code to join from the second.
3. Choose **Start Screening** as the invited member, then join from the other profile.
4. Follow a link as the member who started the browser. Both profiles should show the new page.

If the browser doesn't appear, check whether its pod starts.

```sh
kubectl --context kind-shiba -n shiba-browser get pods -w
```

For a one-time browser pod timing summary, verify that your current kubectl context is the intended cluster and that you already have permission to list its browser pods. Then run `python3 etc/scripts/browser_pod_timing.py --current-context`. The output contains only states and elapsed seconds, newest first. A missing or inconsistent interval is `null`. No logs, events or Secrets are requested.

Scheduling can include waiting for a claim. The [sandbox milestone](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-has-network) follows volume setup and networking. The remaining interval to worker start can include pulling the image and resolving configuration. These are approximate boundaries. Container startup alone does not establish that a page is visible or accepts input.

Stop the foreground commands with Ctrl+C. Run `task down` only when you want to **delete the local cluster and its stored data**.

## Production releases

Push application changes to `main`. GitHub Actions tests the affected component and deploys the image digest built from that commit. Roll back application code by reverting on `main` through the same workflow.

## LiveKit on Civo

The [LiveKit Deployment](k8s/civo-livekit.yml) runs one replica on the node labeled `shibabrowser.xyz/livekit=true`. A rollout stops the old pod first, so schedule upgrades between calls.

- The backend and browser publisher use `ws://livekit.shiba-backend:7880` inside the cluster. The frontend returns `wss://livekit.shibabrowser.xyz` to clients. Traefik routes only the `/rtc` prefix to the signaling server.
- Point both `livekit.shibabrowser.xyz` and `turn.shibabrowser.xyz` at the public node. The `livekit-media` Certificate covers both hosts. Traefik uses the TURN hostname to distinguish relay traffic from HTTPS.
- Civo allows inbound UDP 7882 for media, TCP 7881 for ICE fallback and UDP 3478 for TURN. Traefik terminates TURN/TLS on TCP 443 and forwards it to private TCP 5349.
- If Civo replaces the public node, check `kubectl --context shiba get nodes -o wide`. Move the label to the replacement, update DNS and the two addresses in [browser egress](k8s/civo-browser-media.yml), then reapply both manifests.
- Production credentials live in the `shiba-secrets` Secret in `shiba-backend`. Keep the three LiveKit fields in a private `.env.civo.livekit` file separate from KIND's `.env.secrets`. Restart LiveKit and the backend together after key rotation.

## Browser and messaging operations

Each browser user gets a 1 GiB claim on first use. Civo uses ReadWriteOncePod. Local KIND uses ReadWriteOnce and enforces one Pod per user by name. Closing the browser retains site data. The browser streams its whole display, including sign-in prompts, to the screening. Only the person who launched the browser can control it. If they disconnect while others stay, Shiba waits 30 seconds after detecting their absence before closing the browser. Rejoining during that time keeps it running. Once it closes, anyone in the call can start their own browser.

| Signed-in frontend request | Backend request |
| --- | --- |
| GET /api/profile?target=browser | GET /api/users/me/browser/status |
| DELETE /api/profile?target=browser | DELETE /api/users/me/browser/profile |
| DELETE /api/profile?target=account | DELETE /api/users/me |

Deletion requires same-origin requests through the frontend. Account deletion requires transferring or deleting owned rooms first. It also removes messages through database cascades. Kubernetes completes volume deletion asynchronously.

The deployment scripts create NATS credentials once per cluster. Mount only the nats-client Secret into the backend. The server uses nats-tls and the password from nats-client. The certificate lasts 365 days. Rotate before expiry with a second broker, new service DNS name, matching certificate and new credential pair. Roll the backend to the new endpoint and verify a chat round trip before removing the old broker. Never commit Secret values.

Browser egress depends on an enforcing network plugin. Validate DNS, public HTTPS, LiveKit and isolation from internal services after networking changes. The browser runs as UID 1000 with no Linux capabilities or privilege escalation. Explicit RuntimeDefault seccomp prevented Chromium sandbox startup on the Civo node, so the Pod inherits the node's seccomp setting.

[Enable browser notifications](docs/web-push.md) with the existing Go backend and PostgreSQL.

## License and inspiration

Shiba is free and open source under the [MIT License](LICENSE). Its shared cloud browser was inspired by [Neko](https://github.com/m1k1o/neko).
