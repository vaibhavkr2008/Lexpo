'use strict';

const $ = id => document.getElementById(id);
const canvas = $('scene');
const ctx = canvas.getContext('2d');
const colors = { cyan: '#61e5c3', pink: '#df81c1', blue: '#72b9ff', yellow: '#f0bc75' };
const types = {
  source: ['Light source', '☼', 'EMIT'], convex: ['Convex lens', '◉', 'GLASS'],
  concave: ['Concave lens', ')( ', 'GLASS'], custom: ['Custom lens', '◇', 'GLASS'],
  prism: ['Prism', '△', 'GLASS'], slab: ['Glass slab', '▱', 'GLASS'],
  mirror: ['Mirror', '╱', 'REFLECT'], screen: ['Detector', '▥', 'STOP'],
  polygon: ['Custom polygon', '⬡', 'GLASS'], aperture: ['Aperture', '║', 'STOP'],
  beamsplitter: ['Beam splitter', '╳', 'SPLIT'], filter: ['Spectral filter', '▤', 'FILTER'], polarizer: ['Polarizer', '▥', 'POL'], grating: ['Grating', '▦', 'WAVE'], curved: ['Curved mirror', ')', 'REFLECT'], waveguide: ['Waveguide', '▱', 'TIR']
};
const titles = { wetlab: 'Chemistry laboratory', experiments: 'Experiments', phet: 'PhET simulations', optics: 'Optical bench', mechanics: 'Motion laboratory', chemistry: 'Reaction kinetics', math: 'Mathematical workspace' };
const defaults = {
  mechanics: { speed: 25, angle: 42, height: 2, mass: 0.5, gravity: 9.80665, density: 1.225, drag: .47, area: .012, wind: 0, duration: 12, restitution: .2 },
  chemistry: { reaction: 'bimolecular', a: 1, b: 1, c: 0, rate: .8, reverse: .1, temperature: 298.15, activation: 20, duration: 10 },
  math: { expression: 'v * x - 0.5 * g * x^2', variables: 'v = 24\ng = 9.80665', variable: 'x', start: 0, end: 5, at: 2 }
};
let nextId = 1;
function makeObject(kind, overrides = {}) {
  const basic = { id: nextId++, kind, name: types[kind][0], x: 0, y: 0, angle: 0, width: 44, height: 170, depth: 32, index: 1.52, dispersion: .018, loss: .01, leftSag: 25, rightSag: 25 };
  const variant = {
    source: { x: -390, height: 100, rays: 9, wavelength: 545, intensity: 1, spread: 0, spectrum: 'mono', polarization: -1 },
    concave: { width: 72, leftSag: -26, rightSag: -26 },
    prism: { width: 135, height: 145, angle: 30 }, slab: { width: 75, height: 165 },
    mirror: { width: 9, height: 145, angle: -35, loss: .04 },
    screen: { width: 8, height: 250, x: 340 }, aperture: { width: 9, height: 220, gap: 38 },
    polygon: { points: '-65,-65\n65,-65\n90,25\n0,75\n-70,30' },
    beamsplitter: {width:5,height:145,angle:45,reflectance:.5}, filter: {width:4,height:160,center:540,bandwidth:90}, polarizer: {width:4,height:160,axis:0}, grating:{width:4,height:140,lines:600}, curved:{width:8,height:180,leftSag:40,loss:.03}, waveguide:{width:320,height:35,index:1.5,loss:0}
  };
  return { ...basic, ...variant[kind], ...overrides };
}
function opticsPreset(name = 'focus') {
  const objects = {
    focus: () => [makeObject('source', { name: 'Parallel beam', height: 116, rays: 9 }), makeObject('convex', {name:'Biconvex lens', x:-75, width:18, height:190, leftSag:29,rightSag:29}), makeObject('screen', { x: 370 })],
    spectrum: () => [makeObject('source', {name:'White light', height:0, rays:1, spectrum:'white', x:-345}), makeObject('prism', { x: -50, y: 0, angle: 5, width: 150, height: 185, dispersion:.055 }), makeObject('screen', { x: 355, height:480 })],
    divergence: () => [makeObject('source', {height:115, rays:9}), makeObject('concave', { x:-80, height:185 }), makeObject('screen', { x:365, height:450 })],
    reflection: () => [makeObject('source', {x:-355,y:95,rays:5,height:30,angle:-10,wavelength:610}),makeObject('mirror',{x:-45,y:41,angle:45,height:185}),makeObject('screen',{x:-40,y:-220,angle:90,height:230})],
    splitting: () => [makeObject('source',{x:-350,height:40,rays:5}),makeObject('beamsplitter',{x:0,angle:45,height:160}),makeObject('screen',{x:350,height:250}),makeObject('screen',{x:0,y:-220,angle:90,height:220})],
    polarization: () => [makeObject('source',{x:-350,rays:7,height:80}),makeObject('polarizer',{x:-140,axis:0}),makeObject('polarizer',{x:100,axis:45}),makeObject('screen',{x:350})],
    grating: () => [makeObject('source',{x:-350,rays:1,height:0,spectrum:'white'}),makeObject('grating',{x:-50,lines:800}),makeObject('screen',{x:220,height:520})],
    waveguide: () => [makeObject('waveguide',{x:-40,width:560,height:60}),makeObject('source',{x:-300,y:0,angle:25,rays:1,height:0}),makeObject('screen',{x:345,height:250})],
    empty: () => []
  }[name] || (() => []);
  return objects();
}
let project = { version: 1, mode: 'optics', objects: opticsPreset(), optics: { ambient: 1.000293, bounces: 16 }, ...structuredClone(defaults) };
let selected = project.objects[1].id;
let view = '2d', zoom = 1, showGrid = true, yaw = -.39, pitch = .72;
let width = 1, height = 1, data = {}, requestId = 0, timer = null, time = 0, playing = false, lastFrame = 0, drag = null;
let toastTimer;
const escape = value => String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
function notify(message, error = false) { $('toast').textContent = message; $('toast').className = 'visible' + (error ? ' error' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').className = '', 3400); }
function format(n, digits = 2) { if (!Number.isFinite(n)) return '—'; return Math.abs(n) > 99999 || (n !== 0 && Math.abs(n) < .001) ? n.toExponential(2) : Number(n.toFixed(digits)).toString(); }
const section = text => `<div class="section-title">${escape(text)}</div>`;
const metric = (label, value, unit = '') => `<div class="metric"><div class="label">${label}</div><div class="value">${escape(value)}<span class="unit">${unit}</span></div></div>`;
function field(key, label, value, options = {}) {
  let input;
  const name = `data-field="${key}"`;
  if (options.choices) input = `<select ${name}>${options.choices.map(([v, text]) => `<option value="${escape(v)}" ${v === value ? 'selected' : ''}>${escape(text)}</option>`).join('')}</select>`;
  else if (options.textarea) input = `<textarea ${name} spellcheck="false">${escape(value ?? '')}</textarea>`;
  else if (options.text) input = `<input ${name} type="text" value="${escape(value ?? '')}">`;
  else input = `<input ${name} type="number" step="${options.step ?? 'any'}" ${options.min !== undefined ? `min="${options.min}"` : ''} ${options.max !== undefined ? `max="${options.max}"` : ''} value="${escape(value ?? '')}">`;
  return `<div class="field ${options.wide || options.textarea ? 'wide' : ''}"><label>${escape(label)}</label>${input}${options.unit ? `<span class="suffix">${escape(options.unit)}</span>` : ''}</div>`;
}
const num = (key, label, obj, min, max, step = 'any', unit = '') => field(key, label, obj[key], {min,max,step,unit});
function getSelected() { return project.objects.find(o => o.id === selected); }
function renderLibrary() {
  $('presets').parentElement.hidden = false;
  if (project.mode === 'wetlab') { renderWetLibrary(); return; }
  if (project.mode === 'experiments') { renderLabLibrary(); return; }
  if (project.mode === 'phet') { renderPhetLibrary(); return; }
  if (project.mode === 'optics') {
    $('library').innerHTML = `<div class="library-section">${starterGuide()}${section('Scene objects')}<div class="scene-list">${project.objects.map(o => `<button class="object-row ${selected === o.id ? 'active' : ''}" data-select="${o.id}"><span class="object-icon">${types[o.kind][1]}</span><span class="object-name">${escape(o.name)}</span><span class="object-tag">${types[o.kind][2]}</span></button>`).join('') || '<p class="help-text">Add an object to start a new experiment.</p>'}</div>${section('Add optical elements')}<div class="add-grid">${Object.entries(types).filter(([key])=>uiLevel==='advanced'||starterObjects.has(key)).map(([key, value]) => `<button class="add-button" data-add="${key}"><span>${value[1]}</span>${escape(value[0])}</button>`).join('')}</div></div>`;
    $('presets').innerHTML = `<div class="preset-list">${[['focus','Lens focusing'],['spectrum','Prism dispersion'],['divergence','Beam divergence'],['reflection','Mirror reflection'],['splitting','Beam splitter'],['polarization','Polarization'],['grating','Diffraction grating'],['waveguide','TIR waveguide'],['empty','Empty bench']].filter(([id])=>uiLevel==='advanced'||starterPresets.has(id)).map(([id,name])=>`<button class="preset" data-preset="${id}">${name}<span>↗</span></button>`).join('')}</div>`;
  } else {
    const info = { mechanics: ['Projectile dynamics', 'Configure initial velocity, gravity, mass, aerodynamic drag, wind and ground collisions.', [['earth','Earth · air resistance'],['vacuum','Vacuum trajectory'],['moon','Lunar gravity'],['wind','Strong crosswind']]], chemistry: ['Reaction kinetics', 'Explore concentration changes and the effect of temperature on reaction rates.', [['bimolecular','A + B → C'],['first','A → C'],['reversible','A ⇌ C']]], math: ['Formula workbench', 'Evaluate expressions with variables and constants, then plot them over a chosen domain.', [['kinematic','Projectile height'],['sine','Sine wave'],['lens','Thin-lens equation'],['decay','Exponential decay']]] }[project.mode];
    $('library').innerHTML = `<div class="library-section">${starterGuide()}${project.mode==='chemistry'?'<button class="field-button" id="open-wetlab">Return to chemistry bench</button>':''}${section('Experiment')}<div class="object-row active"><span class="object-icon">${project.mode === 'mechanics' ? '↗' : project.mode === 'chemistry' ? '⚗' : 'ƒ'}</span><span class="object-name">${info[0]}</span></div><p class="help-text">${info[1]}</p></div>`;
    $('presets').innerHTML = `<div class="preset-list">${info[2].map(([id,name])=>`<button class="preset" data-preset="${id}">${name}<span>↗</span></button>`).join('')}</div>`;
  }
}
function renderInspector() {
  const mode = project.mode;
  if(mode==='wetlab'){renderWetInspector();return;}
  if(mode==='experiments'){renderLabInspector();return;}
  if(mode==='phet'){renderPhetInspector();return;}
  $('inspector-count').textContent = mode === 'optics' ? `${project.objects.length} OBJECTS` : 'PARAMETERS';
  let content = '', header = '', env = '';
  if (mode === 'optics') {
    const o = getSelected();
    if (o) {
      header = `<div class="inspector-header"><span class="object-icon">${types[o.kind][1]}</span><div><strong>${escape(o.name)}</strong><small>${escape(types[o.kind][0])} · #${o.id}</small></div><button class="icon-button" id="delete-object" title="Delete selected object">×</button></div>`;
      content = section('Identification') + field('name','Name',o.name,{text:true,wide:true}) + section('Transform') + num('x','Position X',o,-2000,2000,1,'mm') + num('y','Position Y',o,-2000,2000,1,'mm') + num('angle','Rotation',o,-360,360,1,'°');
      if (o.kind === 'source') {
        content += section('Emission') + field('spectrum','Spectrum',o.spectrum,{choices:[['mono','Single λ'],['white','White light']]}) + num('wavelength','Wavelength',o,380,780,1,'nm') + num('rays','Ray count',o,1,40,1) + num('height','Beam width',o,0,600,1,'mm') + num('spread','Angular spread',o,0,180,1,'°') + num('intensity','Intensity',o,0,1,.05) + num('polarization','Polarization (−1 = none)',{polarization:o.polarization??-1},-1,180,1,'°');
      } else {
        content += section('Geometry') + (o.kind === 'polygon' ? field('points','Vertices (x,y in mm)',o.points,{textarea:true}) : num('width','Width',o,1,800,1,'mm') + num('height','Height',o,1,800,1,'mm')) + num('depth','3D depth',o,1,400,1,'mm');
        if (['convex','concave','custom'].includes(o.kind)) content += num('leftSag','Left sag',o,-400,400,1,'mm') + num('rightSag','Right sag',o,-400,400,1,'mm') + '<p class="help-text">Positive sag bulges outward. Negative sag cuts inward. Width is the rim thickness.</p>';
        if (o.kind === 'curved') content += num('leftSag','Signed mirror sag',o,-400,400,1,'mm');
        if(o.kind==='beamsplitter')content+=section('Beam splitting')+num('reflectance','Reflectance',o,0,1,.01);
        if(o.kind==='filter')content+=section('Spectral transmission')+num('center','Center wavelength',o,380,780,1,'nm')+num('bandwidth','FWHM',o,1,400,1,'nm');
        if(o.kind==='polarizer')content+=section('Polarization')+num('axis','Transmission axis',o,0,180,1,'°');
        if(o.kind==='grating')content+=section('Diffraction')+num('lines','Groove density',o,100,2500,1,'l/mm');
        if (o.kind === 'aperture') content += num('gap','Opening',o,0,800,1,'mm');
        if (!['mirror','screen','aperture','beamsplitter','filter','polarizer','grating','curved'].includes(o.kind)) content += section('Optical material') + `<div class="field"><label>Material preset</label><select id="material"><option value="">Custom</option><option value="glass">Crown glass</option><option value="flint">Flint glass</option><option value="water">Water</option><option value="diamond">Diamond</option><option value="acrylic">Acrylic</option></select></div>` + num('index','Refractive index',o,1,5,.001) + num('dispersion','Dispersion',o,0,1,.001);
        if (!['screen','aperture'].includes(o.kind)) content += num('loss','Surface loss',o,0,1,.01);
      }
      content += '<button class="field-button" id="duplicate-object">Duplicate element</button>';
      if(['convex','concave','custom','polygon','curved'].includes(o.kind))content+='<button class="field-button advanced-only" id="shape-equation">Shape equations</button>';
    } else content = '<p class="help-text">Select an optical element on the bench or add one from the workspace.</p>';
    env = `<div class="panel-heading"><span class="eyebrow">ENVIRONMENT</span></div><div class="environment-content">${num('ambient','Ambient index',project.optics,1,2.5,.000001)}${num('bounces','Max interactions',project.optics,1,64,1)}<button class="field-button advanced-only" id="index-equation">Refractive index equation</button><p class="help-text">2D geometric ray tracing · mm, nm</p></div>`;
  } else if (mode === 'mechanics') {
    const p = project.mechanics;
    content = section('Initial conditions') + num('speed','Launch speed',p,0,300,.1,'m/s') + num('angle','Launch angle',p,-90,90,1,'°') + num('height','Launch height',p,0,300,.1,'m') + num('mass','Mass',p,.01,10000,.01,'kg') + section('Environment') + num('gravity','Gravity',p,0,100,.01,'m/s²') + num('density','Air density',p,0,30,.001,'kg/m³') + num('wind','Wind speed',p,-100,100,.1,'m/s') + section('Aerodynamics') + num('drag','Drag coefficient',p,0,3,.01) + num('area','Cross-section',p,0,10,.001,'m²') + num('restitution','Restitution',p,0,1,.05) + num('duration','Simulation time',p,.1,60,.1,'s');
    env = '<div class="environment-content"><button class="field-button advanced-only" id="motion-equation">Custom acceleration laws</button><p class="help-text">Quadratic drag · F = −½ρCᴅA|vᵣ|vᵣ<br>RK4 integration · SI units</p></div>';
  } else if (mode === 'chemistry') {
    const p = project.chemistry;
    content = section('Reaction') + field('reaction','Model',p.reaction,{choices:[['bimolecular','A + B → C'],['first','A → C'],['reversible','A ⇌ C']],wide:true}) + section('Initial concentration') + num('a','Reactant A',p,0,100,.1,'M') + (p.reaction === 'bimolecular' ? num('b','Reactant B',p,0,100,.1,'M') : '') + num('c','Product C',p,0,100,.1,'M') + section('Kinetics') + num('rate','Rate at 298 K',p,0,100,.01) + (p.reaction === 'reversible' ? num('reverse','Reverse rate',p,0,100,.01,'s⁻¹') : '') + num('temperature','Temperature',p,100,2000,.1,'K') + num('activation','Activation energy',p,0,200,1,'kJ/mol') + num('duration','Duration',p,.01,120,.1,'s') + '<button class="field-button advanced-only" id="kinetics-equation">Custom reaction rate</button><p class="help-text">Idealized, well-mixed reaction models using the Arrhenius equation. Rate is M⁻¹s⁻¹ for A + B and s⁻¹ for first-order models.</p>';
  } else {
    const p = project.math;
    content = section('Expression') + field('expression','Formula',p.expression,{textarea:true}) + field('variables','Variables (one per line)',p.variables,{textarea:true}) + section('Evaluation and plot') + field('variable','Plot variable',p.variable,{text:true}) + num('at','Evaluate at',p,-1e9,1e9) + num('start','Domain start',p,-1e9,1e9) + num('end','Domain end',p,-1e9,1e9) + '<button class="field-button" id="apply-result">Apply result to a parameter</button><p class="help-text">Supports +, −, *, /, ^, sqrt, sin, cos, tan, log, exp, pi, e, c, g, h, R and k_B. Trigonometry uses radians.</p>';
  }
  $('inspector').innerHTML = header + `<div class="inspector-content">${content}</div>`;
  $('environment').innerHTML = env;
  const target = mode === 'optics' ? getSelected() : project[mode];
  bindFields($('inspector'), target); bindFields($('environment'), project.optics);
  enhanceInspector($('inspector'),target); if(mode==='optics')enhanceInspector($('environment'),project.optics);
  if ($('delete-object')) $('delete-object').onclick = removeSelected;
  if ($('duplicate-object')) $('duplicate-object').onclick = () => { const o = getSelected(); const copy = makeObject(o.kind, {...o, id:nextId++, x:o.x+50, y:o.y+35, name:o.name+' copy'}); project.objects.push(copy); selected=copy.id; refresh(); };
  if ($('material')) $('material').onchange = e => { const material = {glass:[1.52,.018],flint:[1.65,.04],water:[1.333,.008],diamond:[2.417,.035],acrylic:[1.49,.012]}[e.target.value]; if(material){target.index=material[0];target.dispersion=material[1];renderInspector();schedule();} };
  if ($('apply-result')) $('apply-result').onclick = applyFormula;
  if(mode==='optics'&&getSelected()?.kind==='screen')addDetectorReadout();
  if($('shape-equation'))$('shape-equation').onclick=()=>openEquationDialog('geometry');
  if($('index-equation'))$('index-equation').onclick=()=>openEquationDialog('field');
  if($('motion-equation'))$('motion-equation').onclick=()=>openEquationDialog('motion');
  if($('kinetics-equation'))$('kinetics-equation').onclick=()=>openEquationDialog('kinetics');
}
function bindFields(container, target) {
  if (!target) return;
  container.querySelectorAll('[data-field]').forEach(input => {
    const update = () => {
      if (input.type === 'number' && (!input.validity.valid || input.value === '')) return;
      const key = input.dataset.field; target[key] = input.type === 'number' ? Number(input.value) : input.value;
      if (key === 'name') renderLibrary();
      if (key === 'reaction') renderInspector();
      schedule();
    };
    input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', update);
  });
}
function applyFormula() {
  if (!Number.isFinite(data.math?.result)) return notify('Evaluate a formula first.', true);
  const path = prompt('Set a numerical parameter using the result. Examples: mechanics.speed, chemistry.temperature, optics.ambient, selected.x', 'mechanics.speed');
  if (!path) return;
  const [group,key] = path.split('.'); const target = group === 'selected' ? getSelected() : project[group];
  if (!target || typeof target[key] !== 'number' || key === 'id') return notify('That parameter does not exist.',true);
  target[key] = data.math.result; notify(`${path} = ${format(data.math.result,6)}`); schedule();
}
function refresh() { renderLibrary(); renderInspector(); renderMetrics(); draw(); schedule(); }
function removeSelected() { if(project.equations)project.equations.bindings=project.equations.bindings.filter(b=>!b.target.startsWith(`object.${selected}.`)); project.objects = project.objects.filter(o=>o.id!==selected); selected=project.objects[0]?.id;resetDerived(); refresh(); }
function selectObject(id) { selected = id; renderLibrary(); renderInspector(); draw(); }
function addObject(kind) { const o = makeObject(kind, {x: kind==='source'?-350:0,y: (project.objects.length%5-2)*25}); project.objects.push(o); selected=o.id; refresh(); }
function loadPreset(name) {
  const mode = project.mode;
  if(mode==='wetlab'){wetPreset(name==='reset'?project.wetlab?.preset||'blank':name);return;}
  if(mode==='experiments'){const item=labItem();if(item){labState().values=Object.fromEntries(item.params.map(p=>[p.key,p.default]));labState().sweep=null;labSweep=false;refresh();}return;}
  if(mode==='phet'){resetPhet();return;}
  if (mode === 'optics') { project.objects=opticsPreset(name); if(project.equations)project.equations.bindings=project.equations.bindings.filter(b=>!b.target.startsWith('object.'));if(project.optics.field)project.optics.field.enabled=false; selected=project.objects[1]?.id ?? project.objects[0]?.id; }
  if (mode === 'mechanics') project.mechanics = {...defaults.mechanics,...({vacuum:{density:0},moon:{gravity:1.62,density:0,speed:15,duration:25},wind:{wind:-14}}[name]||{})};
  if (mode === 'chemistry') project.chemistry={...defaults.chemistry,reaction:name};
  if (mode === 'math') project.math = {...defaults.math,...({sine:{expression:'A * sin(w * x)',variables:'A = 1\nw = 2*pi',start:0,end:3,at:.25},lens:{expression:'1 / (1/f - 1/x)',variables:'f = 50',start:60,end:300,at:100},decay:{expression:'N0 * exp(-k*x)',variables:'N0 = 10\nk = 0.5',start:0,end:10}}[name]||{})};
  time=0;playing=false;equationAnimation=false;resetDerived();updateEquationStrip();refresh();
}
function setMode(mode) {
  project.mode=mode; playing=false;time=0;zoom=1; view='2d';equationAnimation=false;resetDerived();updateEquationStrip();
  document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode||(mode==='chemistry'&&b.dataset.mode==='wetlab')));$('stop').textContent='■';$('stop').title='Reset playback';
  $('workspace-name').textContent=titles[mode]; $('viewport').classList.toggle('phet-viewport',mode==='phet'); if(mode!=='phet')hidePhet();setView('2d'); refresh();
}
function setView(v) { view=v; document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===v));if(project.mode==='wetlab'){setWetView();return;}$('wet-plot-controls').hidden=true;$('view-tabs').querySelector('[data-view=labdata]').hidden=true; $('view-tabs').hidden=project.mode==='phet'; if(project.mode!=='experiments'){for(const name of ['eyebox','observer'])$('view-tabs').querySelector(`[data-view="${name}"]`).hidden=true;} if(project.mode==='experiments'){updateLabViewTabs();draw();return;} const b=$('view-tabs').querySelector('[data-view="3d"]');b.hidden=false;b.textContent='3D';$('view-tabs').querySelector('[data-view="2d"]').textContent='2D';$('view-caption').textContent=v==='3d'?'3D view':project.mode==='optics'?'Top view':'Plot'; $('view-hint').textContent=v==='3d'?'Drag to rotate · Scroll to zoom':project.mode==='optics'?'Drag objects to reposition · Scroll to zoom':''; draw(); }

function points(o) {
  if(o.generated)return o.generated;
  const w=o.width/2,h=o.height/2;
  if (o.kind==='polygon') {
    const p=String(o.points).trim().split(/\n/).map(line=>line.split(/[,\s]+/).map(Number));
    if(p.length<3 || p.length>160 || p.some(v=>v.length!==2 || !v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1500))) throw Error('Custom polygon needs 3–160 vertex pairs.');
    return p;
  }
  if (['beamsplitter','filter','polarizer','grating'].includes(o.kind)) return [[0,-h],[0,h]];
  if(o.kind==='curved')return Array.from({length:49},(_,i)=>{const u=2*i/48-1;return [o.leftSag*(1-u*u),u*h];});
  if (o.kind==='prism') return [[-w,h],[w,h],[0,-h]];
  if (['convex','concave','custom'].includes(o.kind)) {
    const a=[],b=[];
    if (o.width+o.leftSag+o.rightSag<=.1) throw Error('Lens surfaces intersect. Increase its width or sag.');
    for(let i=0;i<=32;i++) { const u=-1+2*i/32, profile=1-u*u; a.push([-w-o.leftSag*profile,u*h]); b.unshift([w+o.rightSag*profile,u*h]); }
    return [...a,...b];
  }
  return [[-w,-h],[w,-h],[w,h],[-w,h]];
}
function transformed(o, vertices) { const angle=o.angle*Math.PI/180, c=Math.cos(angle),s=Math.sin(angle); return vertices.map(([x,y])=>[o.x+x*c-y*s,o.y+x*s+y*c]); }
function polygons(o) {
  if (o.kind!=='aperture') return [transformed(o,points(o))];
  const h=o.height/2,w=o.width/2,g=Math.min(h,o.gap/2);if(g>=h)return [];
  return [transformed(o,[[-w,-h],[w,-h],[w,-g],[-w,-g]]),transformed(o,[[-w,g],[w,g],[w,h],[-w,h]])];
}
function opticalRequest(scene=effectiveProject()) {
  const rays=[],surfaces=[];
  for (const o of scene.objects) {
    if (o.kind==='source') {
      if(!Number.isFinite(o.rays)||o.rays<1||o.rays>40)throw Error('Ray count must be between 1 and 40');
      const count=Math.max(1,Math.round(o.rays)),angle=o.angle*Math.PI/180, wavelengths=o.spectrum==='white'?[420,460,500,540,580,620,660]:[o.wavelength];
      for (let i=0;i<count;i++) { const f=count===1?0:i/(count-1)-.5; const offset=f*o.height;for(const wavelength of wavelengths)rays.push({x:o.x-Math.sin(angle)*offset,y:o.y+Math.cos(angle)*offset,angle:o.angle+f*o.spread,wavelength,intensity:o.intensity/(count*wavelengths.length),source:o.id,polarization:o.polarization??-1}); }
    } else for(const vertices of polygons(o)) {const mode={mirror:1,screen:2,aperture:2,beamsplitter:3,filter:4,polarizer:5,curved:6,grating:7}[o.kind]||0;const parameter={beamsplitter:o.reflectance,filter:o.center,polarizer:o.axis,grating:o.lines}[o.kind]??0;surfaces.push({vertices,mode,index:o.index,dispersion:o.dispersion,loss:o.loss,parameter,secondary:o.bandwidth??1,detector:o.kind==='screen'?{id:o.id,x:o.x,y:o.y,width:o.width,height:o.height,angle:o.angle}:null}); }
  }
  return {...scene.optics,field:scene.optics.field?{...scene.optics.field,variables:scene.equations?.variables||'',time:scene.equations?.time||0}:null,rays,surfaces};
}
function schedule() { clearTimeout(timer); const version=++requestId; timer=setTimeout(()=>simulate(version),85); }
let simulationRequests=0;
async function simulate(version = ++requestId) {
  const mode=project.mode;simulationRequests++;
  try {
    if(mode==='wetlab'){await simulateWetLab(version);return;} if(mode==='experiments'){await simulateLab(version);return;} if(mode==='phet'){await simulatePhet();return;} $('simulation-state').textContent='Computing…';
    const scene=await resolveScene(version);if(!scene||version!==requestId)return;
    const payload=mode==='optics'?opticalRequest(scene):mode==='mechanics'?{...scene.mechanics,variables:scene.equations?.variables||''}:mode==='chemistry'?{...scene.chemistry,equation_variables:scene.equations?.variables||''}:scene[mode];
    const response=await lexpoApi('/api/'+(mode==='math'?'formula':mode),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const result=await response.json(); if(requestId!==version || project.mode!==mode)return;
    if(!response.ok)throw Error(result.error||'Simulation failed');
    data[mode]=result;if(mode==='optics')updateDetectorReadout(); $('simulation-state').textContent=playing?'Running':''; $('status').textContent=''; renderMetrics();draw();
  } catch(error) { if(requestId!==version)return; $('simulation-state').textContent='Check parameters'; $('status').textContent=error.message; notify(error.message,true); } finally {simulationRequests--;updateEquationStrip();}
}
function renderMetrics() {
  if(project.mode==='wetlab'){renderWetMetrics();return;} if(project.mode==='experiments'){renderLabMetrics();return;} if(project.mode==='phet'){renderPhetMetrics();return;}
  const result=data[project.mode]; let html='';
  if(project.mode==='optics') { const segments=result?.segments??[]; html=metric('Emitted rays',result?.rays??'—')+metric('Ray segments',segments.length)+metric('Optical elements',project.objects.filter(o=>o.kind!=='source').length); $('play-data').textContent='Snell’s law · Geometric optics'; }
  if(project.mode==='mechanics') { html=metric('Peak altitude',format(result?.peak),'m')+metric('Horizontal range',format(result?.range),'m')+metric('Flight time',format(result?.duration),'s'); $('play-data').textContent=`t = ${format(time,2)} s · RK4 integration`; }
  if(project.mode==='chemistry') { html=metric('Reactant A',format(result?.final?.[0],3),'M')+metric('Product C',format(result?.final?.[2],3),'M')+metric('Forward rate',format(result?.rate,3)); $('play-data').textContent=`t = ${format(time,2)} s · Reaction kinetics`; }
  if(project.mode==='math') { html=metric('Computed value',format(result?.result,6))+metric('Evaluate at',format(project.math.at))+metric('Plot samples',result?.samples?.length??'—'); $('play-data').textContent='Python · Safe expression evaluator'; }
  $('results').innerHTML=html; $('play').innerHTML=playing?'❚❚ <span>Pause simulation</span>':'▶ <span>Run simulation</span>';
}

function screenScale() { return Math.min(width/1050,height/620)*zoom; }
function projectPoint(x,y,z=0) {
  const scale=screenScale();
  if(view==='2d')return [width/2+x*scale,height/2+y*scale];
  const xx=x*Math.cos(yaw)-y*Math.sin(yaw), yy=x*Math.sin(yaw)+y*Math.cos(yaw);
  return [width/2+xx*scale,height/2+(yy*Math.sin(pitch)-z*Math.cos(pitch))*scale];
}
function worldPoint(x,y) { const s=screenScale();return [(x-width/2)/s,(y-height/2)/s]; }
function line(a,b,color,weight=1) { ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke(); }
function poly(points,stroke,fill,weight=1) { if(!points.length)return;ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);ctx.closePath(); if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=weight;ctx.stroke();} }
function label(text,x,y,color='#829bb0',size=10,align='center') { ctx.font=`${size}px Consolas, monospace`;ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(text,x,y); }
function circle(x,y,r,fill,stroke=null) {ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke();}}
function wavelengthColor(w,alpha=1) {
  let r=0,g=0,b=0;
  if(w<440){r=(440-w)/60;b=1;}else if(w<490){g=(w-440)/50;b=1;}else if(w<510){g=1;b=(510-w)/20;}else if(w<580){r=(w-510)/70;g=1;}else if(w<645){r=1;g=(645-w)/65;}else r=1;
  return `rgba(${Math.round(r*235+20)},${Math.round(g*235+20)},${Math.round(b*235+20)},${alpha})`;
}
function drawGrid() {
  if(!showGrid)return;
  for(let i=-1000;i<=1000;i+=50){const heavy=i%100===0,col=i===0?'#4b4b4b':heavy?'#242424':'#161616';line(projectPoint(i,-700),projectPoint(i,700),col);line(projectPoint(-1000,i),projectPoint(1000,i),col);}
  if(view==='2d'){const s=screenScale();for(let i=-700;i<=700;i+=100){if(i!==0){const x=projectPoint(i,0)[0];label(i,x,height/2-7,'#4a6479',9);const y=projectPoint(0,i)[1];label(i,width/2+6,y-4,'#4a6479',9,'left');}}$('scale').querySelector('i').style.width=`${100*s}px`;}
}
function drawOptics() {
  const result=data.optics;drawIndexField(result?.field);drawGrid();
  for(const o of effectiveProject().objects) {
    if(o.kind==='source')continue;
    let ps;try{ps=polygons(o);}catch{continue;}
    const active=o.id===selected, solid=['mirror','screen','aperture','curved'].includes(o.kind), open=['beamsplitter','filter','polarizer','grating','curved'].includes(o.kind), fill=solid?'#333':'#25483b55',edge=active?'#a0e7ba':solid?'#a0a0a0':o.kind==='filter'?wavelengthColor(o.center):'#8bb8b0';
    for(const p of ps){
      if(view==='3d') {
        const bottom=p.map(([x,y])=>projectPoint(x,y,-o.depth/2)),top=p.map(([x,y])=>projectPoint(x,y,o.depth/2));poly(bottom,'#39566a',solid?'#152a3a':'#183a5550');
        for(let i=0;i<p.length;i++){const j=(i+1)%p.length;poly([bottom[i],bottom[j],top[j],top[i]],'#38597190',solid?'#233d51':'#28618138',.8);}
        poly(top,edge,fill,active?1.8:1.2);
      } else if(open){for(let i=1;i<p.length;i++)line(projectPoint(...p[i-1]),projectPoint(...p[i]),edge,active?3:2);}else poly(p.map(([x,y])=>projectPoint(x,y)),edge,fill,active?1.8:1.2);
    }
    if(o.kind==='screen'&&view==='2d'){const p=transformed(o,[[-o.width/2,-o.height/2],[-o.width/2,o.height/2]]);line(projectPoint(...p[0]),projectPoint(...p[1]),'#c1d7ef',2);}
  }
  const sourcePower=new Map(effectiveProject().objects.filter(o=>o.kind==='source').map(o=>[o.id,o.intensity/(Math.max(1,Math.round(o.rays))*(o.spectrum==='white'?7:1))]));
  for(const ray of result?.segments??[]) { const [x,y,x2,y2,w,intensity,id]=ray;const a=projectPoint(x,y),b=projectPoint(x2,y2),relative=Math.sqrt(intensity/Math.max(sourcePower.get(id)||1,1e-12));line(a,b,wavelengthColor(w,Math.min(.15,relative*.13)),5);line(a,b,wavelengthColor(w,Math.min(.95,relative*.8)),1.3); }
  for(const o of effectiveProject().objects) {
    const p=projectPoint(o.x,o.y,view==='3d'&&o.kind!=='source'?o.depth/2:0), active=o.id===selected;
    if(o.kind==='source') { const a=transformed(o,[[-24,-12],[-3,-12],[-3,12],[-24,12]]).map(q=>projectPoint(...q));poly(a,active?'#95f3cf':'#80aabc','#263e4d',1.5);circle(...p,4,wavelengthColor(o.wavelength), '#c5fff0'); }
    if(active){circle(...p,3.2,'#9fffe0','#0e242e');ctx.setLineDash([3,5]);const top=projectPoint(o.x,o.y-o.height/2);line(p,top,'#83e9bf65');ctx.setLineDash([]);}
    const anchor=projectPoint(o.x,o.y+(o.kind==='source'?o.height/2+22:o.height/2+22));label(o.name,anchor[0],anchor[1],active?'#a3f0d6':'#96aec3',11);
  }
  if(view==='3d'){const origin=[49,height-47];const a=projectPoint(0,0,0);for(const [axis,color,text] of [[[45,0,0],'#f17a7f','X'],[[0,45,0],'#73ddaa','Y'],[[0,0,45],'#69a6fa','Z']]){const b=projectPoint(...axis);const end=[origin[0]+b[0]-a[0],origin[1]+b[1]-a[1]];line(origin,end,color,2);label(text,end[0],end[1]-4,color,10);}}
}
function chartPlot(series,xLabel,yLabel,marker=null) {
  const all=series.flatMap(s=>s.points).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));if(!all.length)return;
  let minX=Math.min(...all.map(p=>p[0])),maxX=Math.max(...all.map(p=>p[0])),minY=Math.min(...all.map(p=>p[1])),maxY=Math.max(...all.map(p=>p[1]));
  if(minY===maxY){minY-=1;maxY+=1;}if(minX===maxX){minX-=1;maxX+=1;}
  const padY=(maxY-minY)*.12;maxY+=padY;minY-=padY;
  const midX=(maxX+minX)/2,midY=(maxY+minY)/2;
  const halfX=(maxX-minX)/(2*zoom),halfY=(maxY-minY)/(2*zoom);
  minX=midX-halfX;maxX=midX+halfX;minY=midY-halfY;maxY=midY+halfY;
  const left=62,right=width-32,top=65,bottom=height-53;
  const map=(x,y)=>[left+(x-minX)/(maxX-minX)*(right-left),bottom-(y-minY)/(maxY-minY)*(bottom-top)];
  const map3=(x,y,z=0)=>{const p=map(x,y),offset=Math.sin(yaw)*.32;return view==='3d'?[width/2+(p[0]-width/2)*Math.cos(yaw)+(p[1]-height/2)*offset,height/2+(p[1]-height/2)*Math.sin(pitch)-z]:p;};
  const nx=6,ny=5;
  for(let i=0;i<=nx;i++){const x=minX+(maxX-minX)*i/nx;const a=map3(x,minY),b=map3(x,maxY);if(showGrid)line(a,b,'#242424');label(format(x,2),a[0],a[1]+17,'#768da3',10);}
  for(let i=0;i<=ny;i++){const y=minY+(maxY-minY)*i/ny;const a=map3(minX,y),b=map3(maxX,y);if(showGrid)line(a,b,'#242424');label(format(y,2),a[0]-9,a[1]+3,'#768da3',10,'right');}
  line(map3(minX,minY),map3(maxX,minY),'#737373');line(map3(minX,minY),map3(minX,maxY),'#737373');label(xLabel,width/2,height-15,'#98adbf',11);label(yLabel,44,54,'#98adbf',10,'left');
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  for(const [i,s] of series.entries()){ctx.beginPath();let begun=false;for(const p of s.points){if(!Number.isFinite(p[1])){begun=false;continue;}const q=map3(...p,view==='3d'?i*14:0);if(!begun){ctx.moveTo(...q);begun=true;}else ctx.lineTo(...q);}ctx.strokeStyle=s.color;ctx.lineWidth=2.1;ctx.stroke();}
  if(marker){const p=map3(marker[0],marker[1]);circle(...p,5,'#caffef','#397969');}
  ctx.restore();for(const [i,s] of series.entries())label(s.name,right-8,top+13+i*15,s.color,10,'right');
}
function drawMechanics() {
  const r=data.mechanics;if(!r)return;
  const samples=r.samples, sample=samples.reduce((best,row)=>Math.abs(row[0]-time)<Math.abs(best[0]-time)?row:best,samples[0]);
  if(view==='3d') {
    const lo=Math.min(0,...samples.map(s=>s[1])),hi=Math.max(1,...samples.map(s=>s[1]));
    const scale=Math.min(width*.8/(hi-lo),height*.6/Math.max(r.peak,1))*zoom;
    const mid=(lo+hi)/2, ground=height*.72, depth=Math.max((hi-lo)*.25,2);
    const p=(x,y,z=0)=>{x-=mid;return [width/2+(x*Math.cos(yaw)-y*Math.sin(yaw))*scale,ground+(x*Math.sin(yaw)+y*Math.cos(yaw))*Math.sin(pitch)*scale-z*Math.cos(pitch)*scale];};
    const step=Math.pow(10,Math.floor(Math.log10((hi-lo)/5)));const start=Math.floor(lo/step)*step,end=Math.ceil(hi/step)*step;
    poly([p(start,-depth),p(end,-depth),p(end,depth),p(start,depth)],'#31465c','#101e2c');
    if(showGrid){for(let x=start;x<=end;x+=step){line(p(x,-depth),p(x,depth),'#263b50');const q=p(x,depth);label(format(x),q[0],q[1]+12,'#708da5',9);}for(let i=-3;i<=3;i++)line(p(start,depth*i/3),p(end,depth*i/3),'#263b50');}
    line(p(start,0),p(end,0),'#517085',1.5);line(p(0,0,0),p(0,0,Math.max(r.peak,1)),'#567479',1);
    ctx.beginPath();samples.forEach((s,i)=>{const q=p(s[1],0,s[2]);i?ctx.lineTo(...q):ctx.moveTo(...q);});ctx.strokeStyle=colors.cyan;ctx.lineWidth=2;ctx.stroke();
    const q=p(sample[1],0,sample[2]),shadow=p(sample[1],0,0);ctx.setLineDash([3,4]);line(q,shadow,'#8bceb8');ctx.setLineDash([]);circle(...shadow,3,'#3d7069');circle(...q,7,'#a0f9d7','#ddfff3');
    label(`h = ${format(sample[2])} m`,q[0]+9,q[1]-12,'#c1f9e6',11,'left');label('X / distance (m)',width/2,height-19,'#8ba4b9',11);
  } else chartPlot([{name:'Trajectory',color:colors.cyan,points:samples.map(s=>[s[1],s[2]])}], 'Horizontal distance (m)','Height (m)',[sample[1],sample[2]]);
  label(`v = ${format(Math.hypot(sample[3],sample[4]))} m/s`,width-35,height-30,'#a0c2d6',11,'right');
}
function drawChemistry() {
  const r=data.chemistry;if(!r)return;
  const series=[{name:'Reactant A',color:colors.cyan,points:r.samples.map(s=>[s[0],s[1]])},{name:'Product C',color:colors.pink,points:r.samples.map(s=>[s[0],s[3]])}];
  if(effectiveProject().chemistry.reaction==='bimolecular')series.push({name:'Reactant B',color:colors.blue,points:r.samples.map(s=>[s[0],s[2]])});
  const sample=r.samples[Math.min(r.samples.length-1,Math.round(time/effectiveProject().chemistry.duration*(r.samples.length-1)))];
  chartPlot(series,'Time (s)','Concentration (M)',sample?[sample[0],sample[1]]:null);
}
function drawMath(){const r=data.math;if(r)chartPlot([{name:'f('+effectiveProject().math.variable+')',color:colors.cyan,points:r.samples}],effectiveProject().math.variable,'f('+effectiveProject().math.variable+')',[effectiveProject().math.at,r.result]);}
function draw() { ctx.clearRect(0,0,width,height);ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);const mode=project.mode;$('scale').style.display=mode==='optics'?'block':'none';if(mode==='optics')drawOptics();if(mode==='mechanics')drawMechanics();if(mode==='chemistry')drawChemistry();if(mode==='math')drawMath();if(mode==='experiments')drawLab();if(mode==='wetlab')drawWetLab(); }
function resize(){const rect=canvas.getBoundingClientRect();width=rect.width;height=rect.height;const dpr=window.devicePixelRatio||1;canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);draw();}
new ResizeObserver(resize).observe($('viewport'));
function segmentDistance(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;const t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0;return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);}
function contains(p,vertices) {let inside=false;for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){const [x,y]=vertices[i],[u,v]=vertices[j];if((y>p[1])!==(v>p[1])&&p[0]<(u-x)*(p[1]-y)/(v-y)+x)inside=!inside;}return inside;}
canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;if(view==='3d'&&project.mode!=='experiments'&&project.mode!=='phet'){drag={orbit:true,x:e.clientX,y:e.clientY};return;}if(project.mode==='wetlab'){if(view!=='2d')return;const item=wetHitTest(e.clientX,e.clientY);if(item){selectWet(item.id);const p=worldPoint(x,y);drag={wet:item,dx:p[0]-item.x,dy:p[1]-item.y};}return;}if(project.mode!=='optics')return;const p=worldPoint(x,y);const displayed=[...effectiveProject().objects].reverse().find(o=>{if(o.kind==='source')return Math.hypot(p[0]-o.x,p[1]-o.y)<30;try{return polygons(o).some(v=>contains(p,v)||v.some((a,i)=>i>0&&segmentDistance(p,v[i-1],a)<10))||Math.hypot(p[0]-o.x,p[1]-o.y)<10;}catch{return false;}});const object=displayed&&project.objects.find(o=>o.id===displayed.id);if(object){selectObject(object.id);drag={object,dx:p[0]-object.x,dy:p[1]-object.y};}else{selected=null;renderLibrary();renderInspector();draw();}});
canvas.addEventListener('pointermove',e=>{if(!drag)return;if(drag.orbit){yaw-=(e.clientX-drag.x)*.008;pitch=Math.max(.15,Math.min(1.45,pitch+(e.clientY-drag.y)*.008));drag.x=e.clientX;drag.y=e.clientY;draw();return;}const rect=canvas.getBoundingClientRect(),p=worldPoint(e.clientX-rect.left,e.clientY-rect.top);if(drag.wet){drag.wet.x=Math.max(-510,Math.min(510,Math.round(p[0]-drag.dx)));drag.wet.y=Math.max(-240,Math.min(240,Math.round(p[1]-drag.dy)));draw();return;}drag.object.x=Math.round(p[0]-drag.dx);drag.object.y=Math.round(p[1]-drag.dy);$('inspector').querySelector('[data-field=x]').value=drag.object.x;$('inspector').querySelector('[data-field=y]').value=drag.object.y;draw();schedule();});
canvas.addEventListener('pointerup',()=>{drag=null;});canvas.addEventListener('pointercancel',()=>{drag=null;});
function changeZoom(multiplier){zoom=Math.max(.35,Math.min(4,zoom*multiplier));draw();}
canvas.addEventListener('wheel',e=>{e.preventDefault();changeZoom(e.deltaY<0?1.12:.89);},{passive:false});
$('zoom-in').onclick=()=>changeZoom(1.2);$('zoom-out').onclick=()=>changeZoom(1/1.2);$('fit').onclick=()=>{zoom=1;yaw=-.39;pitch=.72;draw();};$('grid').onclick=()=>{showGrid=!showGrid;$('grid').classList.toggle('selected',showGrid);draw();};
$('modes').onclick=e=>{const b=e.target.closest('[data-mode]');if(b)setMode(b.dataset.mode);};$('view-tabs').onclick=e=>{const b=e.target.closest('[data-view]');if(b)setView(b.dataset.view);};
$('library').onclick=e=>{if(e.target.closest('#open-wetlab')){setMode('wetlab');return;}const add=e.target.closest('[data-add]'),object=e.target.closest('[data-select]');if(add)addObject(add.dataset.add);if(object)selectObject(Number(object.dataset.select));};$('presets').onclick=e=>{const b=e.target.closest('[data-preset]');if(b)loadPreset(b.dataset.preset);};
$('reset').onclick=()=>{const modes={optics:'focus',mechanics:'earth',chemistry:'bimolecular',wetlab:'reset',math:'kinematic',experiments:'reset',phet:'reset'};loadPreset(modes[project.mode]);notify('Experiment reset.');};
$('play').onclick=()=>{if(project.mode==='wetlab'){runWetAction();return;}if(project.mode==='phet'){runPhet();return;} if(['optics','math','experiments'].includes(project.mode)){schedule();return;}const r=data[project.mode];if(!r){schedule();return;}if(time>=(project.mode==='mechanics'?r.duration:project.chemistry.duration))time=0;playing=!playing;lastFrame=0;$('simulation-state').textContent=playing?'Running':'Ready';renderMetrics();};
$('stop').onclick=()=>{if(project.mode==='wetlab'){wetUndoAction();return;}if(project.mode==='experiments'){labSweep=false;setView('2d');schedule();return;}if(project.mode==='phet'){resetPhet();return;}playing=false;time=0;$('simulation-state').textContent='Ready';renderMetrics();draw();};
function animate(stamp){tickEquations(stamp);if(playing){if(lastFrame)time+=Math.min((stamp-lastFrame)/1000,.15);lastFrame=stamp;const end=project.mode==='mechanics'?data.mechanics?.duration:project.chemistry.duration;if(time>=end){time=end;playing=false;$('simulation-state').textContent='Complete';}renderMetrics();draw();}requestAnimationFrame(animate);}
requestAnimationFrame(animate);
$('save').onclick=()=>{try{localStorage.setItem('lexpo-project-v1',JSON.stringify(project));notify('Project saved on this computer.');}catch(e){notify(e.message,true);}};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify(project,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='lexpo-experiment.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),500);notify('Project exported.');};
function restore(saved){if(saved.version!==1||!Array.isArray(saved.objects)||!Object.keys(titles).includes(saved.mode)||!saved.objects.every(o=>types[o.kind]))throw Error('This is not a supported Lexpo project.');project={version:1,mode:'optics',objects:[],optics:{ambient:1.000293,bounces:16},...structuredClone(defaults),...saved};resetDerived();nextId=Math.max(0,...project.objects.map(o=>o.id))+1;selected=project.objects[0]?.id;setMode(project.mode);}
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{try{if(e.target.files[0]){restore(JSON.parse(await e.target.files[0].text()));notify('Project opened.');}}catch(err){notify(err.message,true);}e.target.value='';};
document.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName))return;if(e.key==='Delete'&&project.mode==='optics'&&selected)removeSelected();});
initWorkbench();initWetLab();
try{const saved=localStorage.getItem('lexpo-project-v1');if(saved)restore(JSON.parse(saved));else refresh();}catch{refresh();}
initProjects();
