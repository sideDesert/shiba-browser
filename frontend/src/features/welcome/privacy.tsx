const wrap = 'mx-auto w-full max-w-7xl px-5 sm:px-10 lg:px-14'
const title = 'text-balance text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl'

export function Privacy() {
  return <section id="privacy" className="min-h-svh demo-deck shiba-faceplate text-(--text-on-artwork)">
    <div className={wrap + ' grid gap-8 py-14 md:grid-cols-[.85fr_1.15fr] lg:gap-20 lg:py-20'}>
      <div>
        <h2 className={title}>Before you share the link</h2>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-(--hardware-ivory)">The browser you share runs in the cloud. Your own tabs and notifications stay on your device unless you share your screen.</p>
      </div>
      <dl className="grid gap-6 leading-relaxed">
        <div>
          <dt className="text-xl font-bold">Who can watch?</dt>
          <dd className="mt-1">Anyone with the invite link can join the room. Everyone in the screening sees and hears the whole cloud browser. Stop the screening before entering personal details.</dd>
        </div>
        <div>
          <dt className="text-xl font-bold">What does Shiba save?</dt>
          <dd className="mt-1">Your Google profile and email, room memberships, messages, and shared images. The cloud browser can keep cookies, history, and signed-in accounts between screenings.</dd>
        </div>
        <div>
          <dt className="text-xl font-bold">Can I clear it?</dt>
          <dd className="mt-1">In <strong>Settings → Account → Manage data</strong>, you can reset the cloud browser or delete your account. Resetting the browser keeps your chats.</dd>
        </div>
      </dl>
    </div>
  </section>
}
