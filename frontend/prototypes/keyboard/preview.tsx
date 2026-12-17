import {createRoot} from 'react-dom/client'
import {useState} from 'react'
import {MobileKeyboard} from '../../src/features/browser/mobile-keyboard'
import {Button} from '../../src/components/ui/button'
import '../../src/styles.css'

function Preview() {
  const [text, setText] = useState('')
  return <main className="h-dvh bg-(--workbench) text-(--text) p-4">
    <strong>Shared browser</strong>
    <div className="my-4 rounded-xl bg-white p-4 text-black">
      <div className="truncate rounded-full bg-gray-100 px-3 py-2">{text || 'Search or enter address'}</div>
      <p className="mt-3 text-sm">Tap the keyboard beside Esc to type.</p>
    </div>
    <div className="flex justify-end items-center gap-2 [&_button]:min-h-11 [&_button]:min-w-11">
      <Button variant="ghost" onClick={()=>setText('')}>Esc</Button>
      <MobileKeyboard send={event=>{
        if(event.type==='clipboard_paste') setText(t=>t+event.data.text)
        if(event.type==='key_press'){
          const {key}=event.data
          setText(t=>key==='Backspace'?[...t].slice(0,-1).join(''):key==='Enter'?'':t+key)
        }
      }}/>
    </div>
  </main>
}
createRoot(document.getElementById('root')!).render(<Preview/>)
