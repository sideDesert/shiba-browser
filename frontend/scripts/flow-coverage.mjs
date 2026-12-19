// Triage list only. Different controls may have the same accessible label.
export const gaps = {
  auth: 'Google consent and callback, session expiration, sign-out',
  desktop: 'Window movement, resize, minimize, maximize, taskbar and keyboard shortcuts',
  rooms: 'Create/join submission, invitation links, membership and role changes',
  notifications: 'Populated stacks, clear, undo and live delivery',
  chat: 'File upload, mentions, message failures, native keyboard and real delivery',
  friends: 'Decline, remove, copy ID and persistence',
  settings: 'Profile save, avatar upload, wallpaper persistence and audio playback',
  cinema: 'Live media, remote input, device permissions, reconnection and multi-user calls',
}

export function coverage(results) {
  const profiles = {}
  for (const profile of new Set(results.map((r) => r.profile))) {
    const rows = results.filter((r) => r.profile === profile)
    const observed = new Set(rows.flatMap((r) => r.controls))
    const used = new Set(rows.flatMap((r) => r.actions))
    profiles[profile] = {
      states: [...new Set(rows.filter((r) => r.reached).map((r) => r.path.at(-1)))],
      transitions: rows
        .slice(1)
        .map((r) => ({
          from: r.path.at(-2),
          to: r.path.at(-1),
          reached: r.reached,
          passed: !r.errors.length,
          image: r.image,
        })),
      controlsForReview: [...observed].filter((c) => !used.has(c)).sort(),
    }
  }
  return { profiles, gaps }
}
