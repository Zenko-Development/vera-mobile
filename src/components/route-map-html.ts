export type MapPoint = { latitude: number; longitude: number };

const MAPLIBRE_VERSION = '5.15.0';

export function buildRouteMapHtml({ vehicle, hospital, dark }: { vehicle: MapPoint | null; hospital: MapPoint | null; dark: boolean }) {
  const data = JSON.stringify({ vehicle, hospital, dark }).replace(/</g, '\\u003c');
  const background = dark ? '#0b0b0b' : '#f4f4f4';
  const foreground = dark ? '#f5f5f5' : '#171717';

  return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css">
<style>
html,body,#map{width:100%;height:100%;margin:0;overflow:hidden}
body,#map{background:${background}}
.maplibregl-control-container{display:none!important}
.vera-status{position:absolute;z-index:10;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:${background};color:${foreground};font:600 15px/1.4 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:center;transition:opacity .18s ease}
.vera-status--hidden{opacity:0;pointer-events:none}
.vera-status--error{background:${background}}
.vera-marker{border:3px solid #fff;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,.25);box-sizing:border-box}
.vera-marker--hospital{box-shadow:0 0 0 7px rgba(51,187,255,.22),0 2px 8px rgba(0,0,0,.25)}
</style>
</head><body><div id="map"></div><div id="status" class="vera-status">Загрузка карты…</div>
<script>
(function(){
 const state=${data};
 const maplibreUrl='https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js';
 const styleUrl=state.dark?'https://tiles.openfreemap.org/styles/dark':'https://tiles.openfreemap.org/styles/positron';
 const status=document.getElementById('status');
 let mapLoaded=false;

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
  status.className='vera-status vera-status--hidden';
 }

 window.addEventListener('error',function(event){
  report('map script error',{message:String(event.message||'Unknown script error'),source:event.filename||null,line:event.lineno||null},'error');
 });
 window.addEventListener('unhandledrejection',function(event){
  report('map promise error',{message:String(event.reason&&event.reason.message||event.reason||'Unknown promise error')},'error');
 });

 function startMap(){
  if(!window.maplibregl){
   showError('Не удалось загрузить карту. Проверьте подключение к интернету.');
   report('MapLibre unavailable',{url:maplibreUrl},'error');
   return;
  }
  if(typeof maplibregl.supported==='function'&&!maplibregl.supported()){
   showError('Карта не поддерживается системным браузером планшета.');
   report('WebGL unavailable',{},'error');
   return;
  }

  report('map resources configured',{requests:[
   {method:'GET',url:'https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css',headers:{},body:null},
   {method:'GET',url:maplibreUrl,headers:{},body:null},
   {method:'GET',url:styleUrl,headers:{},body:null,note:'OpenFreeMap style and map resources; no API key'}
  ]});

  let map;
  try{
   map=new maplibregl.Map({
    container:'map',
    style:styleUrl,
    center:[60.6057,56.8389],
    zoom:12,
    attributionControl:false,
    dragRotate:false,
    pitchWithRotate:false,
    fadeDuration:0
   });
  }catch(error){
   showError('Не удалось запустить карту на этом устройстве.');
   report('map initialization error',{message:String(error&&error.message||error)},'error');
   return;
  }

  map.touchZoomRotate.disableRotation();
  map.on('error',function(event){
   report('map error',{message:event&&event.error?String(event.error.message||event.error):'Unknown map error'},'error');
  });

  const points=[];
  function circle(point,color,size,kind){
   if(!point)return;
   const coordinates=[point.longitude,point.latitude];
   points.push(coordinates);
   const element=document.createElement('div');
   element.className='vera-marker'+(kind?' vera-marker--'+kind:'');
   element.style.width=size+'px';
   element.style.height=size+'px';
   element.style.background=color;
   new maplibregl.Marker({element:element,anchor:'center'}).setLngLat(coordinates).addTo(map);
  }

  circle(state.hospital,'#33BBFF',22,'hospital');
  circle(state.vehicle,'#16A36A',18,'vehicle');

  function routeFeature(coordinates){
   return {type:'Feature',properties:{},geometry:{type:'LineString',coordinates:coordinates}};
  }

  function drawRoute(coordinates,fallback){
   const source=map.getSource('vera-route');
   if(source){
    source.setData(routeFeature(coordinates));
    return;
   }
   map.addSource('vera-route',{type:'geojson',data:routeFeature(coordinates)});
   map.addLayer({
    id:'vera-route',
    type:'line',
    source:'vera-route',
    layout:{'line-cap':'round','line-join':'round'},
    paint:{
     'line-color':'#33BBFF',
     'line-width':fallback?5:6,
     'line-opacity':fallback?.85:.92,
     ...(fallback?{'line-dasharray':[2,2]}:{})
    }
   });
  }

  map.on('load',function(){
   mapLoaded=true;
   hideStatus();
   report('map loaded',{style:styleUrl,points_count:points.length,maplibre_version:maplibregl.version});

   if(points.length===1){
    map.jumpTo({center:points[0],zoom:15});
   }else if(points.length>1){
    const bounds=new maplibregl.LngLatBounds(points[0],points[0]);
    points.slice(1).forEach(function(point){bounds.extend(point)});
    map.fitBounds(bounds,{padding:54,maxZoom:15,duration:0});
   }

   if(!state.vehicle||!state.hospital)return;
   const a=state.vehicle,b=state.hospital;
   const fallbackLine=function(){drawRoute([[a.longitude,a.latitude],[b.longitude,b.latitude]],true)};
   const routeUrl='https://router.project-osrm.org/route/v1/driving/'+a.longitude+','+a.latitude+';'+b.longitude+','+b.latitude+'?overview=full&geometries=geojson';
   report('OSRM request',{method:'GET',url:'https://router.project-osrm.org/route/v1/driving/[COORDINATES_REDACTED]',query:{overview:'full',geometries:'geojson'},headers:{},body:null});
   fetch(routeUrl)
    .then(function(response){report('OSRM response',{status:response.status,status_text:response.statusText},response.ok?'info':'error');return response.ok?response.json():Promise.reject(new Error('HTTP '+response.status))})
    .then(function(body){const coordinates=body.routes&&body.routes[0]&&body.routes[0].geometry.coordinates;if(!coordinates)throw new Error('Route geometry is absent');report('OSRM response body',{routes_count:body.routes?body.routes.length:0,geometry:'[COORDINATES_REDACTED]'});drawRoute(coordinates,false)})
    .catch(function(error){report('OSRM error',{message:String(error)},'error');fallbackLine()});
  });

  setTimeout(function(){
   if(mapLoaded)return;
   showError('Карта загружается слишком долго. Проверьте подключение к интернету.');
   report('map load timeout',{style:styleUrl},'error');
  },15000);
 }

 const script=document.createElement('script');
 script.src=maplibreUrl;
 script.onload=startMap;
 script.onerror=function(){
  showError('Не удалось загрузить карту. Проверьте подключение к интернету.');
  report('MapLibre load error',{url:maplibreUrl},'error');
 };
 document.head.appendChild(script);
})();
</script></body></html>`;
}
