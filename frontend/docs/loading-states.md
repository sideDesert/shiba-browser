# Shiba loading state map

| Flow | Previous pending behavior | Treatment |
| --- | --- | --- |
| Desktop, sign-in and invitation navigation | Session checks run before the route renders. The Google button gave no feedback after submission. | Show a branded status during client navigation and a pending label on sign-in. Initial server renders still wait for the session. |
| Rooms directory | Centered loading text in the card grid. | Show card skeletons under the real toolbar. Keep loaded cards during refreshes. |
| Room details, group settings and invite pickers | Plain text or an unfilled area while member and friend lists load. | Show compact member or person rows and keep known details visible. |
| Chat inbox | Plain text until the first source returned. A partial result could obscure the other pending source. | Show row skeletons for pending sources alongside any available conversations. |
| Group, direct and screening chat history | Plain text where messages appear. A send only disabled its control. | Show message silhouettes and a local sending status. Keep existing messages during sync. |
| Friends, Requests and people search | Plain text during directory fetch and search. Request actions only disabled controls. | Show person rows for initial loads and search results. Show pending copy on the action being taken. |
| Cinema directory, search and people popovers | Plain text in the directory and people popovers. | Use Cinema cards or roster rows for the directory and compact rows for people. |
| Opening a screening | The old directory or screening could remain visible while navigation waited. | Open the window with a screening-stage skeleton during room lookup. |
| Checking, joining, reconnecting and starting the shared browser | LiveKit states had text when the stage was empty. Reconnection could go unnoticed while video remained visible. | Show state-specific status and preserve available video. |
| Settings account and photo upload | Plain profile-loading text. Upload and profile save shared one label. | Show a profile form skeleton and distinct upload and save labels. |
| Room creation, joining, group edits, invites and member removal | Some actions only disabled controls or used a generic label. | Keep the form and use action-specific pending copy. |

Skeletons stay visually hidden for the first 180 ms, animate briefly on longer waits and respect reduced motion. Light mode uses `#E8DFED`. Dark mode uses the selected conversation’s background. Empty states depend on a completed request.
