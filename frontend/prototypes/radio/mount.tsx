import { createRoot } from 'react-dom/client'
import { Radio } from '../../src/application/radio/radio'
import '../../src/styles.css'

createRoot(document.getElementById('radio')!).render(
  <main className="grid min-h-svh place-content-center justify-items-center gap-5 py-4 bg-radial from-(--hardware-brass-recess) to-(--screen-bezel)">
    <Radio />
    <footer className="text-center text-[13px] leading-relaxed text-(--hardware-ivory)">
      Turn the wheel to browse · Press center to tune
      <br />
      Hold center and turn for volume
    </footer>
  </main>,
)
