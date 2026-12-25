const variants=[sleeve,directory,dial]
const stations=[
  ['Pacific Leisure','Japanese favorites','✳'],
  ['Continental','Hip-hop & R&B','≋'],
  ['Desert Service','Indian psychedelia','◇'],
  ['Velvet','1930s–50s oldies','◒']
]
let index=0, tuned=0, playing=true, browsing=false
const number=i=>'0'+(i+1)
const art=i=>'--pos:'+ (i%2*100)+'% '+(i>1?100:0)+'%'
const caption=()=>`<strong>${stations[index][0]}</strong><em>${stations[index][1]}</em>`
const bar=()=>`<div class="bar"><b>${index!==tuned?'TUNE':playing?'● ON AIR':'Ⅱ PAUSED'}</b> STATION ${number(index)} / 04</div>`
let detail=false
function draw(){stage.innerHTML=browsing?directory():detail?sleeve():variants[current]()}
function turn(step){detail=false;index=(index+step+4)%4;draw()}
function select(){playing=true;tuned=index;browsing=false;detail=current===1;draw()}
const wheel=document.querySelector('#wheel'), cursor=document.querySelector('#cursor')
const actions={
  menu(){browsing=!browsing;index=tuned;if(current===1){detail=false;browsing=false}draw()},
  prev(){turn(-1)}, next(){turn(1)}, center:select,
  play(){if(index!==tuned)return select();playing=!playing;draw()}
}
document.querySelector('#stage').onclick=e=>{
  const row=e.target.closest('[data-station]')
  if(row){index=Number(row.dataset.station);select()}
}
let drag
wheel.onpointerdown=e=>{
  if(!e.isPrimary||e.button||e.target.closest('#center'))return
  const box=wheel.getBoundingClientRect()
  const angle=p=>Math.atan2(p.clientY-box.y-box.height/2,p.clientX-box.x-box.width/2)
  drag={id:e.pointerId,angle,last:angle(e),sum:0,moved:false}
  e.target.closest('button, #wheel').setPointerCapture(e.pointerId)
}
wheel.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const a=drag.angle(e),delta=a-drag.last
  drag.last=a
  drag.sum+=Math.atan2(Math.sin(delta),Math.cos(delta))
  if(Math.abs(drag.sum)>.09)drag.moved=true
  cursor.style.opacity=drag.moved?1:0
  cursor.style.transform='rotate('+(a+Math.PI/2)+'rad)'
  const tick=Math.PI/4
  while(Math.abs(drag.sum)>=tick){const dir=Math.sign(drag.sum);turn(dir);drag.sum-=dir*tick}
}
let suppress=false
wheel.onpointerup=wheel.onpointercancel=e=>{
  if(!drag||drag.id!==e.pointerId)return
  suppress=drag.moved
  setTimeout(()=>suppress=false,0)
  drag=null;cursor.style.opacity=0
}
wheel.onclick=e=>{
  const button=e.target.closest('button')
  if(button&&!suppress) actions[button.id]()
}
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return
  const key={ArrowDown:'next',ArrowUp:'prev',Escape:'menu',Enter:'center',' ':'play'}[e.key]
  if(!key||(['Enter',' '].includes(e.key)&&e.target.matches('button')))return
  e.preventDefault();actions[key]()
})
const stage = document.getElementById('stage');
const picker = document.querySelector('.proto-picker');
const highlight = picker.querySelector('.proto-picker-highlight');
const items = [...picker.querySelectorAll('.proto-picker-item:not(.proto-picker-replay)')];
const replay = picker.querySelector('.proto-picker-replay');
let current = 0;

function moveHighlight() {
  const el = items[current];
  highlight.style.width = el.offsetWidth + 'px';
  highlight.style.transform = `translateX(${el.offsetLeft}px)`;
}

function mount(i) { detail=false; browsing=false; draw() }

function setActive(i) {
  if (i < 0 || i >= variants.length) return;
  current = i;
  items.forEach((el, j) => {
    el.toggleAttribute('data-active', j === i);
    if (j === i) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  });
  moveHighlight();
  const url = new URL(location);
  url.searchParams.set('v', i + 1);
  if(location.protocol !== 'file:') history.replaceState(null, '', url);
  mount(i);
}

items.forEach((el, i) => el.addEventListener('click', () => setActive(i)));
if (replay) replay.addEventListener('click', () => mount(current));
window.addEventListener('resize', moveHighlight);

document.addEventListener('keydown', (e) => {
  if (['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName) || e.target.isContentEditable) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const num = parseInt(e.key, 10);
  if (num >= 1 && num <= variants.length) setActive(num - 1);
  else if (e.key === 'ArrowRight') setActive((current + 1) % variants.length);
  else if (e.key === 'ArrowLeft') setActive((current - 1 + variants.length) % variants.length);
  else if (e.key === 'r' || e.key === 'R') mount(current);
});

const requested = parseInt(new URLSearchParams(location.search).get('v'), 10);
setActive(requested >= 1 && requested <= variants.length ? requested - 1 : 0);
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute('data-ready', '')));
