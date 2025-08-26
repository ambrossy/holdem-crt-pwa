const CACHE = 'holdem-crt-v1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './evaluator.js',
  './manifest.webmanifest'
];
self.addEventListener('install', (e)=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));
});
self.addEventListener('activate', (e)=>{
  e.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
  );
});
self.addEventListener('fetch', (e)=>{
  const req = e.request;
  e.respondWith(
    caches.match(req).then(res=> res || fetch(req).then(netRes=>{
      // cache-bust only our own files
      return netRes;
    }).catch(()=> caches.match('./index.html')))
  );
});
