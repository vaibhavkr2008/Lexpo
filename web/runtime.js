'use strict';

const lexpoBrowser = document.querySelector('meta[name="lexpo-runtime"]')?.content === 'browser';
const lexpoAsset = path => new URL(path.replace(/^\//, ''), document.baseURI).href;
const lexpoRevision = document.querySelector('meta[name="lexpo-version"]')?.content || '';
let browserEngine;
let browserRequestId = 0;
const browserRequests = new Map();

function browserCompute(path, data) {
  if (!browserEngine) {
    const url=new URL(lexpoAsset('browser-worker.js'));
    if(lexpoRevision)url.searchParams.set('v',lexpoRevision);
    browserEngine = new Worker(url, {type:'module'});
    browserEngine.addEventListener('message', ({data: response}) => {
      const request = browserRequests.get(response.id);
      if (!request) return;
      browserRequests.delete(response.id);
      request.resolve({ok: !response.error, json: async () => response.error ? {error:response.error} : response.result});
    });
    browserEngine.addEventListener('error', event => {
      for (const request of browserRequests.values()) request.reject(Error(event.message || 'The browser simulation engine failed.'));
      browserRequests.clear();
      browserEngine.terminate();
      browserEngine = null;
    });
  }
  const id = ++browserRequestId;
  return new Promise((resolve, reject) => {
    browserRequests.set(id, {resolve, reject});
    browserEngine.postMessage({id, path, data});
  });
}

async function lexpoApi(path, options) {
  if (!lexpoBrowser) return fetch(path, options);
  if (path === '/api/phet') return fetch(lexpoAsset('phet-manifest.json'));
  if (path === '/api/phet/download') {
    const catalog = await (await fetch(lexpoAsset('phet-manifest.json'))).json();
    const id = JSON.parse(options?.body || '{}').id;
    const entry = catalog.simulations.find(item => item.id === id);
    const ok = catalog.available.includes(id);
    return {ok, json:async()=>ok?{id}:{error:entry ? 'Use the original download on PhET.' : 'Unknown simulation.'}};
  }
  const data = options?.body ? JSON.parse(options.body) : {};
  return browserCompute(path, data);
}
