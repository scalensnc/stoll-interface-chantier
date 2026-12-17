"use strict";

const donnees=JSON.parse(document.getElementById("donnees").textContent);
const $=id=>document.getElementById(id);
const nombres=new Intl.NumberFormat("fr-CH",{minimumFractionDigits:1,maximumFractionDigits:1});
const formatsM=new Intl.NumberFormat("fr-CH",{maximumFractionDigits:1});
const formatsPente=new Intl.NumberFormat("fr-CH",{minimumFractionDigits:2,maximumFractionDigits:2});
const cm=v=>v>0?"+"+nombres.format(v):nombres.format(v);
const metre=v=>formatsM.format(v)+" m";
const pct=v=>formatsPente.format(v)+" %";
const positionZero=d=>d===0?"Point zéro":metre(Math.abs(d))+(d<0?" en aval du zéro":" en amont du zéro");
const normalise=v=>v.toLowerCase().trim().replaceAll(/\s+/g,"");
const numero=$("numero");
const suggestions=$("suggestions");
const rangs=donnees.rangs;
const atlas=new Map(rangs.map(g=>[normalise(g.n),g]));
const indices=new Map(rangs.map(g=>[g.n,[normalise(g.n),...g.r.map(normalise)]]));
const canvas=$("plan");
const ctx=canvas.getContext("2d");
const couleurs={fond:"#162934",grille:"#24404e",axe:"#7f9aa6",traverse:"#78929e",zero:"#ff87e9",
  jaune:"#fff0a5",bleu:"#6ab8ff",blanc:"#edf8fa",vert:"#73e4b3",orange:"#ffb65e",
  descente:"#65b5ff",remontee:"#ff716b",plate:"#adb9bf"};
const cleStockage="stoll.suspentes."+donnees.version;
const cleAncienne="stoll.suspentes.2026-12-10";
const {cible,marge,min,max}=donnees.pente;
$("scenario").textContent="Pente "+pct(cible)+" ± "+formatsPente.format(marge)+" pt · "+formatsPente.format(min)+" à "+pct(max);
const touches=new Map();
const repereEcran=[];
let selection=null,suspente=0,position=null,suivi=null,simulation=false,ficheReduite=false;
let viewport={w:0,h:0,dpi:1,x:0,y:0,s:1},vueCadree="ensemble",rendu=false,glisse=false;

function lireProgression(cle) {
  try { return new Set(JSON.parse(localStorage.getItem(cle)||"[]")); }
  catch { return new Set(); }
}
let reglees=lireProgression(cleStockage), anciennes=lireProgression(cleAncienne);
const cleSuspente=(g,p)=>g.n+"/"+p[0];
const bords=limites(rangs.map(g=>g.axe));

function element(tag,texte,classe) {
  const e=document.createElement(tag);
  if(texte!==undefined)e.textContent=texte;
  if(classe)e.className=classe;
  return e;
}
function trouver(saisie) {
  const terme=normalise(saisie);
  if(!terme)return [];
  const exact=atlas.get(terme);
  const trouve=rangs.filter(g=>g!==exact&&indices.get(g.n).some(v=>v.startsWith(terme)));
  return exact?[exact,...trouve]:trouve;
}
function messageRecherche(t) {
  $("message-recherche").textContent=t;
  $("message-recherche").hidden=!t;
}
function montrerSuggestions() {
  const liste=trouver(numero.value).slice(0,6);
  suggestions.replaceChildren(...liste.map(g=>{
    const b=element("button");
    b.type="button";
    b.append(element("strong",g.n),element("span",g.r.join(" / ")));
    b.addEventListener("click",()=>choisir(g));
    return b;
  }));
  suggestions.hidden=!liste.length;
}
function actualiserFiche() {
  $("fiche").hidden=!selection||ficheReduite;
  $("acces-rapide").hidden=!selection||!ficheReduite;
  actualiserMarge();
  invalider();
}
function choisir(g,{cadrer=true}={}) {
  selection=g;
  const premiere=g.s.findIndex(p=>p[4]!==0&&!reglees.has(cleSuspente(g,p)));
  suspente=premiere<0?0:premiere;
  numero.value=g.n;
  numero.blur();
  ficheReduite=false;
  $("liste-complete").open=false;
  suggestions.hidden=true;
  messageRecherche("");
  if(location.protocol==="https:"||location.protocol==="http:"){
    const url=new URL(location.href);
    url.searchParams.set("gouttiere",g.n);
    history.replaceState(null,"",url);
  }
  mettreFiche();
  if(cadrer)vueGouttiere();
}
function choisirSuspente(i,centrer=false) {
  if(!selection||i<0||i>=selection.s.length)return;
  suspente=i;
  ficheReduite=false;
  mettreFiche();
  const p=selection.s[i];
  const cadre=cadreVisible(12), px=xEcran(p[2]),py=yEcran(p[3]);
  if(centrer||px<cadre.g||px>cadre.d||py<cadre.h||py>cadre.b)centrerPoint(p[2],p[3],centrer?10:viewport.s);
}
function mettreFiche() {
  if(!selection)return;
  const g=selection,p=g.s[suspente];
  const cle=cleSuspente(g,p), traite=reglees.has(cle);
  const mouvements=g.s.filter(s=>s[4]!==0);
  const terminees=mouvements.filter(s=>reglees.has(cleSuspente(g,s))).length;
  $("nom-gouttiere").textContent="Gouttière "+g.n;
  $("repere-gouttiere").textContent=g.r.join(" / ")+" · Zéro "+g.z;
  $("avancement").textContent=mouvements.length?terminees+"/"+mouvements.length+" réglées":"Aucune correction";
  const alertes=[];
  if(g.avalAVerifier)alertes.push("Évacuation aval à vérifier.");
  if(g.horsPlage)alertes.push(g.horsPlage+(g.horsPlage===1?" tronçon hors plage.":" tronçons hors plage."));
  $("alerte-gouttiere").textContent=alertes.join(" ");
  $("alerte-gouttiere").hidden=!alertes.length;
  const aval=g.aval;
  $("pente-aval").hidden=!aval;
  $("pente-aval").textContent=aval?"Aval du zéro vers "+aval.id+" · "+pct(aval.drop/aval.distance)+" sur "+metre(aval.distance):"";
  $("nom-suspente").textContent=p[0];
  $("info-suspente").textContent=positionZero(p[1]);
  $("correction").textContent=cm(p[4]);
  $("correction").parentElement.classList.toggle("moins",p[4]<0);
  $("action").textContent=p[4]>0?"Remonter la suspente":p[4]<0?"Descendre la suspente":"Conserver la cote";
  const pente=$("pente-troncon");
  pente.hidden=p[5]===null;
  pente.textContent=p[5]===null?"":"Vers "+g.s[suspente-1][0]+" · "+pct(p[5])+" → "+pct(p[6])+(p[7]?" · Hors plage":"");
  pente.classList.toggle("hors-plage",p[7]);
  $("alerte-ancienne-marque").hidden=traite||!anciennes.has(cle);
  $("rapide-suspente").textContent=p[0]+" · Gouttière "+g.n;
  $("rapide-correction").textContent=cm(p[4])+" cm";
  $("precedente").disabled=suspente===0;
  $("suivante").disabled=suspente===g.s.length-1;
  $("reglee").setAttribute("aria-pressed",String(traite));
  $("reglee").disabled=p[4]===0;
  $("reglee").textContent=traite?"Réglée · Annuler":p[4]===0?"Aucun réglage":"Marquer réglée";
  mettreListeSuspentes();
  actualiserFiche();
}
function mettreListeSuspentes() {
  const g=selection;
  const liste=$("suspentes"),scroll=liste.scrollTop;
  const filtre=$("a-regler").checked;
  const lignes=[];
  let selectionnee;
  for(const [i,s] of g.s.entries()){
    if(filtre&&s[4]===0)continue;
    const li=element("li"),b=element("button");
    b.type="button";
    b.setAttribute("aria-current",String(i===suspente));
    const status=reglees.has(cleSuspente(g,s));
    b.append(element("strong",s[0]),element("span",status?"Réglée":s[1]===0?"Zéro":metre(s[1]),status?"fait":"meta-suspente"),
      element("span",cm(s[4]),"valeur"));
    b.addEventListener("click",()=>{
      $("liste-complete").open=false;
      choisirSuspente(i,true);
      const cible=$("reglee").disabled?$("liste-complete").querySelector("summary"):$("reglee");
      cible.focus({preventScroll:true});
    });
    li.append(b);
    lignes.push(li);
    if(i===suspente)selectionnee=li;
  }
  liste.replaceChildren(...(lignes.length?lignes:[element("li","Aucune suspente à régler.","vide")]));
  liste.scrollTop=scroll;
  if(selectionnee&&$("liste-complete").open){
    const a=liste.getBoundingClientRect(),b=selectionnee.getBoundingClientRect();
    if(b.top<a.top)liste.scrollTop-=a.top-b.top;
    if(b.bottom>a.bottom)liste.scrollTop+=b.bottom-a.bottom;
  }
}
function marqueReglee() {
  if(!selection||selection.s[suspente][4]===0)return;
  const id=cleSuspente(selection,selection.s[suspente]);
  if(reglees.has(id))reglees.delete(id);else reglees.add(id);
  try { localStorage.setItem(cleStockage,JSON.stringify([...reglees])); }
  catch { messageRecherche("Le navigateur limite le stockage local. L’avancement sera gardé le temps de cette session."); }
  mettreFiche();
}
function limites(lignes) {
  const x=lignes.flatMap(l=>[l[0],l[2]]);
  const y=lignes.flatMap(l=>[l[1],l[3]]);
  return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
}
function cadreVisible(pad) {
  const barre=$("recherche-carte").getBoundingClientRect();
  const dock=$("fiche").hidden?$("acces-rapide"):$("fiche");
  const zone=dock.getBoundingClientRect();
  const haut=Math.max(pad,barre.bottom+12);
  const bas=dock.hidden?viewport.h-pad:Math.min(zone.top-12,viewport.h-pad);
  return {g:pad,d:viewport.w-Math.max(pad,56),h:haut,b:Math.max(haut+105,bas)};
}
function cadrer(bords,pad) {
  const [minX,minY,maxX,maxY]=bords;
  const u=cadreVisible(pad);
  viewport.s=Math.min((u.d-u.g)/Math.max(maxX-minX,5),(u.b-u.h)/Math.max(maxY-minY,5),100);
  placerCentre((minX+maxX)/2,(minY+maxY)/2,u);
}
function placerCentre(x,y,u) {
  viewport.x=x+(viewport.w-u.g-u.d)/2/viewport.s;
  viewport.y=y+(viewport.h-u.h-u.b)/2/viewport.s;
}
function centrerPoint(x,y,echelleMin) {
  vueCadree=null;
  viewport.s=Math.max(viewport.s,echelleMin);
  placerCentre(x,y,cadreVisible(16));
  invalider();
}
function actualiserMarge() {
  const dock=$("fiche").hidden?$("acces-rapide"):$("fiche");
  $("chantier").style.setProperty("--hauteur-fiche",dock.hidden?"0px":(dock.offsetHeight+8)+"px");
}
function vueEnsemble() {
  vueCadree="ensemble";
  cadrer(bords,Math.min(46,viewport.w*.10,viewport.h*.1));
  invalider();
}
function vueGouttiere() {
  if(!selection)return;
  vueCadree="gouttiere";
  cadrer(limites([selection.axe]),Math.min(39,viewport.w*.12,viewport.h*.11));
  invalider();
}
function xEcran(x) { return (x-viewport.x)*viewport.s+viewport.w/2; }
function yEcran(y) { return (y-viewport.y)*viewport.s+viewport.h/2; }
function zoom(facteur,x=viewport.w/2,y=viewport.h/2) {
  const ancien=viewport.s;
  const nouveau=Math.max(.35,Math.min(120,ancien*facteur));
  viewport.x+=(x-viewport.w/2)*(1/ancien-1/nouveau);
  viewport.y+=(y-viewport.h/2)*(1/ancien-1/nouveau);
  viewport.s=nouveau;vueCadree=null;
  invalider();
}
function invalider() {
  if(rendu)return;
  rendu=true;requestAnimationFrame(()=>{rendu=false;dessiner();});
}
function trait(x1,y1,x2,y2) { ctx.moveTo(x1,y1);ctx.lineTo(x2,y2); }
function chemin(lignes,couleur,largeur,opacity=1) {
  ctx.strokeStyle=couleur;ctx.lineWidth=largeur;ctx.globalAlpha=opacity;ctx.beginPath();
  for(const [ax,ay,bx,by] of lignes){
    const x1=xEcran(ax),y1=yEcran(ay),x2=xEcran(bx),y2=yEcran(by);
    if(Math.max(x1,x2)<-20||Math.min(x1,x2)>viewport.w+20||Math.max(y1,y2)<-20||Math.min(y1,y2)>viewport.h+20)continue;
    trait(x1,y1,x2,y2);
  }
  ctx.stroke();ctx.globalAlpha=1;
}
function grille() {
  const {w,h,s,x,y}=viewport;
  const pas=s<2?100:s<5?50:s<11?20:s<22?10:s<46?5:2;
  const a=x-w/2/s,b=x+w/2/s,c=y-h/2/s,d=y+h/2/s;
  ctx.lineWidth=.75;ctx.strokeStyle=couleurs.grille;ctx.beginPath();
  for(let k=Math.ceil(a/pas)*pas;k<=b;k+=pas)trait(xEcran(k),0,xEcran(k),h);
  for(let k=Math.ceil(c/pas)*pas;k<=d;k+=pas)trait(0,yEcran(k),w,yEcran(k));
  ctx.stroke();
}
function texteCarte(texte,x,y,couleur,centre=true,taille=12) {
  ctx.font="700 "+taille+"px system-ui";
  ctx.textAlign=centre?"center":"left";ctx.textBaseline="middle";
  ctx.strokeStyle=couleurs.fond;ctx.lineWidth=2.8;ctx.lineJoin="round";ctx.strokeText(texte,x,y);
  ctx.fillStyle=couleur;ctx.fillText(texte,x,y);
}
function dessinerPosition() {
  if(!position?.surPlan)return;
  const x=xEcran(position.x),y=yEcran(position.y),rayon=position.accuracy*viewport.s;
  if(x<-rayon-12||x>viewport.w+rayon+12||y<-rayon-12||y>viewport.h+rayon+12)return;
  ctx.beginPath();ctx.arc(x,y,Math.max(4,rayon),0,Math.PI*2);
  ctx.fillStyle="#4ba8ff18";ctx.fill();
  ctx.strokeStyle=couleurs.bleu;ctx.lineWidth=1;ctx.stroke();
  if(selection){
    const p=selection.s[suspente];
    ctx.setLineDash([5,5]);ctx.strokeStyle="#a7d4fd";ctx.beginPath();
    trait(x,y,xEcran(p[2]),yEcran(p[3]));ctx.stroke();ctx.setLineDash([]);
  }
  ctx.beginPath();ctx.arc(x,y,6.5,0,Math.PI*2);
  ctx.fillStyle="#267bd0";ctx.fill();ctx.strokeStyle=couleurs.blanc;ctx.lineWidth=2;ctx.stroke();
}
function dessinerSelection() {
  if(!selection)return;
  if(selection.horsPlage){
    const segments=selection.s.flatMap((p,i)=>p[7]?[[
      selection.s[i-1][2],selection.s[i-1][3],p[2],p[3],
    ]]:[]);
    chemin(segments,couleurs.orange,4);
  }
  for(const [i,p] of selection.s.entries()){
    const active=i===suspente,x=xEcran(p[2]),y=yEcran(p[3]);
    if(x<-42||x>viewport.w+42||y<-25||y>viewport.h+25)continue;
    const couleur=reglees.has(cleSuspente(selection,p))?couleurs.vert:p[1]===0?couleurs.zero:couleurs.jaune;
    ctx.beginPath();ctx.arc(x,y,active?6:3,0,Math.PI*2);
    ctx.fillStyle=active?couleurs.fond:couleur;ctx.fill();
    ctx.strokeStyle=couleur;ctx.lineWidth=active?2:1;ctx.stroke();
    if(viewport.s>=3.3||active){
      const droite=x<viewport.w-82;
      texteCarte(cm(p[4]),x+(droite?10:-27),y,active?couleurs.blanc:couleur,false,active?13:11);
    }
    repereEcran.push({i,x,y});
  }
  const [x,y]=selection.numero;
  const px=xEcran(x), py=yEcran(y);
  if(px>20&&px<viewport.w-20&&py>15&&py<viewport.h-15){
    const decalage=px>86?-45:76;
    texteCarte(selection.n,px+decalage,py,couleurs.jaune,true,14);
  }
}
function legendeCarte() {
  const cadre=cadreVisible(17),horizontal=13,bas=cadre.b-8,haut=cadre.h+4;
  texteCarte("N",20,haut,couleurs.blanc,true,12);
  ctx.fillStyle=couleurs.blanc;ctx.beginPath();ctx.moveTo(20,haut+8);ctx.lineTo(15,haut+21);ctx.lineTo(20,haut+18);ctx.lineTo(25,haut+21);ctx.closePath();ctx.fill();
  const cible=74/viewport.s;
  const puissance=10**Math.floor(Math.log10(cible));
  const longueur=[5,2,1].map(k=>k*puissance).find(v=>v<=cible)||puissance;
  const l=longueur*viewport.s;
  ctx.lineWidth=1;ctx.strokeStyle=couleurs.blanc;ctx.beginPath();
  trait(horizontal,bas-5,horizontal,bas);
  trait(horizontal,bas,horizontal+l,bas);
  trait(horizontal+l,bas,horizontal+l,bas-5);ctx.stroke();
  texteCarte(metre(longueur),horizontal,bas+10,couleurs.blanc,false,11);
}
const axes=rangs.map(g=>g.axe);
const couleursPentes=["remontee","plate","descente"];
const lignesPentes={remontee:[],plate:[],descente:[]};
const pentesParGouttiere=new Map(rangs.map(g=>{
  const segments=g.s.slice(1).map((p,i)=>{
    const avant=g.s[i];
    const pente=p[5];
    const sens=couleursPentes[Math.sign(pente)+1];
    const ligne=[avant[2],avant[3],p[2],p[3]];
    lignesPentes[sens].push(ligne);
    return {ligne,pente,sens};
  });
  return [g,segments];
}));
function dessinerPentesSelection() {
  if(!selection||viewport.s<15)return;
  for(const {ligne:[ax,ay,bx,by],pente,sens} of pentesParGouttiere.get(selection)){
    const x=(xEcran(ax)+xEcran(bx))/2, y=(yEcran(ay)+yEcran(by))/2;
    if(x<10||x>viewport.w-10||y<12||y>viewport.h-12)continue;
    if(Math.hypot(bx-ax,by-ay)*viewport.s<45)continue;
    texteCarte(pct(pente),x,y,couleurs[sens],true,10);
  }
}
function dessiner() {
  const {w,h,dpi}=viewport;
  if(!w||!h)return;
  repereEcran.length=0;
  ctx.setTransform(dpi,0,0,dpi,0,0);
  ctx.fillStyle=couleurs.fond;ctx.fillRect(0,0,w,h);
  grille();
  chemin(donnees.traverses,couleurs.traverse,.65,.64);
  chemin(axes,couleurs.axe,.8,.7);
  if(selection)chemin([selection.axe],couleurs.jaune,3.8);
  for(const sens of couleursPentes)chemin(lignesPentes[sens],couleurs[sens],1.25,selection ? .65 : 1);
  chemin(donnees.zeros,couleurs.zero,1.4,.88);
  if(viewport.s>=9){
    for(const [x,y,nom] of donnees.labelsZero){
      texteCarte(nom,xEcran(x),yEcran(y),couleurs.zero,true,11);
    }
  }
  if(viewport.s>=11){
    for(const g of rangs){
      const [x,y]=g.numero,px=xEcran(x),py=yEcran(y);
      if(px>=15&&px<viewport.w-15&&py>=8&&py<viewport.h-8)texteCarte(g.n,px,py,"#c7dce5",true,10);
    }
  }
  dessinerPentesSelection();
  dessinerSelection();
  dessinerPosition();
  legendeCarte();
}
function taille() {
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h||viewport.w===w&&viewport.h===h)return;
  const dpi=Math.min(window.devicePixelRatio||1,2);
  Object.assign(viewport,{w,h,dpi});
  canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi);
  if(vueCadree==="ensemble")vueEnsemble();
  else if(vueCadree==="gouttiere")vueGouttiere();
  else invalider();
}
function distanceSegment(x,y,ligne) {
  const [a,b,c,d]=ligne, dx=c-a,dy=d-b;
  const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(x-(a+t*dx),y-(b+t*dy));
}
function cliquerPlan(x,y) {
  const point=repereEcran.reduce((meilleur,p)=>{
    const d=Math.hypot(x-p.x,y-p.y);
    return d<meilleur.d?{i:p.i,d}:meilleur;
  },{d:12});
  if(point.i!==undefined){
    choisirSuspente(point.i);
    return;
  }
  const px=viewport.x+(x-viewport.w/2)/viewport.s;
  const py=viewport.y+(y-viewport.h/2)/viewport.s;
  let trouve=null,min=8/viewport.s;
  for(const g of rangs){
    const distance=distanceSegment(px,py,g.axe);
    if(distance<min){min=distance;trouve=g;}
  }
  if(trouve)choisir(trouve,{cadrer:false});
}
function coordEcran(e) {
  const b=canvas.getBoundingClientRect();
  return {x:e.clientX-b.left,y:e.clientY-b.top};
}
function wgsVersMN95(lat,lon) {
  // Formules approchées swisstopo, conversion planimétrique WGS84 → MN95.
  const a=(lat*3600-169028.66)/10000;
  const b=(lon*3600-26782.5)/10000;
  const e=2600072.37+211455.93*b-10938.51*b*a-.36*b*a*a-44.54*b*b*b;
  const n=1200147.07+308807.95*a+3745.25*b*b+76.63*a*a-194.56*b*b*a+119.79*a*a*a;
  return {e,n};
}
function etatGps(texte) {
  $("etat-gps").textContent=texte;
  $("etat-gps").hidden=!texte;
  $("centrer-gps").disabled=!position?.surPlan;
  invalider();
}
function positionRecue(p) {
  const {latitude,longitude,accuracy}=p.coords;
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy)) {
    gpsErreur({code:2});return;
  }
  const suisse=latitude>=45.5&&latitude<=48.3&&longitude>=5.5&&longitude<=11;
  if(!suisse){position=null;etatGps("Position GPS hors du chantier.");return;}
  const {e,n}=wgsVersMN95(latitude,longitude);
  positionSurPlan(e-donnees.origine[0],donnees.origine[1]-n,accuracy);
}
function positionSurPlan(x,y,accuracy) {
  const distances=rangs.map(g=>distanceSegment(x,y,g.axe));
  const proche=Math.min(...distances);
  position={x,y,accuracy,surPlan:proche<=150};
  if(!position.surPlan){etatGps("Position GPS hors du chantier · à env. "+metre(proche)+" du plan.");return;}
  const voisines=distances.filter(d=>d<=accuracy).length;
  const marge=voisines>1?" · Le cercle couvre "+voisines+" gouttières.":"";
  etatGps((simulation?"GPS simulé ±":"GPS ±")+metre(accuracy)+marge);
}
function gpsErreur(e) {
  if(e.code===1){
    arreterGps("Accès GPS refusé. Autorise la position dans le navigateur puis réessaie.");
    return;
  }
  position=null;
  etatGps(e.code===3?"GPS en attente. Réessaie dans une zone plus dégagée.":"Signal GPS indisponible pour le moment.");
}
function arreterGps(texte="") {
  if(suivi!==null)navigator.geolocation.clearWatch(suivi);
  suivi=null;position=null;simulation=false;
  $("gps-test").textContent="Simuler le GPS";
  $("gps").setAttribute("aria-pressed","false");
  $("gps").setAttribute("aria-label","Activer le GPS");
  $("gps").querySelector("span").textContent="GPS";
  etatGps(texte);
}
function basculerGps() {
  if(suivi!==null){arreterGps();return;}
  if(simulation)arreterGps();
  if(!window.isSecureContext||location.protocol==="file:"){
    etatGps("Ouvre la version HTTPS dans le navigateur du téléphone pour activer le GPS.");return;
  }
  if(!navigator.geolocation){etatGps("La géolocalisation est indisponible dans ce navigateur.");return;}
  $("gps").setAttribute("aria-pressed","true");
  $("gps").setAttribute("aria-label","Arrêter le GPS");
  $("gps").querySelector("span").textContent="GPS actif";
  etatGps("Recherche de ta position…");
  suivi=navigator.geolocation.watchPosition(positionRecue,gpsErreur,{enableHighAccuracy:true,timeout:18000,maximumAge:2000});
}
function testerGps() {
  if(simulation){arreterGps();return;}
  arreterGps();
  simulation=true;
  $("gps-test").textContent="Arrêter la simulation GPS";
  $("aide").open=false;
  const p=selection?.s[suspente];
  const ref=p?[p[2],p[3]]:rangs[Math.floor(rangs.length/2)].axe.slice(0,2);
  positionSurPlan(ref[0]+2,ref[1]-3,8);
  centrerPoint(position.x,position.y,8);
}

$("recherche").addEventListener("submit",e=>{
  e.preventDefault();
  const exact=atlas.get(normalise(numero.value));
  const trouve=trouver(numero.value);
  const choix=exact||rangs.find(g=>g.r.some(r=>normalise(r)===normalise(numero.value)))||(trouve.length===1?trouve[0]:null);
  if(choix)choisir(choix);
  else messageRecherche(numero.value.trim()?"Saisis un numéro complet ou choisis une suggestion.":"Saisis le numéro de la gouttière.");
});
numero.addEventListener("input",()=>{messageRecherche("");montrerSuggestions();});
numero.addEventListener("keydown",e=>{
  if(e.key==="Escape")suggestions.hidden=true;
  if(e.key==="ArrowDown"&&!suggestions.hidden){e.preventDefault();suggestions.querySelector("button")?.focus();}
});
document.addEventListener("pointerdown",e=>{if(!$("recherche").contains(e.target))suggestions.hidden=true;});
$("plan-entier").addEventListener("click",vueEnsemble);
$("centrer-gouttiere").addEventListener("click",vueGouttiere);
$("agrandir").addEventListener("click",()=>zoom(1.5));
$("reduire").addEventListener("click",()=>zoom(1/1.5));
$("gps").addEventListener("click",basculerGps);
if(location.protocol==="file:"||["localhost","127.0.0.1"].includes(location.hostname)){
  $("gps-test").hidden=false;
  $("gps-test").addEventListener("click",testerGps);
}
$("centrer-gps").addEventListener("click",()=>{
  if(!position?.surPlan)return;
  centrerPoint(position.x,position.y,8);
});
$("precedente").addEventListener("click",()=>choisirSuspente(suspente-1,true));
$("suivante").addEventListener("click",()=>choisirSuspente(suspente+1,true));
$("reglee").addEventListener("click",marqueReglee);
$("acces-rapide").addEventListener("click",()=>{
  ficheReduite=false;actualiserFiche();
  $("masquer-fiche").focus({preventScroll:true});
});
$("masquer-fiche").addEventListener("click",()=>{
  $("liste-complete").open=false;
  ficheReduite=true;actualiserFiche();
  $("acces-rapide").focus({preventScroll:true});
});
$("liste-complete").addEventListener("toggle",()=>{actualiserMarge();invalider();});
$("a-regler").addEventListener("change",()=>{mettreListeSuspentes();actualiserMarge();invalider();});
window.addEventListener("storage",e=>{
  if(e.key!==null&&e.key!==cleStockage&&e.key!==cleAncienne)return;
  reglees=lireProgression(cleStockage);
  anciennes=lireProgression(cleAncienne);
  mettreFiche();
});
canvas.addEventListener("wheel",e=>{
  if(document.activeElement!==canvas&&!e.ctrlKey)return;
  e.preventDefault();
  const {x,y}=coordEcran(e);
  zoom(Math.exp(-Math.max(-230,Math.min(230,e.deltaY))*.003),x,y);
},{passive:false});
canvas.addEventListener("pointerdown",e=>{
  if(e.pointerType==="mouse"&&e.button!==0)return;
  canvas.focus({preventScroll:true});
  const p=coordEcran(e);p.debut={...p};
  touches.set(e.pointerId,p);
  glisse=touches.size>1;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove",e=>{
  const avant=touches.get(e.pointerId);
  if(!avant)return;
  const p=coordEcran(e);p.debut=avant.debut;
  if(touches.size===2){
    const autre=[...touches.entries()].find(([id])=>id!==e.pointerId)[1];
    const d=Math.hypot(autre.x-avant.x,autre.y-avant.y);
    if(d>6)zoom(Math.hypot(autre.x-p.x,autre.y-p.y)/d,(autre.x+p.x)/2,(autre.y+p.y)/2);
  } else if(glisse||Math.hypot(p.x-p.debut.x,p.y-p.debut.y)>4) {
    glisse=true;vueCadree=null;canvas.classList.add("drag");
    viewport.x-=(p.x-avant.x)/viewport.s;viewport.y-=(p.y-avant.y)/viewport.s;invalider();
  }
  touches.set(e.pointerId,p);
});
function finirGeste(e) {
  if(!touches.delete(e.pointerId))return;
  if(!glisse&&e.type==="pointerup"){const p=coordEcran(e);cliquerPlan(p.x,p.y);}
  if(!touches.size)canvas.classList.remove("drag");
}
canvas.addEventListener("pointerup",finirGeste);
canvas.addEventListener("pointercancel",finirGeste);
canvas.addEventListener("keydown",e=>{
  if(e.key==="+"||e.key==="=")zoom(1.5);
  else if(e.key==="-")zoom(1/1.5);
  else if(e.key==="Home")vueEnsemble();
  else {
    const dirs={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const d=dirs[e.key];
    if(!d)return;
    viewport.x+=d[0]*45/viewport.s;viewport.y+=d[1]*45/viewport.s;vueCadree=null;invalider();
  }
  e.preventDefault();
});
taille();
new ResizeObserver(taille).observe(canvas);
const initial=atlas.get(normalise(new URLSearchParams(location.search).get("gouttiere")||""));
if(initial)choisir(initial);
if("serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost"||location.hostname==="127.0.0.1")){
  navigator.serviceWorker.register("./sw.js").catch(()=>{});
}
