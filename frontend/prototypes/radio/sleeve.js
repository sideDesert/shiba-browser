function sleeve(){
  return bar() + `<div class="hero" style="${art(index).split(' ')[0] + (index>1?' 84%':' 16%')}">${caption()}</div>`
}
