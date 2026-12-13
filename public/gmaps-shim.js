(function(){
const G=google.maps,P=a=>({lat:a[0],lng:a[1]});let openIw=null;const closeAll=()=>{if(openIw){openIw.close();openIw=null}};
const STY=[{elementType:'geometry',stylers:[{color:'#1d2127'}]},{elementType:'labels.text.stroke',stylers:[{color:'#16181B'}]},{elementType:'labels.text.fill',stylers:[{color:'#8f98a3'}]},{featureType:'road',elementType:'geometry',stylers:[{color:'#2f353c'}]},{featureType:'road.highway',elementType:'geometry',stylers:[{color:'#4a4030'}]},{featureType:'road.highway',elementType:'geometry.stroke',stylers:[{color:'#FFB020'},{weight:.4}]},{featureType:'water',elementType:'geometry',stylers:[{color:'#0e1a24'}]},{featureType:'poi',elementType:'geometry',stylers:[{color:'#222831'}]},{featureType:'poi.park',elementType:'geometry',stylers:[{color:'#1b2a22'}]},{featureType:'transit',stylers:[{visibility:'off'}]},{featureType:'administrative',elementType:'geometry.stroke',stylers:[{color:'#3a424b'}]}];
class HM extends G.OverlayView{constructor(ll,html,sz){super();this.ll=ll;this.html=html;this.sz=sz||[28,28];this.d=null}
 onAdd(){this.d=document.createElement('div');this.d.style.cssText='position:absolute;width:'+this.sz[0]+'px;height:'+this.sz[1]+'px;margin:-'+this.sz[1]/2+'px 0 0 -'+this.sz[0]/2+'px;pointer-events:none';this.d.innerHTML=this.html;this.getPanes().overlayMouseTarget.appendChild(this.d)}
 draw(){const p=this.getProjection();if(!p||!this.d)return;const q=p.fromLatLngToDivPixel(new G.LatLng(this.ll[0],this.ll[1]));if(q){this.d.style.left=q.x+'px';this.d.style.top=q.y+'px'}}
 onRemove(){if(this.d){this.d.remove();this.d=null}}
 setLatLng(ll){this.ll=ll;this.draw()}}
class Lyr{addTo(t){this._t=t;if(t&&t._l){t._l.push(this);if(t._m)this._add(t._m)}else if(t)this._add(t);return this}
 remove(){this._rm();if(this._t&&this._t._l){const i=this._t._l.indexOf(this);if(i>=0)this._t._l.splice(i,1)}return this}}
class Bd{constructor(pts){this.b=new G.LatLngBounds();(pts||[]).forEach(p=>this.b.extend(Array.isArray(p)?P(p):p))}}
class Mk extends Lyr{constructor(ll,o){super();this.ll=ll;this.o=o||{};this.h=null;this.g=null;this.iw=null}
 _add(m){this.m=m;if(this.o.icon&&this.o.icon.html){this.h=new HM(this.ll,this.o.icon.html,this.o.icon.size);this.h.setMap(m._g)}else{this.g=new G.Marker({position:P(this.ll),map:m._g,zIndex:this.o.zIndexOffset||0});if(this.pc)this._bind()}}
 _rm(){if(this.h)this.h.setMap(null);if(this.g)this.g.setMap(null);if(this.iw)this.iw.close();this.h=this.g=null}
 setLatLng(ll){this.ll=ll;if(this.h)this.h.setLatLng(ll);if(this.g)this.g.setPosition(P(ll));return this}
 bindPopup(c){this.pc=c;if(this.g)this._bind();return this}
 _bind(){if(!this.iw)this.iw=new G.InfoWindow({content:this.pc});else this.iw.setContent(this.pc);if(!this._ls){this._ls=true;this.g.addListener('click',()=>this.openPopup())}}
 openPopup(){if(!this.iw&&this.pc&&this.g)this._bind();if(this.iw&&this.g){closeAll();this.iw.open({map:this.m._g,anchor:this.g});openIw=this.iw}return this}
 setPopupContent(c){this.pc=c;if(this.iw)this.iw.setContent(c);return this}}
class Cm extends Lyr{constructor(ll,o){super();this.ll=ll;this.o=o||{}}
 _add(m){this.m=m;this.g=new G.Marker({position:P(this.ll),map:m._g,title:this.tt||'',icon:{path:G.SymbolPath.CIRCLE,scale:this.o.radius||6,fillColor:this.o.fillColor||this.o.color||'#FFB020',fillOpacity:this.o.fillOpacity==null?.6:this.o.fillOpacity,strokeColor:this.o.color||'#ffffff',strokeWeight:this.o.weight==null?1.5:this.o.weight}});if(this.pc)this._pop()}
 _rm(){if(this.g)this.g.setMap(null);if(this.iw)this.iw.close();this.g=null}
 bindPopup(c){this.pc=c;if(this.g)this._pop();return this}
 _pop(){this.iw=new G.InfoWindow({content:this.pc});this.g.addListener('click',()=>{closeAll();this.iw.open({map:this.m._g,anchor:this.g});openIw=this.iw})}
 bindTooltip(t){this.tt=t;if(this.g)this.g.setTitle(t);return this}
 setLatLng(ll){this.ll=ll;if(this.g)this.g.setPosition(P(ll));return this}}
class Ci extends Lyr{constructor(ll,o){super();this.ll=ll;this.o=o||{}}
 _add(m){this.g=new G.Circle({map:m._g,center:P(this.ll),radius:this.o.radius||0,strokeColor:this.o.color||'#FFB020',strokeWeight:this.o.weight||1,strokeOpacity:.8,fillColor:this.o.color||'#FFB020',fillOpacity:this.o.fillOpacity==null?.1:this.o.fillOpacity,clickable:false})}
 _rm(){if(this.g)this.g.setMap(null);this.g=null}
 setLatLng(ll){this.ll=ll;if(this.g)this.g.setCenter(P(ll));return this}
 setRadius(r){this.o.radius=r;if(this.g)this.g.setRadius(r);return this}}
class Pl extends Lyr{constructor(pts,o){super();this.pts=pts;this.o=o||{};this.cb=[]}
 _add(m){this.g=new G.Polyline({map:m._g,path:this.pts.map(P),strokeColor:this.o.color||'#FFB020',strokeWeight:this.o.weight||4,strokeOpacity:this.o.opacity==null?1:this.o.opacity,clickable:this.cb.length>0});this.cb.forEach(f=>this.g.addListener('click',f))}
 _rm(){if(this.g)this.g.setMap(null);this.g=null}
 on(e,f){if(e=='click'){this.cb.push(f);if(this.g){this.g.setOptions({clickable:true});this.g.addListener('click',f)}}return this}
 getBounds(){return new Bd(this.pts)}}
class Lg{constructor(){this._l=[]}addTo(m){this._m=m;return this}clearLayers(){this._l.slice().forEach(l=>l.remove());this._l=[]}}
class Mp{constructor(id,o){this.el=document.getElementById(id);this._g=new G.Map(this.el,{center:{lat:22.5,lng:79},zoom:5,disableDefaultUI:true,gestureHandling:'greedy',clickableIcons:false,styles:STY,keyboardShortcuts:false,backgroundColor:'#16181B'});this.h={};
  this.pw=new G.OverlayView();this.pw.onAdd=()=>{};this.pw.draw=()=>{};this.pw.onRemove=()=>{};this.pw.setMap(this._g);this._lp()}
 setView(ll,z){const g=this._g;if(z!=null&&g.getZoom()!==z){g.setCenter(P(ll));g.setZoom(z)}else g.panTo(P(ll));return this}
 flyTo(ll,z){const g=this._g;g.panTo(P(ll));if(z!=null)g.setZoom(z);return this}
 fitBounds(b,o){o=o||{};const pd=o.padding?Math.max(o.padding[0],o.padding[1]):0;this._g.fitBounds(b.b,pd);if(o.maxZoom)G.event.addListenerOnce(this._g,'idle',()=>{if(this._g.getZoom()>o.maxZoom)this._g.setZoom(o.maxZoom)});return this}
 getCenter(){const c=this._g.getCenter();return{lat:c.lat(),lng:c.lng()}}
 getZoom(){return this._g.getZoom()}
 invalidateSize(){G.event.trigger(this._g,'resize');return this}
 zoomIn(){this._g.setZoom(this._g.getZoom()+1)}zoomOut(){this._g.setZoom(this._g.getZoom()-1)}
 closePopup(){closeAll()}removeLayer(l){if(l&&l.remove)l.remove()}
 on(e,f){const g=this._g,ll=x=>({latlng:{lat:x.latLng.lat(),lng:x.latLng.lng()}});
  if(e=='click')g.addListener('click',x=>f(ll(x)));else if(e=='contextmenu'){g.addListener('rightclick',x=>f(ll(x)));this.h.cm=f}
  else if(e=='dragstart')g.addListener('dragstart',()=>f());else if(e=='moveend')g.addListener('idle',()=>f());return this}
 _lp(){let t=null,sx=0,sy=0;const el=this.el,cancel=()=>{clearTimeout(t);t=null};
  el.addEventListener('pointerdown',e=>{if(e.pointerType=='mouse')return;sx=e.clientX;sy=e.clientY;cancel();t=setTimeout(()=>{const pr=this.pw.getProjection();if(!pr||!this.h.cm)return;const r=el.getBoundingClientRect(),ll=pr.fromContainerPixelToLatLng(new G.Point(sx-r.left,sy-r.top));if(ll)this.h.cm({latlng:{lat:ll.lat(),lng:ll.lng()}})},600)},true);
  el.addEventListener('pointermove',e=>{if(t&&Math.hypot(e.clientX-sx,e.clientY-sy)>10)cancel()},true);['pointerup','pointercancel','pointerleave'].forEach(n=>el.addEventListener(n,cancel,true))}
 _type(u){const g=this._g;if(/arcgisonline/.test(u))g.setMapTypeId('hybrid');else{g.setMapTypeId('roadmap');g.setOptions({styles:/dark_all/.test(u)?STY:[]})}}}
window.__GL={__shim:true,map:(id,o)=>new Mp(id,o),tileLayer:(u)=>({addTo(m){m._type(u);return this},on(){return this},remove(){}}),layerGroup:()=>new Lg(),marker:(ll,o)=>new Mk(ll,o),circleMarker:(ll,o)=>new Cm(ll,o),circle:(ll,o)=>new Ci(ll,o),polyline:(p,o)=>new Pl(p,o),latLngBounds:p=>new Bd(p),divIcon:o=>({html:o.html,size:o.iconSize}),control:{scale:()=>({addTo(){}}),zoom:()=>({addTo(){}})},DomEvent:{disableClickPropagation(){}}};
})();
