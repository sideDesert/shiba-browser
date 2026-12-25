function directory(){
  return bar() + stations.map(([name],i)=>`<div class="row ${i===index?'active':''}" data-station="${i}">
    <div class="art" style="${art(i)}"></div>${name}<small>${number(i)}</small></div>`).join('')
}
