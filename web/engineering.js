'use strict';

let labCatalog = [], labLoading = null, labSearch = '', labTier = 'all', labResult = null, labSweep = false;
let detectorCanvas = null;
const tiers = ['','Foundations','Intermediate','Advanced optics','Research optics','Engineering'];

function labState() {
  if (!project.experiments) project.experiments = { id:uiLevel==='easy'?'1-2':'netra', values:{}, noise:0, seed:1 };
  return project.experiments;
}
function labItem() { return labCatalog.find(e=>e.id===labState().id); }
async function loadLabCatalog() {
  if (!labCatalog.length && !labLoading) labLoading = lexpoApi('/api/experiments').then(r=>{if(!r.ok)throw Error('Restart Lexpo to load the experiment engine.');return r.json();}).then(items=>{labCatalog=items;}).finally(()=>{labLoading=null;});
  if(labLoading)await labLoading;
  if (!labItem()) labState().id='netra';
  const current=labItem();
  labState().values={...Object.fromEntries(current.params.map(p=>[p.key,p.default])),...labState().values};
}
function renderLabLibrary() {
  $('presets').parentElement.hidden=true;
  const library=$('library');
  if(!labCatalog.length){library.innerHTML='<p class="empty">Loading experiments…</p>';return;}
  library.innerHTML=`<div class="lab-browser"><input id="lab-search" type="search" placeholder="Find an experiment" value="${escape(labSearch)}" aria-label="Search experiments"><select id="lab-tier" aria-label="Filter experiments"><option value="all">All experiments (${labCatalog.length})</option>${tiers.slice(1).map((name,i)=>`<option value="${i+1}" ${labTier===String(i+1)?'selected':''}>${name}</option>`).join('')}</select><div id="lab-list"></div></div>`;
  $('lab-search').oninput=e=>{labSearch=e.target.value;renderLabList();};$('lab-tier').onchange=e=>{labTier=e.target.value;renderLabList();};renderLabList();
}
function renderLabList(){
  const query=labSearch.trim().toLowerCase(), filtered=labCatalog.filter(e=>(labTier==='all'||String(e.tier)===labTier)&&(!query||`${e.name} ${e.principle} ${e.equipment}`.toLowerCase().includes(query)));
  $('lab-list').innerHTML=tiers.slice(1).map((name,i)=>{const entries=filtered.filter(e=>e.tier===i+1);return entries.length?`<div class="lab-group">${escape(name)}</div>${entries.map(e=>`<button class="lab-item ${labState().id===e.id?'active':''}" data-lab="${e.id}">${escape(e.name)}</button>`).join('')}`:'';}).join('')||'<p class="help-text">No matching experiments.</p>';
  $('lab-list').onclick=e=>{const button=e.target.closest('[data-lab]');if(button)selectLab(button.dataset.lab);};
}
function selectLab(id) {
  const item=labCatalog.find(e=>e.id===id);if(!item)return;
  const state=labState();if(state.id!==id){state.id=id;state.values=Object.fromEntries(item.params.map(p=>[p.key,p.default]));state.sweep=null;}
  labResult=null;labSweep=false;zoom=1;renderLabList();renderLabInspector();renderLabMetrics();setView('2d');schedule();
}
function labParameter(p,state){return field(p.key,p.label,state.values[p.key],{min:p.min,max:p.max,step:p.step,unit:p.unit,wide:false});}
function renderLabInspector(){
  const item=labItem();$('inspector-count').textContent='';$('environment').innerHTML='';if(!item){$('inspector').innerHTML='';return;}
  const state=labState();$('workspace-name').textContent=item.name;
  let content=`<div class="lab-model">${escape(item.model)}</div>${section('Parameters')}${item.params.map(p=>labParameter(p,state)).join('')}`;
  content+=`<details class="lab-detail" open><summary>Instruments</summary><p>${escape(item.equipment||'')}</p>${field('noise','Relative noise',state.noise,{min:0,max:.25,step:.001})}${field('seed','Noise seed',state.seed,{min:1,max:999999,step:1})}</details>`;
  content+=`<details class="lab-detail" ${uiLevel==='easy'?'open':''}><summary>Method and expected behavior</summary><p>${escape(item.description||'')}</p><p>${escape(item.method||item.principle||'')}</p>${item.expected?`<p>${escape(item.expected)}</p>`:''}</details><details class="lab-detail"><summary>Model assumptions</summary><p>${escape(item.note)}</p></details>`;
  const conf=state.sweep||{parameter:item.params[0].key,start:item.params[0].min,end:item.params[0].max,count:21,metric:0};state.sweep=conf;
  content+=`<details class="lab-detail" id="sweep-section"><summary>Parameter sweep</summary><div class="field wide"><label>Vary parameter</label><select id="sweep-param">${item.params.map(p=>`<option value="${p.key}" ${p.key===conf.parameter?'selected':''}>${escape(p.label)}</option>`).join('')}</select></div><div id="sweep-range"></div><div class="field wide"><label>Measure output</label><select id="sweep-metric">${(labResult?.metrics||[{}]).map((m,i)=>`<option value="${i}" ${i===conf.metric?'selected':''}>${escape(m.label||'First output')}</option>`).join('')}</select></div><button class="field-button" id="run-sweep">Run sweep</button></details><button class="field-button" id="export-measurements">Export measurements (CSV)</button><button class="field-button" id="reset-lab-values">Reset parameters</button>`;
  $('inspector').innerHTML=`<div class="inspector-content lab-inspector">${content}</div>`;
  $('inspector').querySelectorAll('[data-field]').forEach(input=>input.oninput=()=>{if(input.value===''||!input.validity.valid)return;const key=input.dataset.field;const value=Number(input.value);if(key==='noise'||key==='seed')state[key]=value;else state.values[key]=value;labSweep=false;schedule();});
  const range=()=>{const p=item.params.find(p=>p.key===conf.parameter)||item.params[0];$('sweep-range').innerHTML=field('start','Start',conf.start,{min:p.min,max:p.max,step:'any'})+field('end','End',conf.end,{min:p.min,max:p.max,step:'any'})+field('count','Samples',conf.count,{min:2,max:100,step:1});$('sweep-range').querySelectorAll('[data-field]').forEach(input=>input.oninput=()=>{if(input.validity.valid&&input.value!=='')conf[input.dataset.field]=Number(input.value);});};range();
  $('sweep-param').onchange=e=>{conf.parameter=e.target.value;const p=item.params.find(p=>p.key===conf.parameter);conf.start=p.min;conf.end=p.max;range();};$('sweep-metric').onchange=e=>conf.metric=Number(e.target.value);$('run-sweep').onclick=runLabSweep;
  enhanceInspector($('inspector'),state.values,true);$('export-measurements').onclick=exportLabCSV;$('reset-lab-values').onclick=()=>{state.values=Object.fromEntries(item.params.map(p=>[p.key,p.default]));state.sweep=null;labSweep=false;renderLabInspector();schedule();};
}
function updateLabViewTabs(){
  const item=labItem(),b=$('view-tabs').querySelector('[data-view="3d"]');$('view-tabs').querySelector('[data-view="2d"]').textContent='Plot';b.textContent=item?.id==='netra'?'Geometry':'Detector';b.hidden=!(labResult?.image||item?.id==='netra');
  for(const name of ['eyebox','observer'])$('view-tabs').querySelector(`[data-view="${name}"]`).hidden=item?.id!=='netra'||labSweep;
  $('view-caption').textContent=view==='2d'?'Measurement plot':view==='eyebox'?'Relative eyebox response':view==='observer'?'Modelled external leakage':item?.id==='netra'?'Waveguide cross section':'Detector image';$('view-hint').textContent='';
}
function updateSweepMetrics(){const control=$('sweep-metric');if(!control||labSweep)return;const old=labState().sweep?.metric||0;control.innerHTML=labResult.metrics.map((m,i)=>`<option value="${i}" ${i===old?'selected':''}>${escape(m.label)}</option>`).join('');}
async function simulateLab(version){
  try{const wasEmpty=!labCatalog.length;await loadLabCatalog();if(requestId!==version||project.mode!=='experiments')return;if(wasEmpty){renderLabLibrary();renderLabInspector();}
    const scene=await resolveScene(version);if(!scene||version!==requestId)return;const state=scene.experiments||labState();const response=await lexpoApi('/api/experiment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(state)});const output=await response.json();if(requestId!==version||project.mode!=='experiments')return;if(!response.ok)throw Error(output.error||'Experiment failed');labResult=output;labSweep=false;detectorCanvas=null;updateSweepMetrics();updateLabViewTabs();$('simulation-state').textContent='';$('status').textContent='';renderLabMetrics();draw();
  }catch(error){if(requestId!==version)return;$('simulation-state').textContent='Check parameters';$('status').textContent=error.message;notify(error.message,true);}
}
async function runLabSweep(){
  if(!labItem())return;const version=++requestId, state=labState();$('simulation-state').textContent='Sweeping…';
  try { const scene=await resolveScene(version);if(!scene||version!==requestId)return; const values=scene.experiments?.values||state.values;const response=await lexpoApi('/api/sweep',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:state.id,values,...state.sweep})});const out=await response.json();if(requestId!==version||project.mode!=='experiments')return;if(!response.ok)throw Error(out.error||'Sweep failed');labSweep=true;labResult=out;setView('2d');renderLabMetrics();draw();$('simulation-state').textContent='Sweep complete'; }catch(error){$('simulation-state').textContent='Check sweep';notify(error.message,true);}
}
function exportLabCSV(){
  if(!labResult?.series?.length)return notify('Run an experiment first.',true);
  const rows=[['Series',labResult.x,labResult.y],...labResult.series.flatMap(s=>s.points.map(p=>[s.name,p[0],p[1]??'']))];const csv=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`lexpo-${labState().id}${labSweep?'-sweep':''}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);notify('Measurements exported.');
}
function renderLabMetrics(){
  $('results').innerHTML=(labResult?.metrics||[]).map(m=>metric(escape(m.label),format(m.value,4),escape(m.unit))).join('');$('play').innerHTML='Run experiment';$('play-data').textContent=labResult?.model||'';
}
function drawDetector(){
  const image=labResult?.image;if(!image)return;
  if(!detectorCanvas){detectorCanvas=document.createElement('canvas');detectorCanvas.width=image.width;detectorCanvas.height=image.height;const c=detectorCanvas.getContext('2d');const data=c.createImageData(image.width,image.height);for(let i=0;i<image.width*image.height;i++){data.data[i*4]=image.pixels[i*3];data.data[i*4+1]=image.pixels[i*3+1];data.data[i*4+2]=image.pixels[i*3+2];data.data[i*4+3]=255;}c.putImageData(data,0,0);}
  const scale=Math.min((width-80)/image.width,(height-115)/image.height)*zoom,w=image.width*scale,h=image.height*scale;ctx.imageSmoothingEnabled=true;ctx.drawImage(detectorCanvas,(width-w)/2,(height-h)/2,w,h);label('Calculated detector plane',width/2,height-22,'#8c8c8c',11);if(labResult.details)label(labResult.details,width/2,51,'#b6b6b6',9);
}
function drawPrivateView(){
  const d=labResult?.layout;if(!d)return;const S=Math.min(width/66,height/54)*zoom,origin=[width*.48,height*.45];const p=(z,x)=>[origin[0]+x*S,origin[1]+z*S];const x0=-d.coupler/2,x1=d.coupler/2;
  if(showGrid){for(let i=-30;i<=30;i+=5)line(p(-7,i),p(35,i),'#191919');for(let i=-5;i<=35;i+=5)line(p(i,-30),p(i,30),'#191919');}
  poly([p(-1,x0-5),p(-1,x1+5),p(1,x1+5),p(1,x0-5)],'#66818a','#14262b');poly([p(-.5,x0),p(-.5,x1),p(.5,x1),p(.5,x0)],'#91f3a1','#2e583c');
  for(const [a,b] of d.rays){const A=p(.5,a),B=p(d.relief,b);line(A,B,'#56dc9460',1.4);}
  const left=p(d.relief,-d.eyebox/2),right=p(d.relief,d.eyebox/2);ctx.setLineDash([4,4]);line(left,right,'#a1b1be',1.6);ctx.setLineDash([]);
  const pupilL=p(d.relief,d.alignment-d.pupil/2),pupilR=p(d.relief,d.alignment+d.pupil/2);line(pupilL,pupilR,'#f0d88a',5);const center=p(d.relief,d.alignment);circle(...center,5,'#f0d88a');
  label('Reflective output coupler',origin[0],p(-2,0)[1]-7,'#d7e7dd',11);label('Eye pupil',center[0],center[1]+20,'#f0d88a',11);label(`${d.relief} mm eye relief`,p(d.relief/2,x1+7)[0],p(d.relief/2,x1+7)[1],'#a3a3a3',11,'left');label('Eye side',width-42,height-27,'#bfbfbf',11,'right');label('World side',width-42,52,'#bfbfbf',11,'right');
  const escaped=Math.max(.1,d.external*10);for(let i=-2;i<=2;i++)line(p(-1,i*3),p(-8,i*6),`rgba(90,230,140,${Math.min(.8,escaped)})`,1);
  label(`Input leakage budget: ${format(d.external*100,4)}%`,20,height-27,'#999',10,'left');
}
function drawLab(){
  if(!labResult)return;const item=labItem();if(view==='eyebox'&&!labSweep){drawDetector();return;}
  if(view==='observer'&&labResult.layout&&!labSweep){const d=labResult.layout,old=view;view='2d';chartPlot([{name:'External leakage',color:'#a0e7ba',points:d.angles.map((a,i)=>[a,d.leak[i]])},{name:'Budget target',color:'#e4ad79',points:d.angles.map(a=>[a,d.limit])}],'Observation angle (°)','Relative emitted power (%)',[d.observer,d.observer_signal]);view=old;label(`At ${format(d.observer)}°: ${format(d.observer_signal,5)}% of input`,25,height-15,'#bbb',10,'left');return;}
  if(view==='3d'&&!labSweep){if(item?.id==='netra'){drawPrivateView();return;}if(labResult.image){drawDetector();return;}}
  const palette=['#78d6ad','#efb86f','#76a9ec','#d994cb','#ddd'];const series=labResult.series.map((s,i)=>({...s,color:s.color||palette[i%palette.length]}));const old=view;view='2d';chartPlot(series,labResult.x,labResult.y);view=old;
}
