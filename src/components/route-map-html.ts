import { LEAFLET_CSS, LEAFLET_JS } from '@/generated/leaflet-source';

export type MapPoint = { latitude: number; longitude: number };

export function buildRouteMapHtml({ vehicle, hospital, dark }: { vehicle: MapPoint | null; hospital: MapPoint | null; dark: boolean }) {
  const data = JSON.stringify({ vehicle, hospital, dark }).replace(/</g, '\\u003c');
  const background = dark ? '#111820' : '#eef2f4';
  const grid = dark ? 'rgba(255,255,255,.055)' : 'rgba(23,23,23,.07)';
  const foreground = dark ? '#f5f5f5' : '#171717';
  const noticeBackground = dark ? 'rgba(24,30,37,.92)' : 'rgba(255,255,255,.94)';

  return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${LEAFLET_CSS}</style>
<style>
html,body,#map{width:100%;height:100%;margin:0;overflow:hidden}
body,#map{background-color:${background}}
#map{background-image:linear-gradient(${grid} 1px,transparent 1px),linear-gradient(90deg,${grid} 1px,transparent 1px);background-size:32px 32px}
.vera-status{position:absolute;z-index:1000;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:${background};color:${foreground};font:600 15px/1.4 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:center;transition:opacity .18s ease}
.vera-status--hidden{opacity:0;pointer-events:none}
.vera-status--error{background:${background}}
.vera-status--offline{inset:auto 12px 12px;display:block;padding:10px 14px;border:1px solid ${grid};border-radius:12px;background:${noticeBackground};box-shadow:0 4px 18px rgba(0,0,0,.14);font-size:12px;font-weight:500;pointer-events:none}
.vera-map-credit{position:absolute;z-index:1000;top:10px;left:10px;border:1px solid ${grid};border-radius:8px;padding:5px 7px;background:${noticeBackground};color:${foreground};font:600 9px/1.1 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-decoration:none;box-shadow:0 2px 8px rgba(0,0,0,.1)}
.vera-hospital-label{border:0!important;border-radius:8px!important;background:${noticeBackground}!important;color:${foreground}!important;box-shadow:0 2px 8px rgba(0,0,0,.16);font:700 11px/1 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;padding:5px 7px!important}
.vera-hospital-label:before{border-top-color:${noticeBackground}!important}
</style>
</head><body><div id="map"></div><a class="vera-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">VERA · карта © OpenStreetMap</a><div id="status" class="vera-status">Подготовка карты…</div>
<script>${LEAFLET_JS}</script>
<script>
(function(){
 const state=${data};
 const tileProviders=[
  {name:'OpenStreetMap',url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png'},
  {name:'OpenStreetMap DE',url:'https://tile.openstreetmap.de/{z}/{x}/{y}.png'}
 ];
 const status=document.getElementById('status');
 let tileLoaded=false;
 let tileLayer=null;
 let providerAttempt=0;
 let fallbackVisible=false;

 function report(event,details,level){
  const payload={event:event,details:details,level:level||'info'};
  const logger=level==='error'?console.error:level==='warn'?console.warn:console.info;
  logger.call(console,'[VERA][MAP] '+event,details);
  if(window.ReactNativeWebView&&window.ReactNativeWebView.postMessage)window.ReactNativeWebView.postMessage(JSON.stringify(payload));
 }

 function showError(message){
  status.textContent=message;
  status.className='vera-status vera-status--error';
 }

 function hideStatus(){
  fallbackVisible=false;
  status.className='vera-status vera-status--hidden';
 }

 function showOfflineMap(){
  if(fallbackVisible||tileLoaded)return;
  fallbackVisible=true;
  status.textContent='Офлайн-режим: показана схема маршрута';
  status.className='vera-status vera-status--offline';
  report('offline map fallback',{reason:'Raster tiles are unavailable; bundled map engine remains active'},'warn');
 }

 window.addEventListener('error',function(event){
  report('map script error',{message:String(event.message||'Unknown script error'),source:event.filename||null,line:event.lineno||null},'error');
 });
 window.addEventListener('unhandledrejection',function(event){
  report('map promise error',{message:String(event.reason&&event.reason.message||event.reason||'Unknown promise error')},'error');
 });

 function startMap(){
  if(!window.L){
   showError('Не удалось запустить встроенную карту на этом устройстве.');
   report('Bundled Leaflet unavailable',{},'error');
   return;
  }

  report('map resources configured',{engine:'Bundled Leaflet',tileProviders:tileProviders.map(function(provider){return provider.url})});

  let map;
  try{
   map=L.map('map',{center:[56.8389,60.6057],zoom:12,zoomControl:false,attributionControl:false});
  }catch(error){
   showError('Не удалось запустить карту на этом устройстве.');
   report('map initialization error',{message:String(error&&error.message||error)},'error');
   return;
  }

  function startTileProvider(index){
   const provider=tileProviders[index];
   const attempt=++providerAttempt;
   let errors=0;
   if(tileLayer)map.removeLayer(tileLayer);
   const layer=L.tileLayer(provider.url,{
    minZoom:3,
    maxZoom:19,
    attribution:'&copy; OpenStreetMap contributors'
   }).addTo(map);
   tileLayer=layer;
   report('map tile provider started',{provider:provider.name,index:index});

   layer.on('tileload',function(){
    if(tileLayer!==layer||tileLoaded)return;
    tileLoaded=true;
    hideStatus();
    report('map tiles loaded',{provider:provider.name});
   });
   layer.on('tileerror',function(event){
    if(tileLayer!==layer||tileLoaded)return;
    errors+=1;
    report('map tile error',{provider:provider.name,count:errors,url:event&&event.tile?event.tile.src:null},'warn');
    if(errors>=4){
     if(index+1<tileProviders.length)startTileProvider(index+1);
     else showOfflineMap();
    }
   });

   setTimeout(function(){
    if(providerAttempt!==attempt||tileLoaded)return;
    if(index+1<tileProviders.length)startTileProvider(index+1);
    else showOfflineMap();
   },5000);
  }

  const points=[];
  function circle(point,color,size,label,permanent){
   if(!point)return;
   const coordinates=[point.latitude,point.longitude];
   points.push(coordinates);
   if(permanent)L.circleMarker(coordinates,{radius:size/2+8,color:color,weight:2,opacity:.38,fillColor:color,fillOpacity:.16,interactive:false}).addTo(map);
   const marker=L.circleMarker(coordinates,{radius:size/2,color:'#fff',weight:3,fillColor:color,fillOpacity:1});
   marker.bindTooltip(label,permanent?{permanent:true,direction:'top',offset:[0,-10],className:'vera-hospital-label'}:{direction:'top'}).addTo(map);
  }

  circle(state.hospital,'#33BBFF',22,'Больница',true);
  circle(state.vehicle,'#16A36A',18,'Машина');

  let routeLayer=null;
  function drawRoute(coordinates,fallback){
   if(routeLayer)map.removeLayer(routeLayer);
   routeLayer=L.polyline(coordinates,{
    color:'#168BD2',
    weight:fallback?5:6,
    opacity:fallback?.82:.94,
    dashArray:fallback?'8 8':null
   }).addTo(map);
  }

  if(points.length===1)map.setView(points[0],15,{animate:false});
  else if(points.length>1)map.fitBounds(points,{padding:[54,54],maxZoom:15,animate:false});

  if(state.vehicle&&state.hospital){
   const a=state.vehicle,b=state.hospital;
   drawRoute([[a.latitude,a.longitude],[b.latitude,b.longitude]],true);
   const routeUrl='https://router.project-osrm.org/route/v1/driving/'+a.longitude+','+a.latitude+';'+b.longitude+','+b.latitude+'?overview=full&geometries=geojson';
   report('OSRM request',{method:'GET',url:'https://router.project-osrm.org/route/v1/driving/[COORDINATES_REDACTED]',query:{overview:'full',geometries:'geojson'}});
   fetch(routeUrl)
    .then(function(response){report('OSRM response',{status:response.status,status_text:response.statusText},response.ok?'info':'error');return response.ok?response.json():Promise.reject(new Error('HTTP '+response.status))})
    .then(function(body){const raw=body.routes&&body.routes[0]&&body.routes[0].geometry.coordinates;if(!raw)throw new Error('Route geometry is absent');const coordinates=raw.map(function(point){return [point[1],point[0]]});drawRoute(coordinates,false);report('road route loaded',{points_count:coordinates.length})})
    .catch(function(error){report('OSRM error; keeping bundled straight route',{message:String(error)},'warn')});
  }

  // The bundled engine, markers, and fallback route are ready immediately.
  // Raster tiles are progressive enhancement and never block this screen.
  hideStatus();
  startTileProvider(0);
  setTimeout(function(){map.invalidateSize(false)},0);
  report('offline map ready',{points_count:points.length});
 }

 startMap();
})();
</script></body></html>`;
}
