'use strict';

const PROJECT_STORE='lexpo-project-library-v1';
const ACTIVE_STORE='lexpo-active-project-v1';
let projectLocation='local';
let activeProject=null;
let cloudClient=null;
let account=null;
let cloudError='';
let cloudProjects=[];
let cloudLoading=false;
let localProjects=[];
let emailMode='signin';
let verificationEmail='';

function readProjects(){
  try{const rows=JSON.parse(localStorage.getItem(PROJECT_STORE)||'[]');return Array.isArray(rows)?rows:[];}catch{return [];}
}
function persistProjects(){localStorage.setItem(PROJECT_STORE,JSON.stringify(localProjects));}
function snapshotProject(){return JSON.parse(JSON.stringify(project));}
function saveCurrentSnapshot(){localStorage.setItem('lexpo-project-v1',JSON.stringify(project));}
function newId(){return globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;}
function projectName(){return activeProject?.name||titles[project.mode]||'Untitled experiment';}
function setActiveProject(value){activeProject=value;try{if(value?.location==='local')localStorage.setItem(ACTIVE_STORE,JSON.stringify(value));else localStorage.removeItem(ACTIVE_STORE);}catch{}}
function restoreLocalWorkspace(){
  setActiveProject(null);
  try{const saved=localStorage.getItem('lexpo-project-v1');if(saved){restore(JSON.parse(saved));return;}}catch{}
  project={version:1,mode:'optics',objects:opticsPreset('focus'),optics:{ambient:1.000293,bounces:16,fresnel:0,minPower:1e-5},...structuredClone(defaults)};selected=project.objects[1]?.id;resetDerived();setMode('optics');
}

async function getCloud(){if(!cloudClient)cloudClient=(await import(lexpoAsset('cloud-client.js'))).cloud;return cloudClient;}
function showCloudError(error){cloudError=error?.message||String(error);renderProjectsDialog();}
async function checkAccount(){
  try{const client=await getCloud();const {data,error}=await client.auth.getSession();if(error)throw error;account=data?.user||null;cloudError='';if(activeProject?.location==='cloud'&&activeProject.owner!==account?.id)restoreLocalWorkspace();}
  catch(error){account=null;cloudError=error?.message||'Account service unavailable';}
  updateAccountButton();if($('projects-dialog').open){renderProjectsDialog();if(account&&projectLocation==='cloud')loadCloudProjects();}
}
function updateAccountButton(){
  const button=$('account-button');if(!button)return;button.textContent=account?String(account.name||account.email||'Account').slice(0,18):'Sign in';button.title=account?'Manage '+(account.name||account.email||'account'):'Sign in with GitHub';
}
async function loginGithub(){
  try{
    cloudError='';const client=await getCloud();
    // The SDK handles OAuth state and token exchange. Only the public endpoint is bundled.
    const callbackURL=new URL(location.pathname,location.origin).href;
    const {error}=await client.auth.signIn.social({provider:'github',callbackURL});
    if(error)throw error;
  }catch(error){showCloudError(error);}
}
async function signOut(){
  try{if(activeProject?.location==='cloud'&&!confirm('Sign out and close the online experiment? Save any changes first.'))return;const client=await getCloud();const {error}=await client.auth.signOut();if(error)throw error;account=null;cloudProjects=[];if(activeProject?.location==='cloud')restoreLocalWorkspace();updateAccountButton();renderProjectsDialog();}
  catch(error){showCloudError(error);}
}

async function submitEmailAuth(event){
  event.preventDefault();const email=$('account-email').value.trim(),password=$('account-password').value;cloudError='';
  try{
    const client=await getCloud();
    const result=emailMode==='signup'?await client.auth.signUp.email({name:$('account-name').value.trim(),email,password}):await client.auth.signIn.email({email,password});
    if(result.error){if(/verif/i.test(result.error.message||'')||/verif/i.test(result.error.code||'')){verificationEmail=email;emailMode='verify';renderProjectsDialog();return;}throw result.error;}
    if(emailMode==='signup'){verificationEmail=email;emailMode='verify';renderProjectsDialog();return;}
    await checkAccount();
  }catch(error){showCloudError(error);}
}
async function verifyEmailAuth(event){
  event.preventDefault();try{const client=await getCloud();const {error}=await client.auth.emailOtp.verifyEmail({email:verificationEmail,otp:$('account-otp').value.trim()});if(error)throw error;emailMode='signin';verificationEmail='';await checkAccount();if(!account)renderProjectsDialog();}catch(error){showCloudError(error);}
}
function emailAuthForm(){
  if(emailMode==='verify')return `<form class="project-login-form" id="verify-email-form"><p>Enter the verification code sent to ${escape(verificationEmail)}.</p><input id="account-otp" inputmode="numeric" autocomplete="one-time-code" placeholder="Verification code" required><button class="primary-button">Verify email</button><button class="small-button" type="button" id="back-to-signin">Back to sign in</button></form>`;
  return `<form class="project-login-form" id="email-auth-form"><h3>${emailMode==='signup'?'Create an email account':'Sign in with email'}</h3>${emailMode==='signup'?'<input id="account-name" autocomplete="name" placeholder="Name" required>':''}<input id="account-email" type="email" autocomplete="email" placeholder="Email" required><input id="account-password" type="password" autocomplete="${emailMode==='signup'?'new-password':'current-password'}" placeholder="Password" minlength="8" required><button class="primary-button">${emailMode==='signup'?'Create account':'Sign in'}</button><button type="button" class="small-button" id="toggle-email-mode">${emailMode==='signup'?'Already have an account?':'Create an email account'}</button></form>`;
}
async function loadCloudProjects(){
  if(!account)return;cloudLoading=true;renderProjectsDialog();
  try{const client=await getCloud();const {data,error}=await client.from('lexpo_projects').select('id,name,created_at,updated_at').order('updated_at',{ascending:false});if(error)throw error;cloudProjects=data||[];cloudError='';}
  catch(error){cloudError=error?.message||String(error);}
  finally{cloudLoading=false;renderProjectsDialog();}
}

function openProjectsDialog(location=activeProject?.location||'local'){
  projectLocation=location;localProjects=readProjects();const dialog=$('projects-dialog');renderProjectsDialog();if(!dialog.open)dialog.showModal();
  if(location==='cloud'){if(account)loadCloudProjects();else checkAccount();}
}
function renderProjectsDialog(){
  const dialog=$('projects-dialog');if(!dialog)return;
  const cloud=projectLocation==='cloud',rows=cloud?cloudProjects:localProjects;
  const sorted=[...rows].sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)));
  const content=cloud&&!account?`<div class="project-account"><div><strong>Sign in with GitHub</strong><p>Access your private Lexpo projects from other devices.</p></div><button id="github-signin" class="primary-button">Continue with GitHub</button></div>${emailAuthForm()}`:`<div class="project-actions"><input id="project-name" maxlength="120" placeholder="Experiment name" value="${escape(projectName())}" aria-label="Project name"><button class="primary-button" id="save-copy">Save copy</button>${activeProject?.location===projectLocation?'<button class="small-button" id="save-existing">Save changes</button>':''}</div><div class="project-list">${cloudLoading?'<p>Loading projects…</p>':sorted.map(row=>`<div class="project-row" data-project-id="${escape(row.id)}"><div><strong>${escape(row.name)}</strong><small>${escape(new Date(row.updated_at).toLocaleString())}</small></div><button class="small-button project-load">Open</button><button class="small-button project-rename">Rename</button><button class="icon-button project-delete" title="Delete ${escape(row.name)}" aria-label="Delete saved project">×</button></div>`).join('')||'<p>No saved experiments yet. Save the current experiment to start a collection.</p>'}</div>`;
  dialog.innerHTML=`<div class="dialog-header"><h2>Projects</h2><button class="icon-button" id="close-projects" aria-label="Close projects">×</button></div><div class="dialog-body"><div class="project-actions"><button class="small-button" id="new-project">New experiment</button><button class="small-button" id="import-project">Import JSON</button><button class="small-button" id="export-project">Export current</button></div><div class="project-section-tabs"><button data-project-location="local" class="${cloud?'':'active'}">This device</button><button data-project-location="cloud" class="${cloud?'active':''}">Online projects</button></div>${cloud&&account?`<div class="project-account"><span>${escape(account.name||account.email||'Signed in')}</span><button class="small-button" id="account-signout">Sign out</button></div>`:''}${content}${cloud&&cloudError?`<p class="project-error" role="status">${escape(cloudError)}</p>`:''}</div><div class="dialog-footer"><button class="small-button" id="done-projects">Done</button></div>`;
  $('close-projects').onclick=$('done-projects').onclick=()=>dialog.close();
  dialog.querySelector('.project-section-tabs').onclick=e=>{const b=e.target.closest('[data-project-location]');if(b){projectLocation=b.dataset.projectLocation;renderProjectsDialog();if(projectLocation==='cloud'){if(account)loadCloudProjects();else checkAccount();}}};
  $('new-project').onclick=()=>{if(!confirm('Start a new experiment? Save your current work first if needed.'))return;setActiveProject(null);project={version:1,mode:'optics',objects:opticsPreset('focus'),optics:{ambient:1.000293,bounces:16,fresnel:0,minPower:1e-5},...structuredClone(defaults)};selected=project.objects[1]?.id;resetDerived();setMode('optics');dialog.close();};
  $('import-project').onclick=()=>{dialog.close();$('file').click();};$('export-project').onclick=()=>$('export').click();
  if($('github-signin'))$('github-signin').onclick=loginGithub;if($('account-signout'))$('account-signout').onclick=signOut;
  if($('email-auth-form'))$('email-auth-form').onsubmit=submitEmailAuth;
  if($('verify-email-form'))$('verify-email-form').onsubmit=verifyEmailAuth;
  if($('toggle-email-mode'))$('toggle-email-mode').onclick=()=>{emailMode=emailMode==='signin'?'signup':'signin';cloudError='';renderProjectsDialog();};
  if($('back-to-signin'))$('back-to-signin').onclick=()=>{emailMode='signin';cloudError='';renderProjectsDialog();};
  if($('save-copy'))$('save-copy').onclick=()=>saveProject({copy:true});if($('save-existing'))$('save-existing').onclick=()=>saveProject({copy:false});
  dialog.querySelectorAll('.project-row').forEach(row=>{const id=row.dataset.projectId;row.querySelector('.project-load').onclick=()=>openSavedProject(id);row.querySelector('.project-rename').onclick=()=>renameSavedProject(id);row.querySelector('.project-delete').onclick=()=>deleteSavedProject(id);});
}

async function saveProject({copy=false,quick=false}={}){
  const location=quick?(activeProject?.location||'local'):projectLocation;
  const name=String(quick?projectName():$('project-name')?.value||projectName()).trim().slice(0,120);
  if(!name)return notify('Enter a name for your experiment.',true);
  const existing=!copy&&activeProject?.location===location?activeProject:null;
  const payload=snapshotProject();
  try{
    if(location==='local'){
      localProjects=readProjects();const id=existing?.id||newId(),now=new Date().toISOString();const row={id,name,project:payload,updated_at:now,created_at:localProjects.find(r=>r.id===id)?.created_at||now};
      localProjects=[...localProjects.filter(r=>r.id!==id),row];persistProjects();setActiveProject({id,name,location});
    }else{
      if(!account)throw Error('Sign in before saving an online project.');const client=await getCloud();
      const query=existing?client.from('lexpo_projects').update({name,project:payload}).eq('id',existing.id):client.from('lexpo_projects').insert({name,project:payload,user_id:account.id});
      const {data,error}=await query.select('id,name,updated_at').single();if(error)throw error;if(!data)throw Error('Project could not be saved.');setActiveProject({id:data.id,name:data.name,location,owner:account.id});
      if($('projects-dialog').open)await loadCloudProjects();
    }
    if(location==='local')saveCurrentSnapshot();notify(location==='cloud'?'Project saved online.':'Project saved on this device.');if($('projects-dialog').open)renderProjectsDialog();
  }catch(error){if(location==='cloud')showCloudError(error);notify(error.message||String(error),true);}
}

async function openSavedProject(id){
  try{let row;if(projectLocation==='local')row=readProjects().find(item=>item.id===id);else{const client=await getCloud();const {data,error}=await client.from('lexpo_projects').select('id,name,project').eq('id',id).single();if(error)throw error;row=data;}
    if(!row?.project)throw Error('The saved experiment could not be found.');restore(row.project);setActiveProject({id:row.id,name:row.name,location:projectLocation,owner:projectLocation==='cloud'?account?.id:undefined});if(projectLocation==='local')saveCurrentSnapshot();$('projects-dialog').close();notify(`Opened ${row.name}.`);
  }catch(error){notify(error.message||String(error),true);}
}
async function renameSavedProject(id){
  const location=projectLocation,row=(location==='local'?readProjects():cloudProjects).find(item=>item.id===id);if(!row)return;
  const name=prompt('Rename experiment',row.name)?.trim().slice(0,120);if(!name||name===row.name)return;
  try{if(location==='local'){localProjects=readProjects().map(r=>r.id===id?{...r,name,updated_at:new Date().toISOString()}:r);persistProjects();}else{const client=await getCloud();const {error}=await client.from('lexpo_projects').update({name}).eq('id',id);if(error)throw error;await loadCloudProjects();}if(activeProject?.id===id&&activeProject.location===location)setActiveProject({...activeProject,name});renderProjectsDialog();}
  catch(error){notify(error.message||String(error),true);}
}
async function deleteSavedProject(id){
  const location=projectLocation,row=(location==='local'?readProjects():cloudProjects).find(item=>item.id===id);if(!row||!confirm(`Delete “${row.name}” from ${location==='local'?'this device':'your online projects'}?`))return;
  try{if(location==='local'){localProjects=readProjects().filter(item=>item.id!==id);persistProjects();}else{const client=await getCloud();const {error}=await client.from('lexpo_projects').delete().eq('id',id);if(error)throw error;await loadCloudProjects();}if(activeProject?.id===id&&activeProject.location===location)setActiveProject(null);renderProjectsDialog();}
  catch(error){notify(error.message||String(error),true);}
}
function initProjects(){
  localProjects=readProjects();try{activeProject=JSON.parse(localStorage.getItem(ACTIVE_STORE)||'null');if(activeProject?.location==='local'&&!localProjects.some(r=>r.id===activeProject.id))setActiveProject(null);}catch{activeProject=null;} $('open-projects').onclick=()=>openProjectsDialog();$('account-button').onclick=()=>openProjectsDialog('cloud');$('save').onclick=()=>saveProject({quick:true});
  $('file').addEventListener('change',()=>setActiveProject(null));
  if(lexpoBrowser)checkAccount();
}
