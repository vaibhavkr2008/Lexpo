'use strict';

let wetTechnique='transfer';
let wetCatalog=null,wetCatalogPromise=null,wetCatalogError='',wetResult=null,wetSelected=null,wetStock='hcl',wetLibraryTab='equipment',wetSearch='',wetActionTab='reagents',wetPlot='titration',wetSpectrum=null,wetUndo=[],wetBusy=false,wetOwner=null;

const glassKinds=new Set(['beaker','flask','test_tube','cylinder','volumetric','burette','pipette','cuvette','vial','dish','gas_syringe','calorimeter','wash_bottle']);
const meterKinds=new Set(['ph_meter','balance','thermometer','conductivity','spectrometer','timer','gas_syringe','cylinder','voltmeter']);
const studentEquipment=new Set(['beaker','flask','test_tube','cylinder','burette','pipette','balance','ph_meter','thermometer','hotplate','funnel','stirrer','gas_syringe','wash_bottle']);
const equipmentIcons={beaker:'▱',flask:'△',test_tube:'◡',cylinder:'▯',volumetric:'♧',burette:'│',pipette:'╎',cuvette:'▣',vial:'▱',dish:'◠',gas_syringe:'▥',funnel:'▽',balance:'⚖',ph_meter:'pH',thermometer:'°C',conductivity:'Ω',spectrometer:'λ',hotplate:'≋',stirrer:'↻',calorimeter:'▣',timer:'◷',wash_bottle:'♧',voltmeter:'V',salt_bridge:'∩',zinc_electrode:'Zn',copper_electrode:'Cu',silver_electrode:'Ag',magnesium_electrode:'Mg'};

function wetState(){return project.wetlab;}
function wetEquipment(){return wetState()?.equipment||[];}
function wetSample(id=wetSelected){return wetResult?.samples?.find(s=>s.id===Number(id));}
function wetObject(id=wetSelected){return wetEquipment().find(e=>e.id===Number(id));}
function wetVessels(){return wetEquipment().filter(e=>glassKinds.has(e.kind) && e.kind!=='gas_syringe');}
function wetSelectOptions(items,selectedId){return items.map(o=>`<option value="${o.id}" ${Number(selectedId)===o.id?'selected':''}>${escape(o.name)}</option>`).join('')||'<option value="">No compatible equipment</option>';}
function wetTargetDefault(){return glassKinds.has(wetObject()?.kind)&&wetObject()?.kind!=='gas_syringe'?wetSelected:wetVessels()[0]?.id;}
function wetField(label,id,value,min,max,step='any',unit=''){return `<label class="wet-input-label" for="${id}">${escape(label)}${unit?` <span>${escape(unit)}</span>`:''}<input id="${id}" type="number" min="${min}" max="${max}" step="${step}" value="${escape(value)}"></label>`;}
function wetSelect(label,id,options){return `<label class="wet-input-label" for="${id}">${escape(label)}<select id="${id}">${options}</select></label>`;}
function wetText(label,id,value,placeholder=''){return `<label class="wet-input-label" for="${id}">${escape(label)}<input id="${id}" type="text" value="${escape(value)}" placeholder="${escape(placeholder)}"></label>`;}
function wetCard(label,value,unit=''){return `<div class="wet-reading"><span>${escape(label)}</span><strong>${value==null?'—':escape(typeof value==='number'?format(value,4):value)}<small>${escape(unit)}</small></strong></div>`;}

async function loadWetCatalog(){if(wetCatalog)return wetCatalog;if(!wetCatalogPromise){wetCatalogError='';wetCatalogPromise=lexpoApi('/api/laboratory/catalog').then(async r=>{const catalog=await r.json();if(!r.ok)throw Error(catalog.error||'Could not load laboratory equipment');wetCatalog=catalog;return wetCatalog;}).catch(error=>{wetCatalogError=error.message;throw error;}).finally(()=>wetCatalogPromise=null);}return wetCatalogPromise;}

async function requestWet(action,params={},options={}){
  if(wetBusy)return null;wetBusy=true;const owner=project,previous=project.wetlab?structuredClone(project.wetlab):null;
  if(project.mode==='wetlab')$('simulation-state').textContent='Calculating…';
  try{
    const response=await lexpoApi('/api/laboratory/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:owner.wetlab,action,...params})});const out=await response.json();
    if(!response.ok)throw Error(out.error||'Laboratory operation failed');if(owner!==project)return null;
    if(options.undo!==false&&previous){wetUndo.push(previous);if(wetUndo.length>30)wetUndo.shift();}
    project.wetlab=out.state;wetResult=out;wetOwner=project;wetSpectrum=null;
    if(options.selectNew)wetSelected=out.state.equipment.at(-1)?.id;
    else if(!wetObject())wetSelected=out.state.equipment.find(e=>glassKinds.has(e.kind))?.id??out.state.equipment[0]?.id;
    if(project.mode==='wetlab'){renderWetLibrary();renderWetInspector();renderWetMetrics();draw();$('simulation-state').textContent='';$('status').textContent='';}
    return out;
  }catch(error){if(owner===project){$('simulation-state').textContent='Check operation';$('status').textContent=error.message;notify(error.message,true);}return null;}
  finally{wetBusy=false;}
}

async function simulateWetLab(version){
  try{await loadWetCatalog();if(requestId!==version||project.mode!=='wetlab')return;if(wetOwner!==project){wetUndo=[];wetResult=null;wetSelected=null;wetOwner=project;}
    if(!project.wetlab){await wetPreset(uiLevel==='easy'?'acid_base':'blank');}
    else await requestWet('inspect',{}, {undo:false});
  }catch(error){if(project.mode==='wetlab'){$('simulation-state').textContent='Laboratory unavailable';$('status').textContent=error.message;renderWetLibrary();notify(error.message,true);}}
}

async function wetPreset(id){wetSelected=null;wetPlot='titration';wetActionTab=id==='acid_base'||id==='weak_acid'?'transfer':id==='galvanic'?'measure':'reagents';wetTechnique=wetActionTab==='transfer'?'titrate':'transfer';wetUndo=[];const out=await requestWet('preset',{preset:id},{undo:false});if(out&&wetActionTab==='transfer'){const burette=wetEquipment().find(e=>e.kind==='burette');if(burette)selectWet(burette.id);}else if(out&&id==='galvanic'){selectWet(wetEquipment().find(e=>e.kind==='voltmeter').id);}}
function selectWet(id){wetSelected=Number(id);const e=wetObject();if(e&&meterKinds.has(e.kind)&&!glassKinds.has(e.kind))wetActionTab='measure';else if(e?.kind==='burette'||e?.kind==='pipette'){wetActionTab='transfer';if(e.kind==='burette'&&['acid_base','weak_acid'].includes(wetState()?.preset))wetTechnique='titrate';}else if(e?.kind==='hotplate'||e?.kind==='stirrer')wetActionTab='process';renderWetLibrary();renderWetInspector();renderWetMetrics();draw();}
function wetUndoAction(){if(wetBusy||!wetUndo.length)return notify('There is nothing to undo.');const state=wetUndo.pop();project.wetlab=state;requestWet('inspect',{}, {undo:false});}
function wetAddEquipment(kind){const count=wetEquipment().length;requestWet('add_equipment',{kind,x:-380+(count%5)*190,y:-125+Math.floor(count/5)%3*150},{selectNew:true});}

function renderWetLibrary(){
  $('presets').parentElement.hidden=true;const library=$('library');if(!wetCatalog){library.innerHTML=wetCatalogError?`<p class="empty">${escape(wetCatalogError)}</p><button class="field-button" id="wet-retry">Retry laboratory loading</button>`:'<p class="empty">Loading the laboratory…</p>';if($('wet-retry'))$('wet-retry').onclick=()=>{wetCatalogError='';renderWetLibrary();schedule();};return;}
  const state=wetState(),query=wetSearch.trim().toLowerCase();
  const equipment=wetCatalog.equipment.filter(e=>(uiLevel==='advanced'||studentEquipment.has(e.id))&&`${e.name} ${e.group}`.toLowerCase().includes(query));
  const reagents=(wetResult?.reagents||wetCatalog.stocks).filter(e=>`${e.name} ${e.formula} ${e.group}`.toLowerCase().includes(query));
  const source=wetLibraryTab==='equipment'?equipment:reagents;
  const groups=[...new Set(source.map(s=>s.group))];
  library.innerHTML=`<div class="library-section wet-library"><div class="wet-workspace-nav"><button class="small-button" id="return-kinetics">Reaction kinetics ↗</button></div>${uiLevel==='easy'?'<div class="student-guide"><strong>Build an experiment</strong><p>Choose a setup or add equipment. Select a vessel, add chemicals, and measure or transfer its contents.</p></div>':''}${section('Experiment setups')}<select id="wet-preset" aria-label="Experiment setup"><option value="">Choose a setup…</option>${wetCatalog.presets.map(p=>`<option value="${p.id}" ${p.id===state?.preset?'selected':''}>${escape(p.name)}</option>`).join('')}</select><button class="field-button" id="wet-load-preset">Load setup</button><p class="help-text wet-setup-description">${escape(wetCatalog.presets.find(p=>p.id===state?.preset)?.description||'')}</p>${section('On the bench')}<div class="scene-list">${wetEquipment().map(e=>`<button class="object-row ${e.id===wetSelected?'active':''}" data-wet-select="${e.id}"><span class="object-icon">${equipmentIcons[e.kind]||'·'}</span><span class="object-name">${escape(e.name)}</span>${glassKinds.has(e.kind)?`<span class="object-tag">${format(e.volume,1)} mL</span>`:''}</button>`).join('')||'<p class="help-text">Add equipment below.</p>'}</div>${section('Lab inventory')}<div class="wet-tab-pair"><button data-wet-library="equipment" class="${wetLibraryTab==='equipment'?'active':''}">Equipment</button><button data-wet-library="chemicals" class="${wetLibraryTab==='chemicals'?'active':''}">Chemicals</button></div><input id="wet-search" type="search" placeholder="Search ${wetLibraryTab==='equipment'?'equipment':'chemicals'}" value="${escape(wetSearch)}" aria-label="Search laboratory inventory"><div id="wet-catalog-list">${groups.map(group=>`<div class="lab-group">${escape(group)}</div>${source.filter(o=>o.group===group).map(o=>wetLibraryTab==='equipment'?`<button class="lab-item wet-equipment-item" data-wet-add="${o.id}"><span>${equipmentIcons[o.id]||'·'}</span>${escape(o.name)}<span class="wet-plus">+</span></button>`:`<button class="lab-item ${wetStock===o.id?'active':''}" data-wet-chemical="${o.id}"><span class="wet-chemical-formula">${escape(o.formula)}</span>${escape(o.name)}</button>`).join('')}`).join('')||'<p class="help-text">No matching items.</p>'}</div></div>`;
  $('return-kinetics').onclick=()=>setMode('chemistry');$('wet-load-preset').onclick=()=>{const id=$('wet-preset').value;if(id)wetPreset(id);};$('wet-preset').onchange=e=>{library.querySelector('.wet-setup-description').textContent=wetCatalog.presets.find(p=>p.id===e.target.value)?.description||'';};
  library.querySelectorAll('[data-wet-select]').forEach(b=>b.onclick=()=>selectWet(b.dataset.wetSelect));library.querySelectorAll('[data-wet-add]').forEach(b=>b.onclick=()=>wetAddEquipment(b.dataset.wetAdd));library.querySelectorAll('[data-wet-chemical]').forEach(b=>b.onclick=()=>{wetStock=b.dataset.wetChemical;wetActionTab='reagents';renderWetLibrary();renderWetInspector();});library.querySelectorAll('[data-wet-library]').forEach(b=>b.onclick=()=>{wetLibraryTab=b.dataset.wetLibrary;wetSearch='';renderWetLibrary();});
  $('wet-search').oninput=e=>{const focus=e.target.selectionStart;wetSearch=e.target.value;renderWetLibrary();const input=$('wet-search');input.focus();input.setSelectionRange(focus,focus);};
}

function selectedStock(){const list=wetResult?.reagents||wetCatalog?.stocks||[];return list.find(s=>s.id===wetStock)||list[0];}
function wetFormReagents(){
  const stock=selectedStock();if(!stock)return '<p>Add a chemical or container first.</p>';
  const target=wetTargetDefault(),all=wetResult?.reagents||wetCatalog.stocks;
  return `${wetSelect('Container','wet-target',wetSelectOptions(wetVessels(),target))}${wetSelect('Reagent','wet-reagent',all.map(s=>`<option value="${s.id}" ${stock.id===s.id?'selected':''}>${escape(s.name)} (${escape(s.formula)})</option>`).join(''))}${wetSelect('Physical form','wet-form',`<option value="solution">Aqueous stock</option>${stock.solid?'<option value="solid">Dry solid</option>':''}`)}<div id="wet-solution-fields">${wetField('Volume','wet-volume',25,.001,5000,.1,'mL')}${wetField('Concentration','wet-concentration',stock.default,0,10,.001,'mol/L')}</div><div id="wet-solid-fields" hidden>${wetField('Mass','wet-grams',1,.0001,1000,.01,'g')}</div><button class="primary-button wet-run" id="wet-submit-reagent">Add to vessel</button><div class="wet-separator"></div>${wetSelect('Acid–base indicator','wet-indicator',Object.entries(wetCatalog.indicators).map(([id,name])=>`<option value="${id}">${escape(name)}</option>`).join(''))}<button class="field-button" id="wet-add-indicator">Add indicator</button>`;
}
function wetFormTransfer(){
  const vessels=wetVessels(),source=wetTargetDefault(),target=vessels.find(v=>v.id!==source)?.id;
  return `${wetSelect('Source vessel','wet-source',wetSelectOptions(vessels,source))}${wetSelect('Destination vessel','wet-target',wetSelectOptions(vessels,target))}${wetSelect('Technique','wet-technique',`<option value="transfer" ${wetTechnique==='transfer'?'selected':''}>Pour / pipette</option><option value="filter" ${wetTechnique==='filter'?'selected':''}>Filter liquid, retain solid</option><option value="titrate" ${wetTechnique==='titrate'?'selected':''}>Titrate in equal steps</option>`)}${wetField('Volume per transfer','wet-volume',wetTechnique==='titrate'?2.5:5,.0001,5000,.01,'mL')}<div id="wet-titrate-count" ${wetTechnique==='titrate'?'':'hidden'}>${wetField('Number of steps','wet-count',10,1,250,1)}</div><label class="check-line"><input type="checkbox" id="wet-suspend"> Transfer suspended solids with liquid</label><button class="primary-button wet-run" id="wet-submit-transfer">${{transfer:'Transfer liquid',filter:'Filter sample',titrate:'Run titration'}[wetTechnique]}</button><p class="help-text">The mole and mass balances are carried with each liquid aliquot. A burette records the pH after each addition.</p>`;
}
function wetFormMeasure(){
  const meters=wetEquipment().filter(e=>meterKinds.has(e.kind)),target=wetObject()?.kind==='gas_syringe'?wetSelected:wetTargetDefault(),selected=meters.some(m=>m.id===wetSelected)?wetSelected:meters[0]?.id;
  const vessels=wetVessels(),electrodes=wetEquipment().filter(e=>e.kind.endsWith('_electrode'));
  return `${wetSelect('Instrument','wet-instrument',wetSelectOptions(meters,selected))}<div id="wet-normal-measure">${wetSelect('Sample','wet-target',wetSelectOptions(wetEquipment().filter(e=>glassKinds.has(e.kind)),target))}<div id="wet-spectral-options">${wetField('Wavelength','wet-wavelength',550,380,850,1,'nm')}${wetField('Optical path','wet-path',1,.01,20,.1,'cm')}</div></div><div id="wet-voltage-options" hidden>${wetSelect('Negative half-cell','wet-negative',wetSelectOptions(vessels,vessels[0]?.id))}${wetSelect('Negative electrode','wet-negative-electrode',wetSelectOptions(electrodes,electrodes[0]?.id))}${wetSelect('Positive half-cell','wet-positive',wetSelectOptions(vessels,vessels[1]?.id))}${wetSelect('Positive electrode','wet-positive-electrode',wetSelectOptions(electrodes,electrodes[1]?.id))}<p class="help-text">Use a salt bridge and the matching metal-ion solutions. The Nernst equation estimates open-circuit voltage.</p></div><button class="primary-button wet-run" id="wet-submit-measure">Record measurement</button><button class="field-button" id="wet-spectrum">Plot absorption spectrum</button><button class="field-button" id="wet-export">Export measurements CSV</button>`;
}
function wetFormProcess(){
  const target=wetTargetDefault();return `${wetSelect('Sample vessel','wet-target',wetSelectOptions(wetVessels(),target))}${wetSelect('Process','wet-process','<option value="heat">Heat on a hot plate</option><option value="wait">Cool / wait</option><option value="stir">Stir and equilibrate</option><option value="collect_gas">Displace CO₂ into gas syringe</option>')}<div id="wet-process-duration">${wetField('Duration','wet-duration',60,.1,3600,.1,'s')}</div><div id="wet-process-power">${wetField('Heater power','wet-power',250,0,1500,1,'W')}</div><div id="wet-gas-collector" hidden>${wetSelect('Gas syringe','wet-gas-target',wetSelectOptions(wetEquipment().filter(e=>e.kind==='gas_syringe'),wetEquipment().find(e=>e.kind==='gas_syringe')?.id))}</div><button class="primary-button wet-run" id="wet-submit-process">Apply process</button><button class="field-button" id="wet-empty">Empty selected vessel</button><p class="help-text">Heat and cooling use a lumped water heat-capacity model with evaporation. Gas collection uses the ideal gas law.</p>`;
}
function wetFormCustom(){
  const custom=wetState()?.custom||[],target=wetTargetDefault();
  return `<h3 class="wet-subheading">Define a model solute</h3>${wetText('Name','wet-custom-name','','Custom solute A')}${wetText('Formula / identifier','wet-custom-formula','','A')}${wetField('Molar mass','wet-custom-mass',100,.1,10000,.01,'g/mol')}${wetField('Default molarity','wet-custom-conc',.1,0,10,.001,'M')}${wetField('Solution density','wet-custom-density',1,.1,10,.01,'g/mL')}${wetField('Peak absorptivity','wet-custom-epsilon',0,0,1000000,1,'L/mol/cm')}${wetField('Absorption peak','wet-custom-peak',550,380,850,1,'nm')}${wetField('Spectral width','wet-custom-width',40,1,300,1,'nm')}<label class="wet-input-label">Display color <input type="color" id="wet-custom-color" value="#7bc7dc"></label><button class="field-button" id="wet-custom-create">Create solute</button><div class="wet-separator"></div><h3 class="wet-subheading">Apply a custom reaction</h3><p class="help-text">Define custom solutes first. Enter coefficient lists using their IDs, such as <code>custom_5: 1</code>. The model checks molar-mass balance.</p><div class="wet-custom-list">${custom.map(c=>`<div><code>${escape(c.id)}</code> ${escape(c.name)} · ${format(c.mass)} g/mol</div>`).join('')||'No custom compounds.'}</div>${wetSelect('Reaction vessel','wet-target',wetSelectOptions(wetVessels(),target))}<label class="wet-input-label">Reactants<textarea id="wet-reactants" placeholder="custom_5: 1&#10;custom_6: 1"></textarea></label><label class="wet-input-label">Products<textarea id="wet-products" placeholder="custom_7: 1"></textarea></label>${wetField('Conversion','wet-conversion',1,0,1,.01)}${wetField('Reaction enthalpy','wet-enthalpy',0,-1000,1000,.1,'kJ/mol')}<button class="primary-button wet-run" id="wet-submit-custom">React</button>`;
}

function renderWetInspector(){
  const item=wetObject(),sample=wetSample(),inspector=$('inspector');$('inspector-count').textContent=`${wetEquipment().length} EQUIPMENT`;$('environment').innerHTML='';if(!wetCatalog){inspector.innerHTML='<p class="empty">Preparing the laboratory.</p>';return;}
  const readings=sample?`<div class="wet-readings">${wetCard('Volume',sample.volume,' mL')}${wetCard('pH',sample.ph)}${wetCard('Temperature',sample.temperature,' °C')}${wetCard('Sample mass',sample.mass,' g')}${wetCard('Precipitate',sample.solid_mass,' g')}${wetCard('Conductivity',sample.conductivity,' mS/cm')}${sample.gas_moles?wetCard('Gas volume',sample.gas_volume,' mL'):''}</div><details class="lab-detail" ${uiLevel==='advanced'?'open':''}><summary>Sample composition</summary><div class="wet-composition">${[...sample.solutes.map(s=>[s.name,`${format(s.moles*1000,4)} mmol${s.concentration==null?'':` · ${format(s.concentration,4)} M`}`]),...sample.solids.map(s=>[s.name,`${format(s.mass,4)} g solid`])].map(([n,v])=>`<div><span>${escape(n)}</span><strong>${escape(v)}</strong></div>`).join('')||'<p>No dissolved or solid constituents.</p>'}</div></details>`:'';
  const tabs=[['reagents','Reagents'],['transfer','Transfer'],['measure','Measure'],['process','Process'],...(uiLevel==='advanced'?[['custom','Custom']]:[])];if(!tabs.some(t=>t[0]===wetActionTab))wetActionTab='reagents';
  const equipmentEditor=item?`<details class="lab-detail"><summary>Equipment settings</summary>${wetText('Name','wet-eq-name',item.name)}${glassKinds.has(item.kind)?wetField('Capacity','wet-eq-capacity',item.capacity,.1,5000,.1,'mL'):''}${wetField('Tare','wet-eq-tare',item.tare,0,10000,.1,'g')}<button class="field-button" id="wet-eq-apply">Apply settings</button></details>`:'';
  inspector.innerHTML=`${item?`<div class="inspector-header"><span class="object-icon">${equipmentIcons[item.kind]||'·'}</span><div><strong>${escape(item.name)}</strong><small>${escape(wetCatalog.equipment.find(e=>e.id===item.kind)?.name||item.kind)}</small></div><button class="icon-button" id="wet-delete" title="Remove equipment">×</button></div>`:''}<div class="inspector-content wet-inspector">${readings}${section('Experiment actions')}<div class="wet-action-tabs">${tabs.map(([id,title])=>`<button data-wet-action="${id}" class="${wetActionTab===id?'active':''}">${title}</button>`).join('')}</div><div id="wet-action-form">${{reagents:wetFormReagents,transfer:wetFormTransfer,measure:wetFormMeasure,process:wetFormProcess,custom:wetFormCustom}[wetActionTab]()}</div>${equipmentEditor}</div>`;
  inspector.querySelectorAll('[data-wet-action]').forEach(b=>b.onclick=()=>{wetActionTab=b.dataset.wetAction;renderWetInspector();});
  if($('wet-delete'))$('wet-delete').onclick=()=>requestWet('remove_equipment',{id:wetSelected});if($('wet-eq-apply'))$('wet-eq-apply').onclick=()=>requestWet('edit',{id:wetSelected,name:$('wet-eq-name').value,capacity:Number($('wet-eq-capacity')?.value||item.capacity),tare:Number($('wet-eq-tare').value)});
  wireWetAction();
  $('environment').innerHTML=`<div class="panel-heading"><span class="eyebrow">LAB NOTEBOOK</span><button class="icon-button" id="wet-log-view" title="View experiment data">↗</button></div><div class="wet-notebook">${(wetState()?.log||[]).slice(-4).reverse().map(e=>`<div><time>${format(e.time,1)} s</time><p>${escape(e.text)}</p></div>`).join('')||'<p class="help-text">Operations are recorded here.</p>'}</div>`;$('wet-log-view').onclick=()=>setView('labdata');
}

function wireWetAction(){
  const value=id=>$(id)?.value,number=id=>Number(value(id));
  if($('wet-reagent'))$('wet-reagent').onchange=e=>{wetStock=e.target.value;renderWetLibrary();renderWetInspector();};
  if($('wet-form'))$('wet-form').onchange=e=>{$('wet-solution-fields').hidden=e.target.value==='solid';$('wet-solid-fields').hidden=e.target.value!=='solid';};
  if($('wet-submit-reagent'))$('wet-submit-reagent').onclick=()=>requestWet('add_reagent',{target:value('wet-target'),stock:value('wet-reagent'),volume:value('wet-form')==='solution'?number('wet-volume'):0,concentration:number('wet-concentration'),grams:value('wet-form')==='solid'?number('wet-grams'):0});
  if($('wet-add-indicator'))$('wet-add-indicator').onclick=()=>requestWet('indicator',{target:value('wet-target'),indicator:value('wet-indicator')});
  if($('wet-technique'))$('wet-technique').onchange=e=>{wetTechnique=e.target.value;$('wet-titrate-count').hidden=e.target.value!=='titrate';$('wet-submit-transfer').textContent={transfer:'Transfer liquid',filter:'Filter sample',titrate:'Run titration'}[e.target.value];};
  if($('wet-submit-transfer'))$('wet-submit-transfer').onclick=()=>requestWet(value('wet-technique'),{source:value('wet-source'),target:value('wet-target'),volume:number('wet-volume'),count:number('wet-count')||1,include_solid:$('wet-suspend').checked});
  if($('wet-instrument')){
    const update=()=>{const voltage=wetObject(value('wet-instrument'))?.kind==='voltmeter';$('wet-voltage-options').hidden=!voltage;$('wet-normal-measure').hidden=voltage;$('wet-spectrum').hidden=voltage;};
    $('wet-instrument').onchange=update;update();
    $('wet-submit-measure').onclick=()=>wetObject(value('wet-instrument'))?.kind==='voltmeter'?requestWet('voltage',{instrument:value('wet-instrument'),negative:value('wet-negative'),positive:value('wet-positive'),negative_electrode:value('wet-negative-electrode'),positive_electrode:value('wet-positive-electrode')}):requestWet('measure',{target:value('wet-target'),instrument:value('wet-instrument'),wavelength:number('wet-wavelength'),path:number('wet-path')});
  }
  if($('wet-spectrum'))$('wet-spectrum').onclick=async()=>{if(wetBusy)return;try{const response=await lexpoApi('/api/laboratory/spectrum',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:wetState(),target:value('wet-target'),path:number('wet-path')})});const out=await response.json();if(!response.ok)throw Error(out.error);wetSpectrum=out.samples;wetPlot='spectrum';setView('labdata');}catch(e){notify(e.message,true);}};
  if($('wet-export'))$('wet-export').onclick=exportWetCSV;
  if($('wet-process'))$('wet-process').onchange=e=>{$('wet-process-power').hidden=e.target.value!=='heat';$('wet-process-duration').hidden=e.target.value==='collect_gas';$('wet-gas-collector').hidden=e.target.value!=='collect_gas';};
  if($('wet-submit-process'))$('wet-submit-process').onclick=()=>{const op=value('wet-process');if(op==='collect_gas')requestWet(op,{source:value('wet-target'),target:value('wet-gas-target')||null});else requestWet(op,{target:value('wet-target'),duration:number('wet-duration'),power:number('wet-power')});};
  if($('wet-empty'))$('wet-empty').onclick=()=>requestWet('clear',{target:value('wet-target')});
  if($('wet-custom-create'))$('wet-custom-create').onclick=()=>requestWet('add_custom',{name:value('wet-custom-name'),formula:value('wet-custom-formula'),mass:number('wet-custom-mass'),concentration:number('wet-custom-conc'),density:number('wet-custom-density'),epsilon:number('wet-custom-epsilon'),peak:number('wet-custom-peak'),bandwidth:number('wet-custom-width'),color:value('wet-custom-color')});
  if($('wet-submit-custom'))$('wet-submit-custom').onclick=()=>{try{const parse=text=>Object.fromEntries(text.trim().split('\n').filter(Boolean).map(line=>{const [key,raw]=line.split(':');if(!key||!raw)throw Error('Use one chemical ID and coefficient per line');return [key.trim(),Number(raw)];}));requestWet('custom_reaction',{target:value('wet-target'),reactants:parse(value('wet-reactants')),products:parse(value('wet-products')),conversion:number('wet-conversion'),heat:number('wet-enthalpy')});}catch(error){notify(error.message,true);}};
}

function exportWetCSV(){
  const state=wetState();if(!state)return;const rows=[['Time (s)','Sample','Instrument','Quantity','Value','Unit'],...state.measurements.map(m=>[m.time,m.sample,m.instrument,m.quantity,m.value,m.unit])];if(state.titration.length){rows.push([]);rows.push(['Titrant volume (mL)','pH'],...state.titration);}if(wetSpectrum){rows.push([]);rows.push(['Wavelength (nm)','Absorbance'],...wetSpectrum);}const csv=rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='lexpo-lab-measurements.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}

function renderWetMetrics(){const s=wetSample(),state=wetState();$('results').innerHTML=s?metric('Sample pH',format(s.ph,3))+metric('Temperature',format(s.temperature,2),'°C')+metric('Volume',format(s.volume,2),'mL')+metric('Precipitate',format(s.solid_mass,4),'g'):metric('Equipment',state?.equipment?.length||0)+metric('Measurements',state?.measurements?.length||0)+metric('Lab time',format(state?.time||0,2),'s');$('play').textContent='Run action';$('play-data').textContent=`${format(state?.time||0,1)} s · ${state?.measurements?.length||0} saved measurements`;$('stop').textContent='↶';$('stop').title='Undo last operation';}
function runWetAction(){const run=$('wet-action-form')?.querySelector('.wet-run');if(run)run.click();else notify('Select an experiment action.');}

function setWetView(){const controls=$('view-tabs');controls.hidden=false;controls.querySelector('[data-view="2d"]').textContent='Bench';controls.querySelector('[data-view="3d"]').textContent='3D';controls.querySelector('[data-view="3d"]').hidden=false;controls.querySelector('[data-view="labdata"]').hidden=false;for(const key of ['eyebox','observer'])controls.querySelector(`[data-view="${key}"]`).hidden=true;$('view-caption').textContent=view==='labdata'?'Lab notebook':view==='3d'?'3D bench layout':'Laboratory bench';$('view-hint').textContent=view==='2d'?'Drag equipment to arrange the bench · Select to interact':view==='3d'?'Drag to orbit · Scroll to zoom':'Measured experiment data';$('wet-plot-controls').hidden=view!=='labdata';$('wet-plot-controls').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.wetPlot===wetPlot));draw();}

function equipmentPath(kind){
  switch(kind){
    case 'flask':return new Path2D('M-13 -50 L13 -50 L13 -18 L40 35 Q45 47 30 49 L-30 49 Q-45 47 -40 35 L-13 -18 Z');
    case 'volumetric':return new Path2D('M-8 -55 L8 -55 L8 -5 C50 17 43 51 0 54 C-43 51 -50 17 -8 -5 Z');
    case 'test_tube':return new Path2D('M-13 -54 L13 -54 L13 39 Q13 55 0 55 Q-13 55 -13 39 Z');
    case 'cylinder':return new Path2D('M-16 -56 L16 -56 L16 52 L-16 52 Z');
    case 'burette':return new Path2D('M-11 -62 L11 -62 L11 40 L3 46 L3 57 L-3 57 L-3 46 L-11 40 Z');
    case 'pipette':return new Path2D('M-4 -55 L4 -55 L4 -20 Q16 -5 9 13 L3 28 L2 53 L-2 53 L-3 28 L-9 13 Q-16 -5 -4 -20 Z');
    case 'cuvette':return new Path2D('M-15 -35 L15 -35 L15 35 L-15 35 Z');
    case 'vial':return new Path2D('M-12 -43 L12 -43 L12 -30 Q24 -25 24 -13 L24 35 Q24 43 15 43 L-15 43 Q-24 43 -24 35 L-24 -13 Q-24 -25 -12 -30 Z');
    case 'dish':return new Path2D('M-48 -9 L48 -9 Q36 24 0 24 Q-36 24 -48 -9 Z');
    case 'wash_bottle':return new Path2D('M-13 -46 L13 -46 L13 -33 Q30 -23 30 -10 L30 43 L-30 43 L-30 -10 Q-30 -23 -13 -33 Z');
    case 'gas_syringe':return new Path2D('M-55 -15 L49 -15 L49 15 L-55 15 Z');
    case 'calorimeter':return new Path2D('M-35 -40 L35 -40 L31 45 L-31 45 Z');
    default:return new Path2D('M-34 -43 L34 -43 L30 42 Q30 47 25 47 L-25 47 Q-30 47 -30 42 Z');
  }
}
function liquidBounds(kind){if(kind==='dish')return [-10,24];if(kind==='cuvette')return[-35,35];if(kind==='burette')return[-62,40];if(kind==='pipette')return[-55,35];if(kind==='gas_syringe')return[-15,15];return[-48,47];}
function drawGlass(item,sample,active){
  const kind=item.kind,path=equipmentPath(kind),[top,bottom]=liquidBounds(kind),fraction=Math.max(0,Math.min(1,item.volume/Math.max(item.capacity,.1)));
  ctx.fillStyle='#192d3560';ctx.fill(path);ctx.save();ctx.clip(path);
  if(fraction>0){const y=bottom-(bottom-top)*fraction;const color=sample?.color||'#8bc7df';const gradient=ctx.createLinearGradient(-40,0,40,0);gradient.addColorStop(0,color+'66');gradient.addColorStop(.5,color+'aa');gradient.addColorStop(1,color+'55');ctx.fillStyle=gradient;ctx.fillRect(-70,y,140,bottom-y+5);ctx.strokeStyle=color;ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(-55,y);ctx.quadraticCurveTo(0,y+3,55,y);ctx.stroke();}
  if(sample?.solid_mass>1e-8){const fill=sample.solids[0]?.color||'#eee';ctx.fillStyle=fill;const hs=Math.max(4,Math.min(18,Math.sqrt(sample.solid_mass)*14));ctx.fillRect(-65,bottom-hs,130,hs);for(let i=0;i<18;i++){const x=-28+(i*31%56),y=bottom-2-(i*17%Math.max(2,hs));circle(x,y,1.9,fill);}}
  if(sample?.gas_moles&&kind!=='gas_syringe'){for(let i=0;i<9;i++)circle(-21+(i*17)%42,bottom-10-(i*11)%45,2.2,'#bfe8eb22','#bfe8eb80');}
  ctx.restore();ctx.strokeStyle=active?'#a5ebca':'#90b4c5';ctx.lineWidth=active?2:1.5;ctx.stroke(path);
  if(['beaker','flask','cylinder','burette','volumetric','test_tube','pipette','vial','wash_bottle'].includes(kind)){const rim=kind==='beaker'?34:kind==='flask'?13:kind==='volumetric'?8:kind==='burette'?11:kind==='pipette'?4:kind==='cylinder'?16:kind==='test_tube'?13:12;const rt=kind==='beaker'?-43:kind==='flask'?-50:kind==='volumetric'?-55:kind==='burette'?-62:kind==='pipette'?-55:kind==='cylinder'?-56:kind==='test_tube'?-54:kind==='wash_bottle'?-46:-43;ctx.beginPath();ctx.ellipse(0,rt,rim,3.5,0,0,2*Math.PI);ctx.strokeStyle=active?'#c4f3d8':'#91b4c3';ctx.stroke();}
  if(['beaker','cylinder','burette','pipette','volumetric'].includes(kind)){const x=kind==='beaker'?24:kind==='cylinder'?11:kind==='burette'?6:kind==='pipette'?2:8;for(let i=1;i<=5;i++){const y=bottom-(bottom-top)*i/6;line([x-5,y],[x+3,y],'#607f8e',.8);}}
  if(kind==='burette'){line([-23,49],[23,49],'#cbd4d8',2);circle(0,49,3,'#79ceae');}
  if(kind==='cylinder'){line([-27,52],[27,52],'#93acb7',3);}
  if(kind==='gas_syringe'){const gasFraction=Math.min(1,(sample?.gas_volume||0)/item.capacity);const piston=-45+gasFraction*87;ctx.fillStyle='#78b9d059';ctx.fillRect(-49,-13,Math.max(0,piston+49),26);line([piston,-13],[piston,13],'#b3d2da',3);line([piston,0],[65,0],'#9babb5',2);line([65,-12],[65,12],'#9babb5',3);}
}
function drawInstrument(item,active){
  const edge=active?'#a5ebca':'#728b9a',fill='#1c2933';
  if(item.kind.endsWith('_electrode')){const metal=item.kind.replace('_electrode','');ctx.fillStyle={zinc:'#a5b2b6',copper:'#ba774e',silver:'#c1c8ca',magnesium:'#9a9ea4'}[metal];ctx.strokeStyle=edge;ctx.beginPath();ctx.roundRect(-8,-42,16,84,3);ctx.fill();ctx.stroke();line([0,-42],[0,-58],'#e6b26a',2);return;}
  if(item.kind==='salt_bridge'){ctx.beginPath();ctx.moveTo(-34,30);ctx.lineTo(-34,-18);ctx.quadraticCurveTo(-34,-40,0,-40);ctx.quadraticCurveTo(34,-40,34,-18);ctx.lineTo(34,30);ctx.strokeStyle=edge;ctx.lineWidth=14;ctx.stroke();ctx.strokeStyle='#cad9da';ctx.lineWidth=6;ctx.stroke();return;}
  if(['balance','hotplate','stirrer'].includes(item.kind)){ctx.fillStyle=fill;ctx.strokeStyle=edge;ctx.lineWidth=1.6;ctx.beginPath();ctx.roundRect(-48,-20,96,41,6);ctx.fill();ctx.stroke();ctx.beginPath();ctx.ellipse(0,-19,38,10,0,0,Math.PI*2);ctx.fillStyle=item.kind==='hotplate'?'#66423d':'#5c7480';ctx.fill();ctx.stroke();if(item.kind==='balance'){ctx.fillStyle='#122a24';ctx.fillRect(-28,1,57,11);label('0.000 g',0,10,'#a8efbd',9);}else{circle(29,7,7,'#354752',edge);line([29,7],[33,2],'#cbe8d8');}return;}
  if(item.kind==='funnel'){poly([[-42,-35],[42,-35],[8,11],[8,41],[-8,41],[-8,11]],edge,'#203b4666',1.5);line([-38,-30],[38,-30],'#93bccc',1);line([-27,-13],[27,-13],'#e0dfdb',2);return;}
  if(item.kind==='thermometer'){line([0,-53],[0,44],edge,9);line([0,-48],[0,34],'#1a2b33',5);line([0,-2],[0,38],'#f07571',4);circle(0,43,9,'#f07571',edge);for(let i=-42;i<=29;i+=14)line([7,i],[16,i],'#809aab',1);return;}
  if(item.kind==='timer'){circle(0,0,39,'#17262f',edge);circle(0,0,32,'#0a1016','#3e5764');line([0,0],[0,-22],'#91dec0',2);line([0,0],[15,12],'#91dec0',1);ctx.fillStyle='#435564';ctx.fillRect(-8,-48,16,7);return;}
  ctx.fillStyle=fill;ctx.strokeStyle=edge;ctx.lineWidth=1.7;ctx.beginPath();ctx.roundRect(-40,-43,80,78,6);ctx.fill();ctx.stroke();ctx.fillStyle='#0b1717';ctx.fillRect(-30,-28,60,29);label({ph_meter:'pH',conductivity:'mS/cm',spectrometer:'Abs.',voltmeter:'V'}[item.kind]||'—',0,-10,'#96ecb4',16);if(item.kind==='spectrometer'){ctx.fillStyle='#7c9aa9';ctx.fillRect(-19,8,38,13);ctx.fillStyle='#14242d';ctx.fillRect(-6,10,12,8);}else{circle(-16,16,5,'#3b4e5b');circle(0,16,5,'#3b4e5b');circle(16,16,5,'#3b4e5b');line([28,28],[45,47],'#8eadbd',1.5);line([45,47],[45,63],'#8eadbd',3);}
}

function drawWetBench(){
  const state=wetState();if(!state){label('Preparing laboratory…',width/2,height/2,'#b0c4cc',14);return;}
  if(showGrid){for(let x=-600;x<=600;x+=100)line(projectPoint(x,-330),projectPoint(x,330),'#17242b');for(let y=-330;y<=330;y+=80)line(projectPoint(-600,y),projectPoint(600,y),'#17242b');}
  const corners=[projectPoint(-530,-255),projectPoint(530,-255),projectPoint(530,255),projectPoint(-530,255)];poly(corners,'#3c515e','#0c151c99',1.7);
  const visible=wetEquipment().map(item=>({item,p:projectPoint(item.x,item.y)})).sort((a,b)=>view==='3d'?a.p[1]-b.p[1]:a.item.id-b.item.id);
  for(const {item,p} of visible){const sample=wetSample(item.id),active=item.id===wetSelected,scale=Math.max(.55,Math.min(1.6,screenScale()*1.1));ctx.save();ctx.translate(p[0],p[1]);ctx.scale(scale,scale);ctx.beginPath();ctx.ellipse(0,54,48,10,0,0,2*Math.PI);ctx.fillStyle='#0009';ctx.fill();if(glassKinds.has(item.kind))drawGlass(item,sample,active);else drawInstrument(item,active);if(active){ctx.setLineDash([3,4]);ctx.strokeStyle='#68c2a3';ctx.strokeRect(-57,-68,114,138);ctx.setLineDash([]);}ctx.restore();label(item.name,p[0],p[1]+scale*76,active?'#d5f4e0':'#b1c5ce',12);if(sample&&sample.volume>0)label(`${format(sample.volume,1)} mL · pH ${format(sample.ph,2)}`,p[0],p[1]+scale*91,'#7e9da6',10);else if(sample?.gas_moles)label(`${format(sample.gas_volume,1)} mL gas`,p[0],p[1]+scale*91,'#93c8d7',10);}
}

function drawWetData(){
  const state=wetState();if(!state)return;
  if(wetPlot==='spectrum'&&wetSpectrum){chartPlot([{name:'Absorption',color:'#a0d9ed',points:wetSpectrum}],'Wavelength (nm)','Absorbance (AU)');return;}
  if(wetPlot==='titration'&&state.titration.length>1){chartPlot([{name:'Titration',color:'#9ee4c4',points:state.titration}],'Titrant volume (mL)','pH');return;}
  if(wetPlot==='measurements'&&state.measurements.length){const quantity=state.measurements.at(-1).quantity,series=state.measurements.filter(m=>m.quantity===quantity).map((m,i)=>[i+1,m.value]);chartPlot([{name:quantity,color:'#a4e1c0',points:series}],'Measurement number',quantity+' ('+state.measurements.at(-1).unit+')');return;}
  const lines=state.log.slice(-12);label('Experiment notebook',width/2,58,'#ccdfe8',15);lines.forEach((entry,i)=>{const y=100+i*30;label(`${format(entry.time,2)} s`,30,y,'#7d9aa7',11,'left');label(entry.text,118,y,'#c2d3da',11,'left');});if(!lines.length)label('No operations recorded yet.',width/2,height/2,'#a9b7bf',13);
}
function drawWetLab(){if(view==='labdata')drawWetData();else drawWetBench();}
function wetHitTest(clientX,clientY){const rect=canvas.getBoundingClientRect(),p=[clientX-rect.left,clientY-rect.top];const scale=Math.max(.55,Math.min(1.6,screenScale()*1.1));return [...wetEquipment()].reverse().find(e=>{const q=projectPoint(e.x,e.y);return Math.abs(p[0]-q[0])<=55*scale&&Math.abs(p[1]-q[1])<=75*scale;});}
function initWetLab(){const controls=$('wet-plot-controls');controls.onclick=e=>{const b=e.target.closest('[data-wet-plot]');if(b){wetPlot=b.dataset.wetPlot;controls.querySelectorAll('button').forEach(c=>c.classList.toggle('active',c===b));draw();}};}
