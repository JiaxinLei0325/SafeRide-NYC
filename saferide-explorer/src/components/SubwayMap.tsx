import {useEffect,useState} from 'react';
import {Canvas} from 'leaflet';
Canvas.mergeOptions({tolerance:10});
import {MapContainer,GeoJSON,CircleMarker,Tooltip,Popup,useMap,useMapEvents} from 'react-leaflet';
import {Plus,Minus,LocateFixed} from 'lucide-react';
import type {Geography,Station,Row,Resource} from '../types/data';
import {aggregate,routeColors,serviceRoute} from '../lib/data';
export type Layer='network'|'incidents'|'ridership'|'rate';
const center:[number,number]=[40.735,-73.96];
function Controller({station,reset,onZoom}:{station:Station|null;reset:number;onZoom:(n:number)=>void}){const map=useMap();useEffect(()=>{if(station)map.flyTo([station.lat,station.lng],15,{duration:.8})},[station,map]);useEffect(()=>{if(reset)map.flyTo(center,11)},[reset,map]);useEffect(()=>{const observer=new ResizeObserver(()=>map.invalidateSize());observer.observe(map.getContainer());return ()=>observer.disconnect()},[map]);useMapEvents({zoomend:()=>onZoom(map.getZoom())});return <div className="map-controls"><button aria-label="Zoom in" onClick={()=>map.zoomIn()}><Plus size={19}/></button><button aria-label="Zoom out" onClick={()=>map.zoomOut()}><Minus size={19}/></button><button aria-label="Reset map view" onClick={()=>map.flyTo(center,11)}><LocateFixed size={19}/></button></div>}
export function RouteBadges({routes}:{routes:string[]}){return <span className="badges">{routes.map(r=><span key={r} style={{background:routeColors[r]??'#6b7280',color:['N','Q','R','W'].includes(r)?'#252525':'white'}}>{r}</span>)}</span>}
const groupCache=new WeakMap<Row[],Map<string,Row[]>>()
const statCache=new WeakMap<Row[],Map<string,ReturnType<typeof aggregate>>>()
/** Group rows by station once per dataset (instead of filtering every row for every station on each render). */
export function stationStats(stations:Station[],rows:Row[]){let g=groupCache.get(rows);if(!g){g=new Map();for(const r of rows){const k=r.station_complex_id;const list=g.get(k);if(list)list.push(r);else g.set(k,[r])}groupCache.set(rows,g)}
 let s=statCache.get(rows);if(!s){s=new Map();statCache.set(rows,s)}
 for(const st of stations){if(!s.has(st.id))s.set(st.id,aggregate(g.get(st.id)??[]))}
 return new Map(stations.map(st=>[st.id,s!.get(st.id)!]))}
/** Color scale tops out at the 95th percentile, so one extreme station does not wash out the rest. */
export function scaleMax(stations:Station[],rows:Row[],layer:Layer){if(layer==='network')return 1
 const v=[...stationStats(stations,rows).values()].map(a=>a[layer]).filter((n):n is number=>n!==null&&Number.isFinite(n)).sort((a,b)=>a-b)
 if(!v.length)return 1;const p=v[Math.min(v.length-1,Math.floor(0.95*(v.length-1)))];return p>0?p:Math.max(v[v.length-1],1)}
export default function SubwayMap({geo,stations,selected,onSelect,rows,layer,route,reset,resources}:{geo:Geography;stations:Station[];selected:Station|null;onSelect:(s:Station)=>void;rows:Row[];layer:Layer;route:string;reset:number;resources:Resource[]}){
 const [zoom,setZoom]=useState(11);const stats=stationStats(stations,rows);const max=scaleMax(stations,rows,layer);const colors=['#dbeafe','#93c5fd','#3b82f6','#1d4ed8','#172554'];
 return <MapContainer center={center} zoom={11} minZoom={9} maxZoom={18} zoomControl={false} className="subway-map" preferCanvas><Controller station={selected} reset={reset} onZoom={setZoom}/>{geo.boroughs&&<GeoJSON data={geo.boroughs} style={{color:'#cbd3d4',weight:1,fillColor:'#f7f8f5',fillOpacity:1}} onEachFeature={(f,l)=>l.bindTooltip(f.properties?.boroname??'NYC',{sticky:true,className:'borough-tooltip'})}/>}{geo.lines&&<GeoJSON key={route} data={geo.lines} filter={f=>!route||(serviceRoute(String(f.properties?.service??''))===route)} style={f=>({color:routeColors[serviceRoute(String(f?.properties?.service??''))]??'#778591',weight:zoom>13?4:2.7,opacity:.72})}/>}{stations.map(s=>{const a=stats.get(s.id)!;const value=layer==='network'?null:a[layer];const active=selected?.id===s.id;const color=layer==='network'?'#fff':value===null?'#d2d7de':colors[Math.min(4,Math.floor(value/max*4))];return <CircleMarker key={s.id} center={[s.lat,s.lng]} radius={active?9:zoom>13?6:4} pathOptions={{color:active?'#1157d5':'#536471',weight:active?3:1.3,fillColor:color,fillOpacity:1}} eventHandlers={{click:()=>onSelect(s)}}><Tooltip direction="top" permanent={zoom>=16} opacity={1} className="station-tooltip"><div className="preview"><strong>{s.name}</strong><div>{s.borough} · <RouteBadges routes={s.routes}/></div><p>Crimes against riders: {a.incidents??'Unavailable'}<br/>Est. entries: {a.ridership?.toLocaleString()??'Unavailable'}<br/>Incidents / million: {a.rate?.toFixed(2)??'Unavailable'}</p><small>{a.dates.length?`${a.dates[0]} – ${a.dates.at(-1)}`:'Research data pending'} · {a.paired}/{a.rows} matched records</small></div></Tooltip></CircleMarker>})}{resources.map((r,i)=><CircleMarker key={'r'+i} center={[r.lat,r.lng]} radius={7} pathOptions={{color:'#0f766e',fillColor:'#ccfbf1',fillOpacity:1}}><Popup><strong>{r.name}</strong><p>{r.category}</p><p>Source: {r.source}</p><small>Community support resource; no causal relationship with reported incidents is implied.</small></Popup></CircleMarker>)}</MapContainer>
}
