'use strict';

let phetCatalog=[],phetAvailable=new Set(),phetSearch='',phetCategory='all',phetFrame=null,phetCurrent=null,phetPending=null;
const phetKinds={html5:'HTML5', 'java-online':'Java (browser player)',java:'Java download',flash:'Legacy Flash'};
function phetState(){if(!project.phet)project.phet={id:'bending-light'};return project.phet;}
function currentPhet(){return phetCatalog.find(x=>x.id===phetState().id);}
function hidePhet(){const el=$('phet-content');if(el)el.hidden=true;}
function phetContent(){let el=$('phet-content');if(!el){el=document.createElement('div');el.id='phet-content';el.className='phet-content';$('viewport').appendChild(el);}el.hidden=false;return el;}
async function loadPhetCatalog(){const response=await lexpoApi('/api/phet');if(!response.ok)throw Error('Restart Lexpo to load the simulation library.');const data=await response.json();phetCatalog=data.simulations;phetAvailable=new Set(data.available);if(!currentPhet())phetState().id=phetCatalog[0]?.id;}
function renderPhetLibrary(){
  $('presets').parentElement.hidden=true;const library=$('library');if(!phetCatalog.length){library.innerHTML='<p class="empty">Loading simulations…</p>';return;}
  const categories=[...new Set(phetCatalog.flatMap(s=>s.categories))].sort();library.innerHTML=`<div class="lab-browser"><input id="phet-search" type="search" placeholder="Find a simulation" value="${escape(phetSearch)}" aria-label="Search PhET simulations"><select id="phet-category" aria-label="Filter by subject"><option value="all">All subjects (${phetCatalog.length})</option><option value="offline" ${phetCategory==='offline'?'selected':''}>${lexpoBrowser?'Hosted files':'Downloaded'} (${phetAvailable.size})</option>${categories.map(c=>`<option value="${escape(c)}" ${phetCategory===c?'selected':''}>${escape(c)}</option>`).join('')}</select><div id="phet-list"></div></div>`;
  $('phet-search').oninput=e=>{phetSearch=e.target.value;renderPhetList();};$('phet-category').onchange=e=>{phetCategory=e.target.value;renderPhetList();};renderPhetList();
}
function renderPhetList(){
  const q=phetSearch.trim().toLowerCase();const items=phetCatalog.filter(s=>(phetCategory==='all'||(phetCategory==='offline'?phetAvailable.has(s.id):s.categories.includes(phetCategory)))&&(!q||`${s.title} ${s.categories.join(' ')}`.toLowerCase().includes(q)));$('phet-list').innerHTML=items.map(s=>`<button class="lab-item ${phetState().id===s.id?'active':''}" data-phet="${escape(s.id)}">${escape(s.title)}${s.kind!=='html5'?' <span class="legacy-kind">'+escape(s.kind==='flash'?'Flash':'Java')+'</span>':''}</button>`).join('')||'<p class="help-text">No matching simulations.</p>';
  $('phet-list').onclick=e=>{const button=e.target.closest('[data-phet]');if(button){phetState().id=button.dataset.phet;renderPhetList();renderPhetInspector();runPhet();}};
}
function renderPhetInspector(){
  const sim=currentPhet();$('inspector-count').textContent='';$('environment').innerHTML='';if(!sim){$('inspector').innerHTML='';return;}$('workspace-name').textContent=sim.title;
  const cached=phetAvailable.has(sim.id);$('inspector').innerHTML=`<div class="inspector-content"><div class="lab-model">${phetKinds[sim.kind]}</div><p class="help-text">${escape(sim.categories.join(' · '))}</p><button class="field-button" id="cache-phet" ${cached?'disabled':''}>${cached?(lexpoBrowser?'Available from Lexpo':'Downloaded for offline use'):(lexpoBrowser?'Get simulation':'Download for offline use')}</button>${['java','java-online'].includes(sim.kind)?'<button class="field-button" id="java-launch">'+(lexpoBrowser?'Download Java simulation':'Launch Java locally')+'</button>':''}<button class="field-button" id="open-phet">Open on PhET website</button>${sim.kind==='java'||sim.kind==='java-online'?`<a class="phet-link" href="${escape(sim.download)}" target="_blank" rel="noopener">Download original Java simulation</a>`:''}<div class="lab-detail"><p>PhET Interactive Simulations, University of Colorado Boulder.</p><a class="phet-link" href="https://phet.colorado.edu" target="_blank" rel="noopener">phet.colorado.edu</a><p><a class="phet-link" href="https://phet.colorado.edu/en/licensing/" target="_blank" rel="noopener">License and terms</a></p></div></div>`;
  $('open-phet').onclick=()=>window.open(sim.page,'_blank','noopener');if($('cache-phet')&&!cached)$('cache-phet').onclick=()=>cachePhet(sim);if($('java-launch'))$('java-launch').onclick=()=>launchPhetJava(sim);
}
async function cachePhet(sim){
  if(phetAvailable.has(sim.id))return;const button=$('cache-phet');if(button){button.disabled=true;button.textContent='Downloading…';}
  try{const response=await lexpoApi('/api/phet/download',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:sim.id})});const data=await response.json();if(!response.ok)throw Error(data.error||'Download failed');phetAvailable.add(sim.id);if(project.mode==='phet'&&currentPhet()?.id===sim.id){renderPhetInspector();renderPhetLibrary();runPhet(true);}notify('Simulation downloaded.');}catch(error){notify(error.message,true);if(project.mode==='phet')renderPhetInspector();}
}
function runPhet(force=false,online=false){
  const sim=currentPhet();if(!sim)return;const el=phetContent();const cached=phetAvailable.has(sim.id);const url=sim.kind==='flash'&&cached?lexpoAsset(`phet-flash.html?id=${sim.id}`):sim.kind==='html5'&&cached?lexpoAsset(`phet-cache/${sim.id}.html`):sim.run;
  $('workspace-name').textContent=sim.title;$('simulation-state').textContent='';$('status').textContent='';
  if(sim.kind==='java'||(sim.kind==='java-online'&&!online)||(sim.kind==='flash'&&!cached)){
    phetCurrent=null;phetFrame=null;
    if(sim.kind==='flash'){
      el.innerHTML='<p>Download this original Flash simulation to use it in the local emulator.</p><button class="field-button" id="center-download">Download Flash simulation</button>';
      $('center-download').onclick=()=>cachePhet(sim);
    }else{
      el.innerHTML=`<p>${lexpoBrowser?'Download the Java simulation and open it using the Java runtime on your computer.':cached?'The original Java simulation is stored on your computer.':'Download and start the original simulation using the installed Java runtime.'}</p><button class="field-button" id="center-java">${lexpoBrowser?'Download Java simulation':'Launch Java simulation'}</button>${sim.kind==='java-online'?'<button class="field-button" id="center-online">Use browser player</button>':''}`;
      $('center-java').onclick=()=>launchPhetJava(sim);if($('center-online'))$('center-online').onclick=()=>runPhet(true,true);
    }
    return;
  }
  if(!force&&phetFrame&&phetCurrent===url&&el.contains(phetFrame))return;
  el.replaceChildren();phetFrame=document.createElement('iframe');phetFrame.title=sim.title;phetFrame.referrerPolicy='no-referrer';phetFrame.allow='fullscreen; autoplay';phetFrame.allowFullscreen=true;
  if(sim.kind==='html5'&&cached)phetFrame.sandbox='allow-scripts allow-pointer-lock allow-popups allow-downloads';
  phetFrame.src=url;el.appendChild(phetFrame);phetCurrent=url;
}
async function simulatePhet(){
  try{if(!phetCatalog.length){await loadPhetCatalog();if(project.mode!=='phet')return;renderPhetLibrary();renderPhetInspector();}else{const response=await lexpoApi('/api/phet');if(response.ok){const data=await response.json();phetAvailable=new Set(data.available);if(project.mode==='phet')renderPhetInspector();}}if(project.mode==='phet')runPhet();}catch(error){if(project.mode==='phet')phetContent().innerHTML=`<p>${escape(error.message)}</p>`;}
}
function renderPhetMetrics(){$('results').innerHTML='';$('play').textContent='Open simulation';$('play-data').textContent='';}
async function launchPhetJava(sim){
  if(lexpoBrowser){const link=document.createElement('a');link.href=phetAvailable.has(sim.id)?lexpoAsset(`phet-cache/${sim.id}.jar`):sim.download;link.download=sim.id+'.jar';link.click();notify('Open the downloaded JAR with Java on your computer.');return;}
  const button=$('java-launch');if(button){button.disabled=true;button.textContent='Launching…';}
  try{const response=await lexpoApi('/api/phet/launch-java',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:sim.id})});const data=await response.json();if(!response.ok)throw Error(data.error||'Java launch failed');notify('Java simulation launched.');}catch(error){notify(error.message,true);}finally{if(project.mode==='phet')renderPhetInspector();}
}
function resetPhet(){if(phetFrame&&phetContent().contains(phetFrame))runPhet(true);}
