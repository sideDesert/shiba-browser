# Shiba Browser

Shiba gives a group of friends one Chromium browser to use together. The room owner drives, everyone sees the same page and hears its audio, and the group can talk on camera or type in room chat. Open a movie, pause it, or follow a link and everyone stays in the same place.

[Try the interface](#try-the-interface-locally) · [Run a real screening](#run-a-real-screening-locally) · [How it works](#how-a-screening-works)

![Shiba desktop with the Rooms window open over an illustrated hillside. Friday Film Club, Sunday Matinee, The Reading Room and Late Night Arcade are visible.](docs/screenshots/desktop.webp)

*The Rooms desktop, shown with sample rooms. Create a room here or join a friend’s with an invite code.*

## Inside a room

Open **Cinema** to see who’s watching and join a screening. Room owners and admins can start calls. The owner can launch and control the shared browser. Members can join the call, use their own microphone and camera, and chat while the screening runs.

![The Cinema window shows a screening in progress and rooms available for a new screening.](docs/screenshots/cinema.webp)

*Cinema with sample room activity.*

![Screening-room preview with an illustrated hillside in the shared browser and the group’s conversation open on the right.](docs/screenshots/screening-preview.webp)

*The interactive screening-room preview in the development playground uses a sample page and conversation.*

## Try the interface locally

With Node.js 22.12+ and npm installed, run these commands from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open [the desktop playground](http://localhost:5173/playground?component=desktop) to try the windows, or [the browser-room playground](http://localhost:5173/playground?component=browser-room) to flip through a sample page and open chat. Both previews run locally without an account. For a real browser shared between two people, start the full stack below.

## How a screening works

1. **Join the call.** The Go API checks room membership and issues a LiveKit token scoped to the call. Each participant connects directly to LiveKit for audio and video.
2. **Start the browser.** When the room owner launches Chromium, the API asks Kubernetes to create a browser pod with the owner's persistent profile. Only one screening can use that profile at a time. Inside the pod, GStreamer captures Chromium’s virtual display and audio.
3. **Watch and interact.** LiveKit forwards the pod’s stream to each viewer. The owner’s pointer and keyboard events travel back over a LiveKit data channel to an input handler in the pod. Clicking a link navigates the same Chromium instance everyone is watching.

PostgreSQL stores users, room membership and message history. NATS carries events between backend components. The frontend and Go API handle room operations separately from the media stream. [Browser pod creation](internal/service/container_service.go) · [Capture pipeline](etc/browser-container/entrypoint.sh) · [Frontend media client](frontend/src/features/rooms/media/browser-call.ts)

## Run a real screening locally

You’ll need OpenSSL, Docker running, `kind`, `kubectl`, [Task](https://taskfile.dev/) v3, and the frontend dependencies installed above. Run the `task` commands from the repository root. The local stack includes its own LiveKit server.

### 1. Set up credentials

Create a Google OAuth **Web application** client. Register this exact redirect URI, including the port.

```text
http://localhost:5173/auth/google/callback
```

Copy `.env.secrets.example` to `.env.secrets`. Fill in the values below, adding `POSTGRES_PASSWORD` and `GOOGLE_CLIENT_ID` to the file. Kubernetes loads this Secret after the ConfigMap, so your client ID takes precedence. The secrets file is gitignored.

| Variable | Local value |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The ID and secret from the same Google OAuth client. |
| `POSTGRES_PASSWORD` | A local database password. A hex string is easy to use in the connection URL. |
| `DATABASE_URL` | `postgres://postgres:<password>@database:5432/shiba?sslmode=disable`, replacing `<password>` with the value above. |
| `JWT_SECRET` | A random signing secret. Generate one with `openssl rand -hex 32`. |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Choose a local key such as `shiba-local` and generate a separate secret with `openssl rand -hex 32`. Shiba and the local LiveKit server read the same pair. |

The [local ConfigMap](k8s/configmap.yml) points the backend at `ws://livekit.shiba-backend:7880`. If you set `LIVEKIT_URL` in the secrets file, use that address for this setup.

### 2. Start the cluster

```sh
task up              # Create the local kind cluster
task deploy          # Build the API, deploy services and run database migrations
task deploy-browser  # Build Chromium's image and load it into the cluster
task status          # Inspect the nodes and pods
```

The browser image is available now. Its pod starts on demand when the owner launches a browser in a call.

### 3. Connect two people

Run each command in a separate terminal and leave it running. If you started the playground earlier, stop that dev server first so port 5173 is available.

| Command | What it connects |
| --- | --- |
| `task port-forward` | Makes the Go API reachable on localhost port 8080. |
| `task livekit-forward` | Forwards LiveKit signaling and media on ports 7880 and 7881. |
| `task frontend` | Starts the web app with the local LiveKit address. |

Open [Shiba on localhost](http://localhost:5173) in two browser profiles and sign in with two different accounts. Create a room in one profile and join with its invite code in the other. Start the screening as the owner, then join as the second member. Once the shared browser appears, navigate to another page and watch it change in both profiles.

To see the browser pod appear as you launch it, run `kubectl --context kind-shiba -n shiba-browser get pods -w`. When finished, `task down` deletes the local cluster and its stored room data.

## Browser and messaging operations

Each owner gets a 1 GiB claim on first use. Civo uses ReadWriteOncePod. Local KIND uses ReadWriteOnce and enforces one Pod per user by name. Closing the browser retains site data. The browser streams its whole display, including sign-in prompts, to the screening. Transfer stops the old browser before the new owner can launch theirs.

| Signed-in frontend request | Backend request |
| --- | --- |
| GET /api/profile?target=browser | GET /api/users/me/browser/status |
| DELETE /api/profile?target=browser | DELETE /api/users/me/browser/profile |
| DELETE /api/profile?target=account | DELETE /api/users/me |

Deletion requires same-origin requests through the frontend. Account deletion requires transferring or deleting owned rooms first. It also removes messages through database cascades. Kubernetes completes volume deletion asynchronously.

The deployment scripts create NATS credentials once per cluster. Mount only the nats-client Secret into the backend. The server uses nats-tls and the password from nats-client. The certificate lasts 365 days. Rotate before expiry with a second broker, new service DNS name, matching certificate and new credential pair. Roll the backend to the new endpoint and verify a chat round trip before removing the old broker. Never commit Secret values.

Browser egress depends on an enforcing network plugin. Validate DNS, public HTTPS, LiveKit and isolation from internal services after networking changes. The browser runs as UID 1000 with no Linux capabilities or privilege escalation. Explicit RuntimeDefault seccomp prevented Chromium sandbox startup on the Civo node, so the Pod inherits the node's seccomp setting.
