import { Button } from '../../src/components/ui/button'
import { Settings } from './Settings'
import { useLayoutEffect,useEffect,useRef,useState,type ComponentProps } from 'react'
import {createRoot} from 'react-dom/client'
import {renderToStaticMarkup} from 'react-dom/server'
import {Avatar} from '../../src/components/ui/avatar'
import {ChatMessage} from '../../src/components/ui/chat-message'
import {ConversationFilters, type ConversationRow} from '../../src/features/rooms/chat/conversation-controls'
import {AltArrowLeftIcon,SettingsIcon,PlaneIcon,ReplyIcon,CopyIcon,CloseIcon} from '@solar-icons/react/linear'
import {Members} from './Members'
import {Preview} from './Preview'
import {Compact} from './Compact'
import '../../src/styles.css'
import '../group-settings/picker.css'
export type RowProps=ComponentProps<typeof ConversationRow>&{group:boolean,last:string}
const variants=[{name:'Members',Row:Members},{name:'Preview',Row:Preview},{name:'Compact',Row:Compact}]
const icons=Object.fromEntries(Object.entries({Settings:SettingsIcon,Plane:PlaneIcon,Reply:ReplyIcon,Close:CloseIcon}).map(([k,I])=>[k,renderToStaticMarkup(<I size={19}/>)]))
const controls=createRoot(document.querySelector('#controls')!),people=createRoot(document.querySelector('#people')!)
let query='',variant=0
function personAvatar(name:string){
 return <Avatar name={name} variant="message" colorKey={name}/>
}
function renderSidebar(){
 const {Row}=variants[variant]
 controls.render(<ConversationFilters query={query} filter={filter} onSearch={v=>{query=v;list()}} onFilter={v=>{filter=v;list()}}/>)
 const rows=['Film club','Aya','Mika','Ren'].map((name,i)=>{
 if((filter==='group'&&i)||(filter==='direct'&&!i)||!name.toLowerCase().includes(query.toLowerCase().trim()))return null
 return <Row key={name} name={name} group={!i} last={threads[i].at(-1)[1]} selected={!inbox&&peer===i}
 avatar={i?personAvatar(name):<Avatar name={name} group src="/assets/brand/shiba-mark.webp"/>}
 metadata={drafts[i]&&(inbox||peer!==i)?<small>Draft</small>:undefined} onSelect={()=>openConversation(i)}/>
 }).filter(Boolean)
 people.render(<div className={variant===2?'compact':''}>{rows.length?rows:'No matching conversations.'}</div>)
}
function Picker() {
  const requested = Number.parseInt(new URLSearchParams(location.search).get('v') ?? '', 10)
  const [current, setCurrent] = useState(requested >= 1 && requested <= variants.length ? requested - 1 : 0)
  const picker = useRef<HTMLElement>(null)
  const highlight = useRef<HTMLSpanElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  useLayoutEffect(() => {
    variant=current; renderSidebar()
    function moveHighlight() {
      const button = items.current[current]!
      highlight.current!.style.width = button.offsetWidth + 'px'
      highlight.current!.style.transform = `translateX(${button.offsetLeft}px)`
    }
    moveHighlight()
    const url = new URL(location.href)
    url.searchParams.set('v', String(current + 1))
    history.replaceState(null, '', url)
    window.addEventListener('resize', moveHighlight)
    return () => window.removeEventListener('resize', moveHighlight)
  }, [current])

  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => { if (picker.current) picker.current.setAttribute('data-ready', '') }))
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const number = Number.parseInt(event.key, 10)
      if (number >= 1 && number <= variants.length) setCurrent(number - 1)
      else if (event.key === 'ArrowRight') setCurrent(index => (index + 1) % variants.length)
      else if (event.key === 'ArrowLeft') setCurrent(index => (index - 1 + variants.length) % variants.length)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return <>

    <nav ref={picker} className="proto-picker" aria-label="Prototype variants">
      <span ref={highlight} className="proto-picker-highlight" aria-hidden="true"></span>
      {variants.map(({ name }, index) => <Button variant="unstyled" key={name} ref={button => { items.current[index] = button }}
        className="proto-picker-item" data-active={current === index ? '' : undefined}
        aria-current={current === index ? 'true' : undefined} onClick={() => setCurrent(index)}>{name}</Button>)}
    </nav>
  </>
}


const $=s=>document.querySelector(s),el=(tag,c,t)=>{let n=document.createElement(tag);n.className=c;n.textContent=t||'';return n},btn=(p,t,f,i)=>{let n=el('button','',i?'':t);if(i){n.innerHTML=icons[i];n.setAttribute('aria-label',t);n.title=t}n.onclick=f;p.append(n);return n}
const titles=['Replies','Group mentions','Conversation drafts','Long press','Touch targets','Keyboard & scrolling'],tips=['Choose a reply arrow, write a response and send. Tap the quote to find the original.','Type @ to find a member. Use ↑ ↓ and Enter, or tap a name.','Leave a message unfinished. Switch between Film club and Aya, then come back.','Hold a bubble for 450 ms, right-click it or focus it and press Enter. Dragging cancels the hold.','Tap just outside an icon. Compare the two hit areas with the guides on.','Toggle the simulated keyboard. Scroll up and add a message to test your reading position.']
const box=$('textarea'),feed=$('#log'),menu=$('#menu'),popup=$('#popup'),send=$('#send'),tools=$('#tools'),keys=$('#keys'),latest=$('#latest'),preview=$('#preview')
let mode,peer,threads,drafts,reply,idx,choices=[],timer,large,show
window.onpointerdown=e=>{document.body.className="pointer";if(!menu.contains(e.target))menu.hidePopover()};window.onkeydown=e=>{document.body.className='';if(e.key==='Escape'&&!$('#dialogs [role=dialog]')){popup.replaceChildren();choices=[];if(menu.matches(":popover-open"))menu.hidePopover();else quote(null)}}
titles.forEach((t,i)=>{btn($('nav'),t,()=>init(i)).prepend(el('small','','0'+(i+1)));$('select').add(new Option('0'+(i+1)+'   '+t,i))})
$('select').onchange=e=>init(+e.target.value)
const dialogs=createRoot($('#dialogs'))
$('#settings').innerHTML=icons.Settings
send.innerHTML=icons.Plane
function init(i){
 mode=i;peer=0;large=show=true;filter='all';query='';drafts=['','','',''];threads=[[['Aya','Friday movie night?'],['Mika','I found a copy of Perfect Days.'],['You','Count me in. What time?'],['Ren','I can make it after dinner.'],['Aya','How about 8:30?'],['You','Works for me!',0,4],['Mika','Who’s starting the room?']], [['Aya','Are you coming over on Friday?'],['You','Yep!'],['Aya','Can you bring popcorn?']]]
 threads.push([['Mika','I found the film!'],['You','Great, see you tonight.']],[['Ren','Do you have the room link?']])
 if(i!==0)threads[0][5].length=2
 if(i===5)threads[0].unshift(...Array.from({length:20},(_,j)=>['Ren','Film pick '+(j+1)+' · '+['Aftersun','Past Lives','The Farewell','Minari','Shoplifters'][j%5]]))
 $('select').value=i;document.querySelectorAll('nav button').forEach((b,j)=>b.setAttribute('aria-current',j===i));$('p').textContent=tips[i];tools.replaceChildren();keys.replaceChildren();menu.hidePopover();clearTimeout(timer)
 if(i===4){btn(tools,'44 px',e=>{large=!large;e.currentTarget.textContent=large?'44 px':'36 px';draw()});btn(tools,'Hide guides',e=>{show=!show;e.currentTarget.textContent=show?'Hide guides':'Show guides';draw()});drafts[0]='I can host!'}
 if(i===5){btn(tools,'Keyboard',keyboard);btn(tools,'Incoming message',()=>{let stick=near();threads[peer].push([['Aya','Aya','Mika','Ren'][peer],'Ready when you are!']);draw(stick)})}
 draw()
}
function near(){return feed.scrollHeight-feed.scrollTop-feed.clientHeight<24}
feed.onscroll=()=>latest.hidden=near();function bottom(){feed.scrollTop=feed.scrollHeight;latest.hidden=true}latest.onclick=bottom
function wordChar(char: string) {
  return char === '_' || (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || (char >= '0' && char <= '9')
}
function draw(stick=true){
 dialogs.render(<Settings key={peer} conversation={peer} trigger={$('#settings')} log={feed}/>)
 let y=feed.scrollTop;list();$('#thread > header strong').textContent=['Film club','Aya','Mika','Ren'][peer];$('#thread > header img').hidden=!!peer;const oldAvatar=$('#thread > header .shiba-avatar');if(oldAvatar)oldAvatar.remove()
 if(peer)$('#back').insertAdjacentHTML('afterend',renderToStaticMarkup(personAvatar($('#thread > header strong').textContent)))
 $('#thread > header small').textContent=peer?'Direct message':'4 members';feed.replaceChildren();quote(null);box.value=drafts[peer];input();$('article').className=mode===4&&show?'show':''
 threads[peer].forEach((m,j)=>{
 let [a,t,flag,q]=m,r=el('div','row'+(a==='You'?' own':'')),b=el('div','bubble');r.append(b);feed.append(r)
 b.innerHTML=renderToStaticMarkup(<ChatMessage author={a} own={a==='You'} time={m.time||'8:'+String(10+j).padStart(2,'0')+' pm'} avatar={a==='You'?undefined:personAvatar(a)}>{null}</ChatMessage>)
 let content=b.querySelector('p')
 if(q!=null){let original=threads[peer][q],link=el('span','quote',original[0]+' · '+original[1]);link.tabIndex=0;link.role='button';link.onclick=()=>{let n=feed.children[q].querySelector('.bubble');n.scrollIntoView({block:'center'});n.style.outline='2px solid #43805a';setTimeout(()=>n.style.outline='',1000)};link.onkeydown=e=>{if(e.key==='Enter')link.click()};content.append(link)}
 const [first,...parts]=t.split('@')
 content.append(first)
 for(const part of parts){
   const name=['Aya','Mika','Ren'].find(n=>part.startsWith(n)&&!wordChar(part[n.length]))
   if(mode===1&&!peer&&name)content.append(el('mark','','@'+name),part.slice(name.length))
   else content.append('@'+part)
 }
 if(mode===0||mode===4)btn(r,'Reply to '+a,()=>quote(j),'Reply').className='target'
 if(mode===3){b.tabIndex=0;b.setAttribute('aria-haspopup','dialog');b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();actions(b,j);menu.firstChild.focus()}};b.classList.add('hold');b.oncontextmenu=e=>{e.preventDefault();clearTimeout(timer);if(!menu.matches(":popover-open"))actions(b,j)};b.onpointerdown=e=>{if(!e.isPrimary||e.button!==0)return;b.setPointerCapture(e.pointerId);clearTimeout(timer);timer=setTimeout(()=>actions(b,j),450);b.onpointermove=f=>{if(Math.hypot(e.clientX-f.clientX,e.clientY-f.clientY)>9)clearTimeout(timer)}};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>clearTimeout(timer)}
 })
 send.className='target';document.querySelectorAll('.target').forEach(n=>{let s=mode===4&&!large?36:44;n.style.cssText='min-width:'+s+'px;min-height:'+s+'px;padding:0'})
 if(stick)bottom();else{feed.scrollTop=y;feed.onscroll()}
}
function actions(b,j){
 menu.replaceChildren()
 const replyAction=btn(menu,'Reply',()=>{menu.hidePopover();quote(j)})
 replyAction.insertAdjacentHTML('afterbegin',renderToStaticMarkup(<ReplyIcon size={17} aria-hidden="true"/>))
 const copyAction=btn(menu,'Copy text',async e=>{
   const label=e.currentTarget.lastChild
   try{
     await navigator.clipboard.writeText(threads[peer][j][1])
     label.textContent='Copied'
     setTimeout(()=>{if(copyAction.isConnected)menu.hidePopover()},650)
   }catch{label.textContent='Clipboard unavailable'}
 })
 copyAction.insertAdjacentHTML('afterbegin',renderToStaticMarkup(<CopyIcon size={17} aria-hidden="true"/>))
 const bubble=b.querySelector('.shiba-message-body').getBoundingClientRect()
 const bounds=feed.getBoundingClientRect()
 const own=b.closest('.own')!==null
 menu.showPopover()
 const gap=6, width=menu.offsetWidth, height=menu.offsetHeight
 const below=bounds.bottom-bubble.bottom
 const above=bubble.top-bounds.top
 const flip=below<height+gap && above>below
 const left=own?bubble.right-width:bubble.left
 menu.style.left=Math.max(bounds.left+gap,Math.min(left,bounds.right-width-gap))+'px'
 menu.style.top=Math.max(4,Math.min(innerHeight-height-4,flip?bubble.top-height-gap:bubble.bottom+gap))+'px'
 menu.style.setProperty('--origin',(own?'right':'left')+(flip?' bottom':' top'))
}
feed.addEventListener('scroll',()=>menu.hidePopover())
window.addEventListener('resize',()=>menu.hidePopover())
function quote(j){
 const stick=near()
 reply=j
 preview.replaceChildren()
 if(j!=null){
   const [author,text]=threads[peer][j]
   const line=el('div','quote')
   line.insertAdjacentHTML('afterbegin',renderToStaticMarkup(<ReplyIcon size={20} aria-hidden="true"/>))
   line.append(el('strong','',author==='You'?'Replying to yourself':'Replying to '+author),el('span','','· '+text))
   preview.append(line)
   btn(preview,'Cancel reply',()=>quote(null),'Close')
   box.focus({preventScroll:true})
 }
 if(stick)bottom()
}
function input(){let stick=near();drafts[peer]=box.value;send.disabled=!box.value.trim();box.style.height='auto';box.style.height=box.scrollHeight+2+'px';if(stick)bottom();idx=0;mentions()}
function mentions(){popup.replaceChildren();choices=[];if(mode!==1||peer)return;const end=box.selectionStart, prefix=box.value.slice(0,end), at=prefix.lastIndexOf('@')
 if(at<0 || (at>0 && prefix[at-1].trim())) return
 const term=prefix.slice(at+1)
 if(!Array.from(term).every(wordChar))return
 choices=['Aya','Mika','Ren'].filter(a=>a.toLowerCase().startsWith(term.toLowerCase()));choices.forEach((a,j)=>{let n=btn(popup,a,()=>{box.setRangeText('@'+a+' ',at,end,'end');box.focus();input()});n.insertAdjacentHTML('afterbegin',renderToStaticMarkup(personAvatar(a)));n.className=idx===j?'picked':''})}
box.oninput=input;box.onclick=input;box.onkeydown=e=>{if(e.isComposing)return;if(choices.length&&['ArrowUp','ArrowDown','Enter'].includes(e.key)){e.preventDefault();if(e.key==='Enter')popup.children[idx].click();else{idx=(idx+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;mentions()}return}if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send.click()}}
send.onclick=()=>{let m=['You',box.value.trim(),0,reply];m.time='now';threads[peer].push(m);drafts[peer]='';draw();box.focus({preventScroll:true})}
function keyboard(){let stick=near();if(keys.childElementCount)keys.replaceChildren();else for(let letters of ['qwertyuiop','asdfghjkl','zxcvbnm',['space','⌫','Done']]){let line=el('div','line');keys.append(line);for(let k of letters)btn(line,k,()=>{if(k==='Done')return keyboard();box.value=k==='⌫'?box.value.slice(0,-1):box.value+(k==='space'?' ':k);input()})}if(stick)bottom();else feed.onscroll()}
let desktop=true,filter="all",inbox=false
const back=$('#back')
back.innerHTML=renderToStaticMarkup(<AltArrowLeftIcon size={21} aria-hidden="true"/>)
function showInbox(value){
 inbox=value
 document.documentElement.classList.toggle('inbox',value)
 menu.hidePopover()
 keys.replaceChildren()
 list()
}
function openConversation(index){
 if(!inbox && peer===index)return
 peer=index
 showInbox(false)
 draw()
 if(!document.documentElement.classList.contains('wide'))back.focus({preventScroll:true})
}
back.onclick=()=>{
 showInbox(true)
 const selectedRow=$('#people [aria-pressed=true]');if(selectedRow)selectedRow.focus({preventScroll:true})
}
function layout(){
 const wide=desktop&&innerWidth>=600,stick=near()
 const root=document.documentElement
 const changed=root.classList.contains('wide')!==wide
 root.classList.toggle('wide',wide)
 if(changed || firstLayout)showInbox(!wide)
 firstLayout=false
 $('#desk').className=wide?'picked':''
 $('#phone').className=wide?'':'picked'
 if(wide&&changed)input()
 if(stick)bottom()
}
let firstLayout=true
$('#desk').onclick=()=>{desktop=true;layout()}
$('#phone').onclick=()=>{desktop=false;layout()}
window.onresize=layout
function list(){ renderSidebar() }


init(0);layout()
createRoot(document.querySelector('#picker')!).render(<Picker/>)
