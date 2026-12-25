function dial(){
  return bar() + `<div class="tuner">${caption()}<div class="tape">${stations.map((s,i)=>
    `<span class="${i===index?'lit':''}">${s[2]} ${number(i)}</span>`).join('')}</div></div>`
}
