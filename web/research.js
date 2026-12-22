'use strict';

const researchParameters={
  x:['Position X (mm)',-2000,2000,6],y:['Position Y (mm)',-2000,2000,3],angle:['Rotation (°)',-360,360,10],
  width:['Width (mm)',.05,800,5],height:['Height (mm)',.05,800,5],leftSag:['Left sag (mm)',-400,400,10],rightSag:['Right sag (mm)',-400,400,10],
  wavelength:['Wavelength (nm)',380,780,40],rays:['Ray count',1,120,10],spread:['Spread (°)',0,180,5],intensity:['Source power',0,1,.2],polarization:['Polarization (°)',0,180,45],
  index:['Refractive index',1,5,.1],dispersion:['Dispersion',0,1,.01],loss:['Surface loss',0,1,.05],coating:['Residual reflectance scale',0,1,.2],absorption:['Bulk absorption (mm⁻¹)',0,1,.01],filmIndex:['Coating layer index',1,5,.15],filmThickness:['Coating thickness (nm)',0,5000,130],
  reflectance:['Reflectance',0,1,.2],coupling:['Extraction fraction',0,1,.2],leakage:['Opposite leakage',0,1,.005],deflection:['Ray deflection (°)',-180,180,10],
  gap:['Opening (mm)',0,800,5],center:['Filter center (nm)',380,780,40],bandwidth:['Filter FWHM (nm)',1,400,20],lines:['Grating density (lines/mm)',100,2500,200],
  axis:['Polarization axis (°)',0,180,45],rotation:['Polarization rotation (°)',-180,180,45],transmission:['Power transmission',0,1,.2],cone:['Pass cone (°)',0,90,10],outside:['Stopband transmission',0,1,.1],
  focal:['Focal length (mm)',-2000,2000,20],acceptance:['Detector acceptance (°)',0,90,10],ambient:['Ambient index',1,2.5,.05],bounces:['Max interactions',1,64,5],minPower:['Ray power cutoff',1e-10,.01,1e-5]
};
const researchFields={source:['x','y','angle','height','wavelength','rays','spread','intensity','polarization'],screen:['x','y','angle','width','height','acceptance'],aperture:['x','y','angle','width','height','gap'],baffle:['x','y','angle','width','height'],mirror:['x','y','angle','width','height','loss'],curved:['x','y','angle','height','leftSag','loss'],beamsplitter:['x','y','angle','height','reflectance','loss'],filter:['x','y','angle','height','center','bandwidth','loss'],polarizer:['x','y','angle','height','axis','loss'],grating:['x','y','angle','height','lines','loss'],coupler:['x','y','angle','height','coupling','deflection','leakage','loss'],angular:['x','y','angle','height','cone','outside','loss'],rotator:['x','y','angle','height','rotation','loss'],attenuator:['x','y','angle','height','transmission','loss'],pbs:['x','y','angle','height','axis','loss'],thinlens:['x','y','angle','height','focal','loss']};
const researchMetrics={fraction:['Received power (%)',measurement=>measurement.fraction*100],power:['Received power (relative units)',measurement=>measurement.power],rms:['RMS spot width (mm)',measurement=>measurement.hits?measurement.rms:null],meanAngle:['Mean incidence (°)',measurement=>measurement.hits?measurement.meanAngle:null],angleRms:['Angular RMS (°)',measurement=>measurement.hits?measurement.angleRms:null],hits:['Number of ray hits',measurement=>measurement.hits]};
let researchRunning=false,researchCancelled=false,researchRun=null;

function researchTargets(scene=project){
  const items=[];
  for(const o of scene.objects){
    const material=['index','dispersion','loss','coating','absorption','filmIndex','filmThickness'];
    let keys=researchFields[o.kind];
    if(!keys){
      keys=['x','y','angle'];
      if(o.kind!=='polygon'||o.shape?.enabled)keys.push('width','height');
      if(['convex','concave','custom'].includes(o.kind))keys.push('leftSag','rightSag');
      keys.push(...material);
    }
    for(const key of keys){const spec=researchParameters[key];if(spec&&Number.isFinite(o[key]))items.push({id:`object.${o.id}.${key}`,name:o.name,key,object:o.id,label:spec[0],min:spec[1],max:spec[2],span:spec[3],value:o[key]});}
  }
  for(const key of ['ambient','bounces','minPower']){const spec=researchParameters[key];if(Number.isFinite(scene.optics[key]))items.push({id:`optics.${key}`,name:'Environment',key,label:spec[0],min:spec[1],max:spec[2],span:spec[3],value:scene.optics[key]});}
  return items;
}

function researchDetectors(){return project.objects.filter(o=>o.kind==='screen');}
function researchSettings(){if(!project.research)project.research={runs:[]};if(!Array.isArray(project.research.runs))project.research.runs=[];return project.research;}
function researchOptions(items,selected){return items.map(o=>`<option value="${escape(o.id)}" ${String(o.id)===String(selected)?'selected':''}>${escape(o.name)}</option>`).join('');}
function researchCompact(d){return {fraction:d.fraction,power:d.power,rms:d.rms,meanAngle:d.meanAngle,angleRms:d.angleRms,hits:d.hits.length};}

function openResearch(){
  if(project.mode!=='optics')return;
  const settings=researchSettings(),targets=researchTargets(),detectors=researchDetectors(),selectedTarget=targets.find(t=>t.id===settings.target)||targets.find(t=>t.name==='Eye pupil'&&t.key==='x')||targets.find(t=>t.object===selected&&t.key==='x')||targets[0];
  const primary=detectors.find(d=>d.id===settings.primary)||detectors[0];
  const secondary=detectors.find(d=>d.id===settings.secondary)||detectors.find(d=>d.id!==primary?.id);
  const dialog=$('research-dialog');researchRun=settings.runs.at(-1)||null;
  const groups=[...new Set(targets.map(t=>t.name))];
  const options=groups.map(g=>`<optgroup label="${escape(g)}">${targets.filter(t=>t.name===g).map(t=>`<option value="${escape(t.id)}" ${t.id===selectedTarget?.id?'selected':''}>${escape(t.name+' · '+t.label)}</option>`).join('')}</optgroup>`).join('');
  dialog.innerHTML=`<div class="dialog-header"><h2>Optical research</h2><button id="research-close" class="icon-button" aria-label="Close research">×</button></div><div class="dialog-body research-body"><div class="research-layout"><div class="research-config"><p>Vary an instrument or environment parameter and measure the same detectors at each point. The current bench stays unchanged during the sweep.</p><div class="research-grid"><label class="research-wide">Variable<select id="research-target">${options||'<option value="">Add an optical element</option>'}</select></label><label>Start<input id="research-start" type="number" step="any"></label><label>End<input id="research-end" type="number" step="any"></label><label>Samples<input id="research-count" type="number" min="2" max="81" step="1" value="${Number(settings.count)||21}"></label><label>Plot measurement<select id="research-metric">${Object.entries(researchMetrics).map(([key,value])=>`<option value="${key}" ${key===(settings.metric||'fraction')?'selected':''}>${escape(value[0])}</option>`).join('')}</select></label><label>Primary detector<select id="research-primary">${researchOptions(detectors,primary?.id)||'<option value="">Add a detector</option>'}</select></label><label>Comparison detector<select id="research-secondary"><option value="">None</option>${researchOptions(detectors,secondary?.id)}</select></label></div><div class="research-controls"><button class="primary-button" id="research-run" ${!primary||!selectedTarget?'disabled':''}>Run sweep</button><button class="small-button" id="research-cancel" disabled>Cancel</button><button class="small-button" id="research-export" ${!researchRun?'disabled':''}>Export CSV</button></div><p id="research-status" role="status" class="research-status"></p><label id="research-history-label" ${settings.runs.length?'':'hidden'}>Saved sweeps<select id="research-history"></select></label></div><div class="research-results"><div id="research-output"></div><p class="help-text">Power readings are relative to emitted power in each detector’s chosen source channel. A zero measurement may be caused by the chosen ray sample, detector geometry, interaction limit or power cutoff.</p></div></div></div><div class="dialog-footer"><button class="small-button" id="research-done">Done</button></div>`;
  const configureRange=()=>{
    const t=targets.find(t=>t.id===$('research-target').value);if(!t)return;
    for(const key of ['research-start','research-end']){const input=$(key);input.min=t.min;input.max=t.max;}
    const saved=t.id===settings.target&&Number.isFinite(settings.start)&&Number.isFinite(settings.end);
    $('research-start').value=saved?settings.start:Math.max(t.min,t.value-t.span);
    $('research-end').value=saved?settings.end:Math.min(t.max,t.value+t.span);
  };
  configureRange();$('research-target').onchange=configureRange;updateResearchHistory(settings);$('research-history').onchange=()=>{researchRun=settings.runs[Number($('research-history').value)]||null;$('research-export').disabled=!researchRun;renderResearchRun();};
  $('research-metric').onchange=()=>{settings.metric=$('research-metric').value;renderResearchRun();};
  $('research-run').onclick=runResearchSweep;$('research-cancel').onclick=()=>{researchCancelled=true;$('research-status').textContent='Stopping after the current sample…';};
  $('research-export').onclick=exportResearch;
  $('research-close').onclick=$('research-done').onclick=()=>dialog.close();
  dialog.onclose=()=>{researchCancelled=true;};
  renderResearchRun();if(!dialog.open)dialog.showModal();
}

async function researchScene(base,target,value){
  const scene=structuredClone(base),object=target.object==null?scene.optics:scene.objects.find(o=>o.id===target.object);
  object[target.key]=['rays','bounces'].includes(target.key)?Math.round(value):value;
  if(scene.equations?.bindings)scene.equations.bindings=scene.equations.bindings.filter(b=>b.target!==target.id);
  if(scene.equations?.bindings?.length||scene.objects.some(o=>o.shape?.enabled)||scene.optics.field?.enabled){
    const response=await lexpoApi('/api/equations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project:scene})});
    const resolved=await response.json();if(!response.ok)throw Error(resolved.error);return resolved.project;
  }
  return scene;
}

async function runResearchSweep(){
  if(researchRunning)return;
  const target=researchTargets().find(t=>t.id===$('research-target').value),start=Number($('research-start').value),end=Number($('research-end').value),count=Number($('research-count').value);
  const primary=researchDetectors().find(o=>o.id===Number($('research-primary').value)),secondary=researchDetectors().find(o=>o.id===Number($('research-secondary').value));
  const status=$('research-status');
  if(!target||!primary||!Number.isFinite(start)||!Number.isFinite(end)||start<target.min||end>target.max||start>=end||!Number.isInteger(count)||count<2||count>81||secondary?.id===primary.id){status.textContent='Choose a valid increasing range, 2–81 samples, and distinct detectors.';return;}
  const owner=project,settings=researchSettings();Object.assign(settings,{target:target.id,start,end,count,primary:primary.id,secondary:secondary?.id||null,metric:$('research-metric').value});
  const base=structuredClone(project);delete base.research;
  const run={created:new Date().toISOString(),target:{id:target.id,name:target.name,label:target.label},primary:{id:primary.id,name:primary.name},secondary:secondary?{id:secondary.id,name:secondary.name}:null,setup:{objects:base.objects,optics:base.optics,equations:base.equations},rows:[]};
  researchRunning=true;researchCancelled=false;researchRun=run;$('research-run').disabled=true;$('research-cancel').disabled=false;$('research-export').disabled=true;
  try{
    for(let i=0;i<count;i++){
      if(researchCancelled||project!==owner)break;
      const v=start+(end-start)*i/(count-1),scene=await researchScene(base,target,v);
      const response=await lexpoApi('/api/optics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(opticalRequest(scene))});
      const result=await response.json();if(!response.ok)throw Error(result.error||'Ray tracing failed');
      if(project!==owner)break;
      const first=result.detectors?.find(d=>d.id===primary.id),second=result.detectors?.find(d=>d.id===secondary?.id);
      if(!first)throw Error('The detector is unavailable in this configuration.');
      run.rows.push({value:['rays','bounces'].includes(target.key)?Math.round(v):v,primary:researchCompact(first),secondary:second?researchCompact(second):null,truncated:!!result.truncated});
      if($('research-dialog').open){status.textContent=`Calculated ${i+1} of ${count} samples.`;renderResearchRun();}
    }
    if(project===owner&&run.rows.length){settings.runs.push(run);settings.runs=settings.runs.slice(-8);if($('research-dialog').open)updateResearchHistory(settings);}
    status.textContent=researchCancelled?'Sweep stopped. Completed samples are available.':`Sweep complete · ${run.rows.length} samples.`;
    if(run.rows.some(r=>r.truncated))status.textContent+=' Some samples reached the ray budget; reduce interactions or ray count.';
  }catch(error){status.textContent=error.message;}
  finally{researchRunning=false;if($('research-dialog').open){$('research-run').disabled=false;$('research-cancel').disabled=true;$('research-export').disabled=!run.rows.length;renderResearchRun();}}
}

function updateResearchHistory(settings){
  const select=$('research-history'),label=$('research-history-label');if(!select||!label)return;
  label.hidden=!settings.runs.length;select.innerHTML=settings.runs.map((r,i)=>`<option value="${i}" ${i===settings.runs.length-1?'selected':''}>${escape(r.target.name+' · '+r.target.label+' · '+new Date(r.created).toLocaleString())}</option>`).join('');
}
function applyResearchSample(index){
  const run=researchRun,row=run?.rows[index];if(researchRunning||!row||!run.setup)return;
  const setup=structuredClone(run.setup),parts=run.target.id.split('.');
  const target=parts[0]==='optics'?setup.optics:setup.objects.find(o=>o.id===Number(parts[1]));
  if(!target)return;target[parts.at(-1)]=row.value;
  if(setup.equations?.bindings)setup.equations.bindings=setup.equations.bindings.filter(b=>b.target!==run.target.id);
  project.objects=setup.objects;project.optics=setup.optics;project.equations=setup.equations;
  nextId=Math.max(0,...project.objects.map(o=>o.id))+1;selected=target.id??project.objects[0]?.id;
  $('research-dialog').close();resetDerived();fitOpticalBench();refresh();
  notify('Sweep sample applied to the optical bench.');
}
function researchValue(row,key,detector){const d=row[detector];return d?researchMetrics[key][1](d):null;}
function renderResearchRun(){
  const output=$('research-output');if(!output)return;const run=researchRun;if(!run?.rows?.length){output.innerHTML='<p class="help-text">Run a sweep to compare detector power and spot measurements.</p>';return;}
  const key=$('research-metric').value,unit=researchMetrics[key][0];
  const best=run.rows.reduce((a,b)=>b.primary.fraction>a.primary.fraction?b:a),least=run.secondary?run.rows.reduce((a,b)=>b.secondary.fraction<a.secondary.fraction?b:a):null;
  output.innerHTML=`<div class="research-summary"><div><span>Best primary collection</span><strong>${format(best.primary.fraction*100,4)}%</strong><small>${escape(run.target.label)} = ${format(best.value,5)}</small></div>${least?`<div><span>Lowest comparison collection</span><strong>${format(least.secondary.fraction*100,4)}%</strong><small>${escape(run.target.label)} = ${format(least.value,5)}</small></div>`:''}</div><canvas id="research-chart" width="700" height="260" aria-label="Detector sweep chart"></canvas><div class="research-legend"><span>● ${escape(run.primary.name)}</span>${run.secondary?`<span>● ${escape(run.secondary.name)}</span>`:''}</div><div class="research-table-wrap"><table class="research-table"><thead><tr><th>${escape(run.target.label)}</th><th>${escape(run.primary.name)}</th>${run.secondary?`<th>${escape(run.secondary.name)}</th><th>Primary / comparison (dB)</th>`:''}<th>Setup</th></tr></thead><tbody>${run.rows.map((row,i)=>`<tr><td>${format(row.value,5)}${row.truncated?' *':''}</td><td>${format(researchValue(row,key,'primary'),6)}</td>${run.secondary?`<td>${format(researchValue(row,key,'secondary'),6)}</td><td>${row.primary.power>0&&row.secondary.power>0?format(10*Math.log10(row.primary.power/row.secondary.power),3):'—'}</td>`:''}<td><button data-research-sample="${i}" class="small-button" ${researchRunning?'disabled':''}>Apply</button></td></tr>`).join('')}</tbody></table></div>`;
  output.querySelectorAll('[data-research-sample]').forEach(button=>button.onclick=()=>applyResearchSample(Number(button.dataset.researchSample)));
  const chart=$('research-chart'),c=chart.getContext('2d'),w=chart.width,h=chart.height,pad={l:62,r:18,t:25,b:43};c.fillStyle='#080808';c.fillRect(0,0,w,h);
  const series=[['primary','#a0e7ba'],...(run.secondary?[['secondary','#efb47b']]:[])],values=series.flatMap(([s])=>run.rows.map(row=>researchValue(row,key,s))).filter(Number.isFinite);
  if(!values.length)return;
  const xs=run.rows.map(r=>r.value),xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(0,...values),ymax=Math.max(...values,ymin+1e-12);
  const x=v=>pad.l+(v-xmin)/Math.max(xmax-xmin,1e-12)*(w-pad.l-pad.r),y=v=>h-pad.b-(v-ymin)/(ymax-ymin)*(h-pad.t-pad.b);
  c.font='11px Consolas';c.fillStyle='#aaa';c.textAlign='right';
  for(let i=0;i<=4;i++){const v=ymin+(ymax-ymin)*i/4,py=y(v);c.strokeStyle='#292929';c.beginPath();c.moveTo(pad.l,py);c.lineTo(w-pad.r,py);c.stroke();c.fillText(format(v,4),pad.l-7,py+4);}
  c.fillStyle='#bbb';c.textAlign='left';c.fillText(unit,pad.l,15);c.textAlign='center';
  for(let i=0;i<=4;i++){const v=xmin+(xmax-xmin)*i/4;c.fillText(format(v,4),x(v),h-pad.b+17);}c.fillText(run.target.label,w/2,h-7);
  for(const [name,color] of series){c.strokeStyle=color;c.fillStyle=color;c.lineWidth=2;c.beginPath();let started=false;for(const row of run.rows){const v=researchValue(row,key,name);if(!Number.isFinite(v)){started=false;continue;}if(started)c.lineTo(x(row.value),y(v));else{c.moveTo(x(row.value),y(v));started=true;}}c.stroke();for(const row of run.rows){const v=researchValue(row,key,name);if(Number.isFinite(v)){c.beginPath();c.arc(x(row.value),y(v),2,0,Math.PI*2);c.fill();}}}
}

function exportResearch(){
  if(!researchRun?.rows.length)return;const r=researchRun;
  const columns=['fraction','power','rms','meanAngle','angleRms','hits'];
  const rows=[[r.target.label,...columns.map(k=>r.primary.name+' '+k),...(r.secondary?columns.map(k=>r.secondary.name+' '+k):[]),'ray_budget_reached'],...r.rows.map(row=>[row.value,...columns.map(k=>row.primary[k]),...(r.secondary?columns.map(k=>row.secondary[k]):[]),row.truncated])];
  const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='lexpo-optical-sweep.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
