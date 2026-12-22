'use strict';

let uiLevel = 'easy';
try { uiLevel=localStorage.getItem('lexpo-ui-level') === 'advanced' ? 'advanced' : 'easy'; } catch {}
let showMoreControls = false;
let effectiveScene = null;
let equationValues = {};
let equationTab = 'bindings';
let equationAnimation = false;
let equationRequestInProgress = false;
let equationLastFrame = 0;
let equationStatus = '';
let fieldImage = null;
let fieldImageSource = null;

const starterObjects = new Set(['source','convex','concave','prism','slab','mirror','screen','aperture']);
const starterPresets = new Set(['focus','spectrum','divergence','reflection','netra','empty']);
const simpleFields = new Set(['name','x','y','angle','spectrum','wavelength','rays','height','width','spread','intensity','leftSag','rightSag','index','gap','coupling','deflection','leakage','acceptance','focal','cone','transmission','speed','mass','gravity','density','reaction','a','b','c','rate','temperature','duration','expression','variables','at','start','end','variable']);
const fieldDefaults = {enabled:false,expression:'1.42 - 0.14*v^2',width:1000,height:600,x:0,y:0,taper:40,step:5,grid:65};

function initWorkbench(){
  document.body.dataset.level=uiLevel;
  document.querySelectorAll('[data-level]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.level===uiLevel)));
  $('difficulty').onclick=e=>{const button=e.target.closest('[data-level]');if(button)setDifficulty(button.dataset.level);};
  $('open-equations').onclick=()=>openEquationDialog();
  $('equation-dialog').addEventListener('close',()=>updateEquationStrip());
  $('equation-play').onclick=toggleEquationAnimation;
  $('equation-time').oninput=e=>setEquationTime(Number(e.target.value));
  $('equation-clock').oninput=e=>{if(e.target.value!==''&&e.target.validity.valid)setEquationTime(Number(e.target.value));};
  $('equation-reset').onclick=()=>{equationAnimation=false;setEquationTime(0);};
  updateEquationStrip();
}

function setDifficulty(level){
  if(!['easy','advanced'].includes(level))return;
  uiLevel=level;showMoreControls=false;document.body.dataset.level=level;
  document.querySelectorAll('[data-level]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.level===uiLevel)));
  try{localStorage.setItem('lexpo-ui-level',level);}catch{}
  if(level==='easy'&&project.mode==='experiments'&&labTier==='all')labTier='1';
  if(level==='advanced'&&project.mode==='experiments'&&labTier==='1')labTier='all';
  renderLibrary();renderInspector();updateEquationStrip();draw();
}

function starterGuide(){
  if(uiLevel!=='easy')return '';
  const info={optics:['Explore light','Choose a setup, move an object, and change the lens or source to see how the rays respond.'],mechanics:['Explore motion','Change the launch angle or speed. Run the simulation to observe the trajectory.'],chemistry:['Explore reactions','Change the concentration or temperature. Run the reaction and compare the graph.'],math:['Explore a formula','Change the formula or variables. The graph recalculates automatically.']}[project.mode];
  return info?`<div class="student-guide"><strong>${info[0]}</strong><p>${info[1]}</p></div>`:'';
}

function equationSettings(){
  if(!project.equations)project.equations={variables:'',time:0,duration:10,bindings:[]};
  return project.equations;
}
function indexField(){if(!project.optics.field)project.optics.field={...fieldDefaults};return project.optics.field;}
function motionLaws(){if(!project.mechanics.laws)project.mechanics.laws={ax:'',ay:''};return project.mechanics.laws;}
function hasEquations(){return (project.equations?.bindings||[]).some(b=>b.enabled!==false)||project.objects.some(o=>o.shape?.enabled)||Boolean(project.optics.field?.enabled);}
function effectiveProject(){return effectiveScene||project;}
function resetDerived(){effectiveScene=null;equationValues={};equationStatus='';}
function setEquationTime(t){const settings=equationSettings();settings.time=Math.min(Math.max(0,Number(t)||0),settings.duration);updateEquationStrip();schedule();}
function toggleEquationAnimation(){equationAnimation=!equationAnimation;equationLastFrame=0;updateEquationStrip();}
function updateEquationStrip(){
  const strip=$('equation-strip');if(!strip)return;
  const s=project.equations;
  strip.hidden=!(hasEquations()&&!['phet','wetlab'].includes(project.mode)&&uiLevel==='advanced');
  if(!s)return;
  $('equation-time').max=s.duration;$('equation-time').value=s.time;$('equation-clock').max=s.duration;if(document.activeElement!==$('equation-clock'))$('equation-clock').value=Number(s.time.toFixed(2));
  $('equation-play').textContent=equationAnimation?'Pause':'Animate';
  $('equation-play').setAttribute('aria-pressed',String(equationAnimation));
  $('equation-count').textContent=`${s.bindings.filter(b=>b.enabled!==false).length} linked ${s.bindings.filter(b=>b.enabled!==false).length===1?'equation':'equations'}`;
}

function tickEquations(stamp){
  if(!equationAnimation||!hasEquations()||['phet','wetlab'].includes(project.mode)){equationLastFrame=0;return;}
  if(!equationLastFrame){equationLastFrame=stamp;return;}
  if(stamp-equationLastFrame<130 || equationRequestInProgress || simulationRequests>0)return;
  const s=equationSettings(),dt=Math.min(.25,(stamp-equationLastFrame)/1000);equationLastFrame=stamp;
  s.time=(s.time+dt)%Math.max(.1,s.duration);updateEquationStrip();schedule();
}

async function resolveScene(version){
  if(!hasEquations()){resetDerived();return project;}
  equationRequestInProgress=true;
  try{
    const response=await lexpoApi('/api/equations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project})});
    const result=await response.json();if(!response.ok)throw Error(result.error||'Equation evaluation failed');
    if(version!==requestId)return null;
    effectiveScene=result.project;equationValues=result.values;equationStatus='';
    updateEquationIndicators();updateEquationStrip();return effectiveScene;
  }catch(error){equationStatus=error.message;const status=$('equation-dialog-status');if(status)status.textContent=equationStatus;throw error;}
  finally{equationRequestInProgress=false;}
}

function numericTargets(){
  const groups=[...project.objects.map(o=>({id:`object.${o.id}`,label:o.name,obj:o})),{id:'optics',label:'Optical environment',obj:project.optics},{id:'mechanics',label:'Mechanics',obj:project.mechanics},{id:'chemistry',label:'Chemistry',obj:project.chemistry},{id:'math',label:'Mathematics',obj:project.math}];
  if(project.experiments?.values)groups.push({id:'experiment',label:'Selected experiment',obj:project.experiments.values});
  return groups.flatMap(g=>Object.entries(g.obj).filter(([key,v])=>key!=='id'&&typeof v==='number'&&Number.isFinite(v)).map(([key,v])=>({path:`${g.id}.${key}`,label:`${g.label} · ${key}`,value:v,alias:`${g.id.replaceAll('.','_')}_${key}`})));
}

function targetGroup(target){
  if(!target)return null;
  if(project.objects.includes(target))return `object.${target.id}`;
  for(const key of ['optics','mechanics','chemistry','math'])if(project[key]===target)return key;
  if(project.experiments?.values===target)return 'experiment';
  return null;
}

function enhanceInspector(container,target,lab=false){
  if(!container)return;
  const group=targetGroup(target);
  let count=0;
  container.querySelectorAll('.field input[type=number]').forEach(input=>{
    const row=input.closest('.field'),key=input.dataset.field;if(!key||row.dataset.enhanced)return;
    row.dataset.enhanced='1';
    const primary=lab?count++<4:simpleFields.has(key);
    if(!primary)row.classList.add('secondary-control');
    if(group&&typeof target[key]==='number'){
      const path=`${group}.${key}`,button=document.createElement('button');button.type='button';button.className='fx-button advanced-only';button.textContent='ƒx';button.title=`Link equation to ${key}`;button.setAttribute('aria-label',button.title);button.dataset.equationTarget=path;
      button.onclick=()=>openEquationDialog('bindings',path);row.appendChild(button);
    }
    const min=Number(input.min),max=Number(input.max),value=Number(input.value);
    if(primary&&input.min!==''&&input.max!==''&&max>min&&max-min<=10000&&max-min>=.02){
      const slider=document.createElement('input');slider.type='range';slider.className='student-range';slider.min=input.min;slider.max=input.max;slider.step=input.step==='any'?String((max-min)/200):input.step;slider.value=String(value);slider.setAttribute('aria-label',row.querySelector('label')?.textContent||key);
      slider.oninput=()=>{input.value=slider.value;input.dispatchEvent(new Event('input',{bubbles:true}));};input.addEventListener('input',()=>{if(input.value!=='')slider.value=input.value;});row.appendChild(slider);
    }
  });
  if(uiLevel==='easy'&&container.querySelector('.secondary-control')){
    const button=document.createElement('button');button.type='button';button.className='field-button student-more';button.textContent=showMoreControls?'Hide additional controls':'More controls';button.onclick=()=>{showMoreControls=!showMoreControls;document.body.classList.toggle('show-more-controls',showMoreControls);button.textContent=showMoreControls?'Hide additional controls':'More controls';};container.appendChild(button);
  }
  document.body.classList.toggle('show-more-controls',showMoreControls);updateEquationIndicators();
}

function updateEquationIndicators(){
  const active=new Set((project.equations?.bindings||[]).filter(b=>b.enabled!==false).map(b=>b.target));
  document.querySelectorAll('[data-equation-target]').forEach(button=>{const path=button.dataset.equationTarget;button.classList.toggle('linked',active.has(path));button.title=active.has(path)?`Equation result: ${format(equationValues[path],5)}`:`Link equation to ${path.split('.').pop()}`;});
  const status=$('equation-dialog-status');if(status)status.textContent=equationStatus;
  document.querySelectorAll('[data-equation-value]').forEach(el=>el.textContent=Number.isFinite(equationValues[el.dataset.equationValue])?format(equationValues[el.dataset.equationValue],6):'—');
}

function openEquationDialog(tab='bindings',targetPath=null){
  if(uiLevel!=='advanced')setDifficulty('advanced');equationTab=tab;
  const settings=equationSettings();
  if(targetPath&&!settings.bindings.some(b=>b.target===targetPath))settings.bindings.push({target:targetPath,expression:'base',enabled:true});
  renderEquationDialog();const dialog=$('equation-dialog');if(!dialog.open)dialog.showModal();updateEquationStrip();
  if(targetPath){const row=[...dialog.querySelectorAll('.binding-row')].find(el=>el.dataset.target===targetPath);row?.querySelector('input[type=text]')?.focus();}
}

function renderEquationDialog(){
  const s=equationSettings();const dialog=$('equation-dialog'),selectedObject=getSelected();
  const tabs=[['bindings','Property links'],['geometry','Shape equations'],['field','Index field'],['motion','Motion laws'],['kinetics','Reaction law']];
  let content='';const targets=numericTargets();
  if(equationTab==='bindings'){
    content=`<div class="equation-guide"><h3>Link equations to parameters</h3><p>Use <code>base</code> for the editable value, <code>t</code> for time in seconds, or an alias such as <code>mechanics_speed</code> and <code>object_2_angle</code>. Links run in order. Angles in trigonometric functions are in radians.</p><label for="equation-variables">Shared variables</label><textarea id="equation-variables" rows="3" spellcheck="false" placeholder="k = 20&#10;w = 2*pi">${escape(s.variables)}</textarea><div class="equation-duration"><label>Animation duration (s) <input id="equation-duration" type="number" min=".1" max="3600" step=".1" value="${s.duration}"></label><button class="field-button inline-button" id="add-binding">Add equation</button></div></div><div id="binding-list">${s.bindings.map((b,i)=>`<div class="binding-row" data-index="${i}" data-target="${escape(b.target)}"><input type="checkbox" class="binding-enabled" aria-label="Enable equation" ${b.enabled!==false?'checked':''}><select class="binding-target" aria-label="Target parameter">${targets.map(t=>`<option value="${escape(t.path)}" ${b.target===t.path?'selected':''}>${escape(t.label)}</option>`).join('')}${targets.some(t=>t.path===b.target)?'':`<option selected value="${escape(b.target)}">Unavailable: ${escape(b.target)}</option>`}</select><input class="binding-expression" type="text" spellcheck="false" aria-label="Equation" value="${escape(b.expression)}"><output data-equation-value="${escape(b.target)}">—</output><button class="icon-button remove-binding" aria-label="Remove equation">×</button></div>`).join('')||'<p class="help-text">Add an equation or use a ƒx button beside a numerical parameter.</p>'}</div>`;
  }else if(equationTab==='geometry'){
    if(!selectedObject||!['convex','concave','custom','polygon','curved'].includes(selectedObject.kind))content='<p>Select a lens, curved mirror, or custom polygon on the optical bench to define its shape with equations.</p><button class="field-button inline-button" id="create-equation-lens">Add custom lens</button>';
    else{const lens=['convex','concave','custom'].includes(selectedObject.kind);const shape=selectedObject.shape||{enabled:false,first:lens?'-w-leftSag*(1-u^2)':selectedObject.kind==='curved'?'leftSag*(1-u^2)':'w*cos(u)',second:lens?'w+rightSag*(1-u^2)':selectedObject.kind==='curved'?'h*u':'h*sin(u)',start:selectedObject.kind==='curved'?-1:0,end:selectedObject.kind==='curved'?1:2*Math.PI,samples:48};content=`<h3>${escape(selectedObject.name)}</h3><p>${lens?'Define the left and right surface x-coordinates in mm using normalized height u (−1 to 1), y (mm), w (half-width), h (half-height), t, and the shared variables.':'Define the local x and y coordinates in mm as functions of the parameter u. A polygon is closed automatically.'}</p><label class="check-line"><input id="shape-enabled" type="checkbox" ${shape.enabled?'checked':''}> Use equation geometry</label><label>${lens?'Left surface x(y)':'x(u)'}<input id="shape-first" spellcheck="false" value="${escape(shape.first)}"></label><label>${lens?'Right surface x(y)':'y(u)'}<input id="shape-second" spellcheck="false" value="${escape(shape.second)}"></label>${lens?'':`<div class="equation-grid"><label>u start<input id="shape-start" type="number" step="any" value="${shape.start}"></label><label>u end<input id="shape-end" type="number" step="any" value="${shape.end}"></label></div>`}<label>Surface samples<input id="shape-samples" type="number" min="8" max="79" value="${shape.samples}"></label><button class="field-button inline-button" id="apply-shape">Apply shape</button>`;}
  }else if(equationTab==='field'){
    const f=indexField();content=`<h3>Spatial refractive index</h3><p>Rays continuously turn along the gradient of n(x,y,t). Coordinates are in mm; u and v range from −1 to 1 within the region. The index must stay between 1 and 5. The edge taper blends the field into the ambient medium.</p><label class="check-line"><input id="field-enabled" type="checkbox" ${f.enabled?'checked':''}> Enable graded-index field</label><label for="field-expression">n(x,y,t)<textarea id="field-expression" rows="2" spellcheck="false">${escape(f.expression)}</textarea></label><div class="equation-presets"><button data-field-preset="focus">GRIN lens</button><button data-field-preset="mirage">Gradient</button><button data-field-preset="wave">Periodic field</button></div><div class="equation-grid">${[['width','Width (mm)'],['height','Height (mm)'],['x','Center x (mm)'],['y','Center y (mm)'],['taper','Edge taper (mm)'],['step','Integration step (mm)'],['grid','Grid samples per axis']].map(([key,title])=>`<label>${title}<input id="field-${key}" type="number" step="any" value="${f[key]}"></label>`).join('')}</div><button class="field-button inline-button" id="apply-field">Apply index field</button>`;
  }else if(equationTab==='kinetics'){
    content=`<h3>Custom reaction rate</h3><p>Define the net reaction rate in mol/L/s as a function of a, b, c, t, k, reverse, and temperature. Positive values create product C; negative values reverse the reaction. The solver preserves the selected stoichiometry and available concentrations.</p><label>Reaction rate r(a,b,c,t)<input id="rate-law" spellcheck="false" value="${escape(project.chemistry.rate_law||'')}" placeholder="k*a*b"></label><button class="field-button inline-button" id="apply-kinetics">Apply rate law</button><p>Leave the expression empty to restore the built-in analytical kinetics.</p>`;
  }else{
    const laws=motionLaws();content=`<h3>Custom acceleration laws</h3><p>Write acceleration in m/s² as a function of x, y, vx, vy, t, mass, gravity, dragx and dragy. Empty axes retain Lexpo’s standard gravity and drag model. The equations are integrated using RK4.</p><label>Horizontal acceleration aₓ<input id="law-ax" spellcheck="false" value="${escape(laws.ax)}" placeholder="dragx - 0.8*x"></label><label>Vertical acceleration aᵧ<input id="law-ay" spellcheck="false" value="${escape(laws.ay)}" placeholder="-gravity + dragy"></label><button class="field-button inline-button" id="apply-motion">Apply motion laws</button>`;
  }
  dialog.innerHTML=`<div class="dialog-header"><h2>Equation workbench</h2><button class="icon-button" id="close-equations" aria-label="Close equations">×</button></div><nav class="equation-tabs" aria-label="Equation tools">${tabs.map(([id,label])=>`<button data-equation-tab="${id}" class="${equationTab===id?'active':''}">${label}</button>`).join('')}</nav><div class="dialog-body">${content}</div><div id="equation-dialog-status" class="dialog-status" role="status">${escape(equationStatus)}</div><div class="dialog-footer"><button class="small-button" id="recalculate-equations">Recalculate</button><button class="primary-button" id="done-equations">Done</button></div>`;
  $('close-equations').onclick=$('done-equations').onclick=()=>dialog.close();$('recalculate-equations').onclick=()=>schedule();
  dialog.querySelector('.equation-tabs').onclick=e=>{const button=e.target.closest('[data-equation-tab]');if(button){equationTab=button.dataset.equationTab;renderEquationDialog();}};
  if(equationTab==='bindings'){
    $('equation-variables').onchange=e=>{s.variables=e.target.value;schedule();};$('equation-duration').onchange=e=>{s.duration=Math.max(.1,Math.min(3600,Number(e.target.value)));s.time=Math.min(s.time,s.duration);updateEquationStrip();};
    $('add-binding').onclick=()=>{if(targets.length){const target=targets.find(t=>!s.bindings.some(b=>b.target===t.path))||targets[0];s.bindings.push({target:target.path,expression:'base',enabled:true});renderEquationDialog();}};
    dialog.querySelectorAll('.binding-row').forEach(row=>{const index=Number(row.dataset.index),binding=s.bindings[index];row.querySelector('.binding-enabled').onchange=e=>{binding.enabled=e.target.checked;schedule();updateEquationStrip();};row.querySelector('.binding-target').onchange=e=>{binding.target=e.target.value;renderEquationDialog();schedule();};row.querySelector('.binding-expression').onchange=e=>{binding.expression=e.target.value;schedule();};row.querySelector('.remove-binding').onclick=()=>{s.bindings.splice(index,1);renderEquationDialog();schedule();updateEquationStrip();};});
  }
  if($('create-equation-lens'))$('create-equation-lens').onclick=()=>{setMode('optics');addObject('custom');renderEquationDialog();};
  if($('apply-shape'))$('apply-shape').onclick=()=>{selectedObject.shape={enabled:$('shape-enabled').checked,first:$('shape-first').value,second:$('shape-second').value,start:Number($('shape-start')?.value??-1),end:Number($('shape-end')?.value??1),samples:Number($('shape-samples').value)};schedule();updateEquationStrip();};
  if($('apply-field')){$('apply-field').onclick=()=>{const f=indexField();f.enabled=$('field-enabled').checked;f.expression=$('field-expression').value;for(const key of ['width','height','x','y','taper','step','grid'])f[key]=Number($(`field-${key}`).value);setMode('optics');schedule();updateEquationStrip();};dialog.querySelector('.equation-presets').onclick=e=>{const b=e.target.closest('[data-field-preset]');if(!b)return;$('field-expression').value={focus:'1.42 - 0.14*v^2',mirage:'1.35 + 0.16*v',wave:'1.3 + 0.12*sin(2*pi*u)*cos(pi*v)'}[b.dataset.fieldPreset];$('field-enabled').checked=true;};}
  if($('apply-motion'))$('apply-motion').onclick=()=>{project.mechanics.laws={ax:$('law-ax').value,ay:$('law-ay').value};setMode('mechanics');schedule();};
  if($('apply-kinetics'))$('apply-kinetics').onclick=()=>{project.chemistry.rate_law=$('rate-law').value;setMode('chemistry');schedule();};
  updateEquationIndicators();
}

function drawIndexField(field){
  if(!field)return;
  const [x0,y0,x1,y1]=field.bounds;
  if(fieldImageSource!==field){
    fieldImage=document.createElement('canvas');fieldImage.width=field.nx;fieldImage.height=field.ny;const painter=fieldImage.getContext('2d');const pixels=painter.createImageData(field.nx,field.ny);const range=Math.max(.00001,field.maximum-field.minimum);
    field.values.forEach((value,index)=>{const a=Math.max(0,Math.min(1,(value-field.minimum)/range));pixels.data[index*4]=25+Math.round(25*a);pixels.data[index*4+1]=95+Math.round(95*a);pixels.data[index*4+2]=175+Math.round(55*a);pixels.data[index*4+3]=Math.round(255*(a*.28));});painter.putImageData(pixels,0,0);fieldImageSource=field;
  }
  const a=projectPoint(x0,y0),b=projectPoint(x1,y0),c=projectPoint(x0,y1),d=projectPoint(x1,y1);
  ctx.save();ctx.transform((b[0]-a[0])/field.nx,(b[1]-a[1])/field.nx,(c[0]-a[0])/field.ny,(c[1]-a[1])/field.ny,a[0],a[1]);ctx.imageSmoothingEnabled=true;ctx.drawImage(fieldImage,0,0);ctx.restore();
  ctx.setLineDash([5,4]);poly([a,b,d,c],'#6e9cb3',null,1);ctx.setLineDash([]);label(`n: ${format(field.minimum,3)}–${format(field.maximum,3)}`,a[0]+8,a[1]+15,'#94bddd',11,'left');
}

function addDetectorReadout(){
  const container=$('inspector').querySelector('.inspector-content');if(!container)return;
  const section=document.createElement('section');section.className='detector-readout';section.innerHTML='<div class="section-title">Detector measurements</div><div id="detector-data"></div><canvas id="detector-profile" width="240" height="100" aria-label="Detector spot profile"></canvas><button class="field-button advanced-only" id="export-detector">Export detector CSV</button>';container.appendChild(section);
  $('export-detector').onclick=()=>{const result=data.optics?.detectors?.find(d=>d.id===selected);if(!result)return;const csv='incidence_deg,position_mm,wavelength_nm,power,source_id\n'+(result.angles||result.hits.map(h=>['',...h,''])).map(row=>row.join(',')).join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const link=document.createElement('a');link.href=url;link.download='lexpo-detector.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),500);};
  updateDetectorReadout();
}

function updateDetectorReadout(){
  const pane=$('detector-data'),plot=$('detector-profile');if(!pane||!plot)return;
  const result=data.optics?.detectors?.find(d=>d.id===selected),object=effectiveProject().objects.find(o=>o.id===selected);
  if(!result||!object){pane.textContent='Run the ray trace to measure light at this detector.';return;}
  pane.innerHTML=`<div class="detector-stats"><span>Received power<strong>${format(result.fraction*100,3)}%</strong></span><span>Ray hits<strong>${result.hits.length}</strong></span><span>RMS spot width<strong>${format(result.rms,3)} mm</strong></span><span>Centroid<strong>${format(result.centroid,3)} mm</strong></span><span>Mean incidence<strong>${format(result.meanAngle,3)}°</strong></span><span>Angular RMS<strong>${format(result.angleRms,3)}°</strong></span></div>`;
  const sources=Object.entries(result.sources||{});if(sources.length>1){pane.insertAdjacentHTML('beforeend',`<div class="wet-composition">${sources.map(([id,power])=>`<div><span>${escape(project.objects.find(o=>o.id===Number(id))?.name||'Source '+id)}</span><strong>${format(power,6)}</strong></div>`).join('')}</div>`);}
  const c=plot.getContext('2d'),w=plot.width,h=plot.height; c.fillStyle='#080808';c.fillRect(0,0,w,h);c.strokeStyle='#353535';c.beginPath();c.moveTo(15,h-17);c.lineTo(w-15,h-17);c.stroke();
  const bins=Array.from({length:40},()=>({power:0,wavelength:0}));for(const [pos,lambda,power] of result.hits){const i=Math.max(0,Math.min(39,Math.floor((pos/object.height+.5)*40)));bins[i].power+=power;bins[i].wavelength+=lambda*power;}
  const peak=Math.max(...bins.map(b=>b.power),1e-12),binWidth=(w-30)/bins.length;bins.forEach((bin,i)=>{if(!bin.power)return;const height=bin.power/peak*(h-25);c.fillStyle=wavelengthColor(bin.wavelength/bin.power,.85);c.fillRect(15+i*binWidth,h-17-height,binWidth-1,height);});c.fillStyle='#aaa';c.font='10px Consolas';c.textAlign='left';c.fillText(`${format(-object.height/2)} mm`,15,h-4);c.textAlign='right';c.fillText(`${format(object.height/2)} mm`,w-15,h-4);
}
