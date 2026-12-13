(()=>{const calls={polylines:0,markers:0,circles:0,ds:null,types:[],traffic:null};window.__gm=calls;
class LatLng{constructor(a,b){this.a=a;this.b=b}lat(){return this.a}lng(){return this.b}}
class MapC{constructor(el,o){this.el=el;this.z=o.zoom;this.c=new LatLng(o.center.lat,o.center.lng);el.setAttribute('data-gm','1');this.ls={}}
 setCenter(p){this.c=new LatLng(p.lat,p.lng)}setZoom(z){this.z=z}getZoom(){return this.z}getCenter(){return this.c}panTo(p){this.c=new LatLng(p.lat,p.lng)}fitBounds(){}setMapTypeId(t){calls.types.push(t)}setOptions(){}
 addListener(e,f){(this.ls[e]=this.ls[e]||[]).push(f);return{}}}
class OV{setMap(m){this._m=m;if(m){this.getPanes=()=>({overlayMouseTarget:document.body});this.onAdd&&this.onAdd();this.draw&&this.draw()}else this.onRemove&&this.onRemove()}getProjection(){return{fromLatLngToDivPixel:()=>({x:20,y:20}),fromContainerPixelToLatLng:()=>new LatLng(22.4,87.3)}}}
class Mk{constructor(o){calls.markers++;this.o=o}setMap(){}setPosition(){}setTitle(){}addListener(){return{}}}
class Ci{constructor(){calls.circles++}setMap(){}setCenter(){}setRadius(){}}
class Pl{constructor(){calls.polylines++}setMap(){}setOptions(){}addListener(){return{}}}
class IW{constructor(o){this.c=o.content}open(){window.__iw=this.c}close(){}setContent(c){this.c=c}}
class LB{extend(){}}class Pt{constructor(x,y){this.x=x;this.y=y}}
class Geo{geocode(req,cb){setTimeout(()=>{if(req.address)cb([{formatted_address:'Kharagpur, West Bengal, India',geometry:{location:new LatLng(22.33,87.31)}}],'OK');else cb([{formatted_address:'x',address_components:[{long_name:'Hijli',types:['sublocality_level_1']},{long_name:'Kharagpur',types:['locality']},{long_name:'West Bengal',types:['administrative_area_level_1']}]}],'OK')},5)}}
class DS{route(req,cb){calls.ds=req;setTimeout(()=>cb({routes:[{overview_path:[new LatLng(22.45,87.32),new LatLng(22.46,87.32),new LatLng(22.5,87.3)],legs:[{distance:{value:12000},duration:{value:900},end_location:new LatLng(22.5,87.3),steps:[{instructions:'Head <b>north</b> on <b>Main Rd</b>',distance:{value:600},start_location:new LatLng(22.45,87.32),maneuver:''},{instructions:'Turn <b>left</b> onto <b>Station Rd</b><div style="font-size:0.9em">Pass by Shop</div>',distance:{value:400},start_location:new LatLng(22.46,87.32),maneuver:'turn-left'}]}]}]},'OK'),5)}}
class TL{setMap(m){this.m=m;calls.traffic=!!m}getMap(){return this.m}}
window.google={maps:{importLibrary:async()=>({}),Map:MapC,OverlayView:OV,Marker:Mk,Circle:Ci,Polyline:Pl,InfoWindow:IW,LatLngBounds:LB,LatLng,Point:Pt,Geocoder:Geo,DirectionsService:DS,TrafficLayer:TL,SymbolPath:{CIRCLE:0},event:{addListenerOnce:(g,e,f)=>f(),trigger(){}}}};
window.__gmok&&window.__gmok();})();
