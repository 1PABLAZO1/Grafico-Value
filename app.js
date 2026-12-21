"use strict";
const $=id=>document.getElementById(id);
const COLORS=["#4da3ff","#2ecc71","#f5b041","#e74c3c","#bb8fce","#48c9b0","#f1948a","#f7dc6f","#85c1e9","#82e0aa","#f0b27a","#d7bde2"];
let INDEX=[],A=null,B=null,TAB="- Chart",RANGE="ALL",FOCUS=null,PANELS=[],HOVER=null;
const TABS=["- Chart","- P&L","- PER","PER vs Chart","- Cash Flow","Balance","- Retornos","- Acciones en circulación","Margen EBIT","Valoración","Por acción","Tabla","Segmentos"];
const fmtB=v=>v==null?"—":(Math.abs(v)>=1e9?(v/1e9).toFixed(2)+" mil M$":Math.abs(v)>=1e6?(v/1e6).toFixed(0)+" M$":v.toFixed(0)+" $");
const fmtX=v=>v==null?"—":v.toFixed(1)+"x", fmtP=v=>v==null?"—":v.toFixed(1)+"%", fmtN=v=>v==null?"—":v.toFixed(2);
function last(arr){for(let i=arr.length-1;i>=0;i--)if(arr[i]!=null)return arr[i];return null}
function priceAt(comp,date){let best=null;for(const[d,p]of comp.price){if(d<=date)best=p;else break}return best}
function zip(comp,key,fn){return comp.dates.map((d,i)=>{const v=fn?fn(comp,i):comp.series[key][i];return v==null?null:[d,v]}).filter(Boolean)}
function ratio(comp,num,den,scale=1){return zip(comp,null,(c,i)=>{const n=typeof num==="function"?num(c,i):c.series[num][i],d=typeof den==="function"?den(c,i):c.series[den][i];return n!=null&&d?scale*n/d:null})}
function mktcap(c,i){const p=priceAt(c,c.dates[i]),s=c.series.shares[i];return p&&s?p*s:null}
function ev(c,i){const m=mktcap(c,i);return m==null?null:m+(c.series.debt[i]||0)-(c.series.cashst[i]||0)}
function peSeries(c){return zip(c,null,(cc,i)=>{const p=priceAt(cc,cc.dates[i]),e=cc.series.eps[i];return p&&e>0?p/e:null})}
function stats(pts){const vs=pts.map(p=>p[1]).sort((a,b)=>a-b);if(!vs.length)return{};return{min:vs[0],max:vs[vs.length-1],med:vs[Math.floor(vs.length/2)]}}
function S(name,pts,fmt,area,log,dash,axis){return{name,pts,fmt:fmt||fmtB,area:!!area,log:!!log,dash:!!dash,axis:axis||"L"}}
function buildPanels(){
  const comps=B?[A,B]:[A], tag=c=>B?" "+c.ticker:"";
  const P=[];
  const add=(title,series)=>P.push({title,series});
  if(TAB==="- Chart"){
    if(B){const start=comps.map(c=>c.price[0][0]).sort().pop();
      add("Precio (base 100)",comps.map(c=>{const base=priceAt(c,start);return S(c.ticker,c.price.filter(p=>p[0]>=start).map(p=>[p[0],100*p[1]/base]),fmtN)}));
    }else{add("Precio",[S("Precio",A.price,v=>"$"+fmtN(v),false,true)]);
      let peak=0;add("Drawdown",[S("Drawdown %",A.price.map(p=>{peak=Math.max(peak,p[1]);return[p[0],100*(p[1]/peak-1)]}),fmtP)]);}
  }else if(TAB==="- P&L"){add("P&L",comps.flatMap(c=>[S("Revenues (LTM)"+tag(c),zip(c,"rev"),fmtB,true),S("EBIT (LTM)"+tag(c),zip(c,"ebit"),fmtB,true)]));
  }else if(TAB==="- PER"){const series=[];comps.forEach(c=>{const pe=peSeries(c),st=stats(pe);
      series.push(S("P/E trailing"+tag(c),pe,fmtX));
      if(!B&&st.med){series.push(S("High P/E",pe.map(p=>[p[0],st.max]),fmtX),S("Mediana P/E",pe.map(p=>[p[0],st.med]),fmtX),S("Low P/E",pe.map(p=>[p[0],st.min]),fmtX));}
      series.push(S("Precio"+tag(c),c.price,v=>"$"+fmtN(v)));});add("PER (trailing, no NTM)",series);
  }else if(TAB==="PER vs Chart"){
    const series=[];comps.forEach(c=>{
      series.push(S("Precio"+tag(c),c.price,v=>"$"+fmtN(v),false,true,false,"L"));
      series.push(S("P/E trailing"+tag(c),peSeries(c),fmtX,false,false,false,"R"));});
    P.push({title:"Precio (log, izda.) + PER trailing actual (dcha.) superpuestos",series,dual:true});
    add("Drawdown",comps.map(c=>{let peak=0;return S("Drawdown %"+tag(c),c.price.map(p=>{peak=Math.max(peak,p[1]);return[p[0],100*(p[1]/peak-1)]}),fmtP)}));
  }else if(TAB==="- Cash Flow"){const keys=[["cfo","CFO (LTM)"],["fcf","FCF (LTM)"],["acq","Cash Acq. (LTM)"],["net","Net Income (LTM)"],["repurchase","Repurchase Stock (LTM)"],["divs","Stk Divs (LTM)"],["sbc","Stk Comp (LTM)"],["capex","CAPEX (LTM)"]];
    add("Cash Flow",comps.flatMap(c=>keys.map(([k,n])=>S(n+tag(c),zip(c,k),fmtB,true))));
  }else if(TAB==="Balance"){const c=A;
    add("Balance",[S("Total Assets (FQ)",zip(c,"assets"),fmtB,true),S("Liabilities (FQ)",zip(c,"liab"),fmtB,true),S("Total Equity (FQ)",zip(c,"equity"),fmtB,true)]);
    add("Deuda y caja",[S("Total Debt (FQ)",zip(c,"debt"),fmtB,true),S("Cash/ST Investments (FQ)",zip(c,"cashst"),fmtB,true)]);
    add("Ratios",[S("EBIT / IE (LTM)",ratio(c,"ebit","interest"),fmtX),S("Net Debt / EBITDA (LTM)",zip(c,null,(cc,i)=>cc.series.ebitda[i]?((cc.series.debt[i]||0)-(cc.series.cashst[i]||0))/cc.series.ebitda[i]:null),fmtX)]);
    add("Capital circulante",[S("Working Capital (FQ)",zip(c,"wc"),fmtB,true),S("Net WC (FQ)",zip(c,"netwc"),fmtB,true)]);
  }else if(TAB==="- Retornos"){add("Retornos",comps.flatMap(c=>[
      S("ROIC (LTM)"+tag(c),ratio(c,"ebit",(cc,i)=>(cc.series.debt[i]||0)+(cc.series.equity[i]||0),100),fmtP),
      S("ROE (LTM)"+tag(c),ratio(c,"net","equity",100),fmtP),S("ROA (LTM)"+tag(c),ratio(c,"net","assets",100),fmtP)]));
  }else if(TAB==="- Acciones en circulación"){add("Acciones",comps.map(c=>S("Acciones en circulación"+tag(c),zip(c,"shares"),v=>(v/1e6).toFixed(0)+" M")));
  }else if(TAB==="Margen EBIT"){add("Margen EBIT",comps.map(c=>S("Margen EBIT % (LTM)"+tag(c),ratio(c,"ebit","rev",100),fmtP,true)));
  }else if(TAB==="Valoración"){const series=[];comps.forEach(c=>{
      const evE=zip(c,null,(cc,i)=>{const e=ev(cc,i);return e&&cc.series.ebitda[i]>0?e/cc.series.ebitda[i]:null});
      series.push(S("EV/EBITDA"+tag(c),evE,fmtX));
      if(!B){const st=stats(evE);if(st.med)series.push(S("Máx. EV/EBITDA",evE.map(p=>[p[0],st.max]),fmtX),S("Mediana EV/EBITDA",evE.map(p=>[p[0],st.med]),fmtX),S("Mín. EV/EBITDA",evE.map(p=>[p[0],st.min]),fmtX));}
      series.push(S("FCF yield %"+tag(c),zip(c,null,(cc,i)=>{const m=mktcap(cc,i);return m&&cc.series.fcf[i]!=null?100*cc.series.fcf[i]/m:null}),fmtP));
      series.push(S("Rentabilidad dividendo %"+tag(c),zip(c,null,(cc,i)=>{const p=priceAt(cc,cc.dates[i]);return p&&cc.series.dps[i]!=null?100*cc.series.dps[i]/p:null}),fmtP));});
    add("Valoración",series);
  }else if(TAB==="Por acción"){add("Por acción",comps.flatMap(c=>[
      S("EPS (LTM)"+tag(c),zip(c,"eps"),v=>"$"+fmtN(v)),
      S("FCF por acción"+tag(c),ratio(c,"fcf","shares"),v=>"$"+fmtN(v)),
      S("Dividendo por acción"+tag(c),zip(c,"dps"),v=>"$"+fmtN(v))]));
  }
  PANELS=P;
}
function inRange(pts){if(RANGE==="ALL")return pts;const years=+RANGE[0]==1?1:+RANGE.slice(0,-1);
  const lastD=pts.length?pts[pts.length-1][0]:"9999";const cut=new Date(lastD);cut.setFullYear(cut.getFullYear()-years);
  const cs=cut.toISOString().slice(0,10);return pts.filter(p=>p[0]>=cs)}
function perInfo(){
  const el=$("perinfo");if(TAB!=="PER vs Chart"){el.innerHTML="";return}
  const chips=compsInfo().map(c=>{
    const pe=inRange(peSeries(c)),pr=inRange(c.price);
    const cur=pe.length?pe[pe.length-1][1]:null,price=pr.length?pr[pr.length-1][1]:null;
    const mx=pr.length?Math.max(...pr.map(p=>p[1])):null,dd=price&&mx?100*(price/mx-1):null;
    const tag=B?" "+c.ticker:"";
    const chip=(n,v)=>`<span class="chip">${n}: <b>${v}</b></span>`;
    return chip("PER actual"+tag,fmtX(cur))+chip("Drawdown"+tag,fmtP(dd));
  }).join("");
  const pe=peSeries(A),cur=pe.length?pe[pe.length-1][1]:null;
  let frase="";
  if(cur){frase=`${A.ticker} cotiza a ${fmtX(cur)} de PER trailing. Si el precio sube y el PER baja, el beneficio crece más rápido que la cotización; si ambos suben, manda el múltiplo.`}
  el.innerHTML=`<div class="perchips">${chips}</div>
  <p class="note" style="padding:6px 2px 0"><b>Cómo leerlo:</b> precio en escala logarítmica (eje izquierdo) y PER trailing actual (eje derecho) superpuestos en el mismo gráfico, con el mismo eje de fechas y cursor sincronizado; el drawdown va debajo. Compara si las subidas del precio vienen del beneficio o de pagar un múltiplo mayor.</p>
  <p class="note" style="padding:2px 2px 8px">${frase}</p>`;
}
function compsInfo(){return B?[A,B]:[A]}
function draw(){
  buildPanels();renderLegend();
  const cv=$("cv"),wrap=$("chartwrap"),dpr=devicePixelRatio||1;
  const W=wrap.clientWidth-20,H=(TAB==="Balance"||TAB==="PER vs Chart")?640:520;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.height=H+"px";
  const x=cv.getContext("2d");x.scale(dpr,dpr);x.clearRect(0,0,W,H);
  $("extra").innerHTML="";perInfo();
  if(TAB==="Tabla"){cv.style.display="none";renderTable();return}
  if(TAB==="Segmentos"){cv.style.display="none";$("extra").innerHTML="<p class='note'>Segmentos: esta versión pública no incluye el desglose por segmento/geografía; la empresa lo presenta en su informe anual en la SEC. El resto de plantillas sí está completo.</p>";return}
  cv.style.display="block";
  const ph=H/PANELS.length;
  let common=null;
  if(TAB==="PER vs Chart"){const pr=inRange(A.price);if(pr.length)common=[new Date(pr[0][0]),new Date(pr[pr.length-1][0])]}
  PANELS.forEach((panel,pi)=>{
    const top=pi*ph+22,bot=(pi+1)*ph-24,left=panel.dual?64:8,right=W-86;
    x.fillStyle="#93a1b8";x.font="12px system-ui";x.fillText(panel.title,left,pi*ph+15);
    let all=[];panel.series.forEach(s=>{s._pts=inRange(s.pts);all=all.concat(s._pts)});
    if(!all.length){x.fillText("Sin datos",left,top+20);return}
    const focused=FOCUS&&panel.series.some(s=>s.name===FOCUS);
    const vis=focused?panel.series.filter(s=>s.name===FOCUS):panel.series;
    const scaleFor=list=>{
      let vals=[];list.forEach(s=>s._pts.forEach(p=>vals.push(p[1])));
      const log=list.some(s=>s.log);let mn=Math.min(...vals),mx=Math.max(...vals);
      if(log){mn=Math.max(mn,0.01)}const pad=(mx-mn)*0.08||1;if(!log){mn-=pad;mx+=pad}
      return{mn,mx,log,fmt:list[0].fmt,
        Y:v=>log?bot-(bot-top)*(Math.log(Math.max(v,mn))-Math.log(mn))/(Math.log(mx)-Math.log(mn)):bot-(bot-top)*(v-mn)/(mx-mn)}};
    const scales={};
    if(panel.dual){
      scales.L=scaleFor(vis.filter(s=>s.axis!=="R").length?vis.filter(s=>s.axis!=="R"):panel.series.filter(s=>s.axis!=="R"));
      scales.R=scaleFor(vis.filter(s=>s.axis==="R").length?vis.filter(s=>s.axis==="R"):panel.series.filter(s=>s.axis==="R"));
    }else scales.L=scaleFor(vis);
    const scOf=s=>panel.dual&&s.axis==="R"?scales.R:scales.L;
    const {mn,mx,log}=scales.L;const Y=scales.L.Y;
    const dates=all.map(p=>p[0]).sort(),d0=common?common[0]:new Date(dates[0]),d1=common?common[1]:new Date(dates[dates.length-1]);
    const X=d=>left+(right-left)*(new Date(d)-d0)/Math.max(1,(d1-d0));
    x.strokeStyle="#232c40";x.fillStyle="#93a1b8";x.font="11px system-ui";
    for(let g=0;g<=4;g++){const y=bot-(bot-top)*g/4;x.beginPath();x.moveTo(left,y);x.lineTo(right,y);x.globalAlpha=.35;x.stroke();x.globalAlpha=1;
      if(panel.dual){
        const vl=log?Math.exp(Math.log(mn)+(Math.log(mx)-Math.log(mn))*g/4):mn+(mx-mn)*g/4;
        const vr=scales.R.mn+(scales.R.mx-scales.R.mn)*g/4;
        x.fillText(scales.L.fmt(vl),6,y+4);x.fillText(scales.R.fmt(vr),right+6,y+4);
      }else x.fillText(panel.series[0].fmt(mn+(mx-mn)*g/4),right+6,y+4)}
    for(let g=0;g<=5;g++){const d=new Date(d0.getTime()+(d1-d0)*g/5);x.fillText(d.getFullYear(),X(d.toISOString().slice(0,10))-12,bot+16)}
    panel._geom={left,right,top,bot,X};
    panel.series.forEach((s,si)=>{
      const col=COLORS[(PANELS.slice(0,pi).reduce((n,p)=>n+p.series.length,0)+si)%COLORS.length];s._col=col;
      const dim=FOCUS&&s.name!==FOCUS;x.globalAlpha=dim?0.07:1;x.strokeStyle=col;x.lineWidth=FOCUS===s.name?2.6:1.7;
      x.beginPath();let started=false;
      const sc=scOf(s);s._pts.forEach(p=>{const px=X(p[0]),py=sc.Y(p[1]);if(!started){x.moveTo(px,py);started=true}else x.lineTo(px,py)});
      if(s.area&&s._pts.length){x.save();x.lineTo(X(s._pts[s._pts.length-1][0]),Y(Math.max(0,mn)));x.lineTo(X(s._pts[0][0]),Y(Math.max(0,mn)));x.closePath();
        x.fillStyle=col;x.globalAlpha=dim?0.03:0.20;x.fill();x.restore();x.globalAlpha=dim?0.07:1;
        x.beginPath();s._pts.forEach((p,i)=>{const px=X(p[0]),py=sc.Y(p[1]);i?x.lineTo(px,py):x.moveTo(px,py)})}
      x.setLineDash(s.dash?[5,4]:[]);x.stroke();x.setLineDash([]);x.globalAlpha=1;
    });
    if(HOVER&&TAB==="PER vs Chart"){const hx=panel._geom.X(HOVER);
      x.strokeStyle="#e8edf7";x.globalAlpha=.45;x.setLineDash([4,4]);
      x.beginPath();x.moveTo(hx,top);x.lineTo(hx,bot);x.stroke();x.setLineDash([]);x.globalAlpha=1}
  });
}
function renderLegend(){
  const el=$("legend");el.innerHTML="";
  if(FOCUS){const b=document.createElement("button");b.textContent="Ver todo";b.onclick=()=>{FOCUS=null;draw()};el.appendChild(b)}
  PANELS.forEach(p=>p.series.forEach((s,si)=>{
    const pts=inRange(s.pts),v=pts.length?pts[pts.length-1][1]:null;
    const d=document.createElement("div");d.className="leg"+(FOCUS===s.name?" focus":FOCUS?" dim":"");
    d.style.borderLeftColor=s._col||COLORS[si%COLORS.length];
    d.innerHTML=`<span>${s.name}</span><b>${s.fmt(v)}</b>`;
    d.title="Toca para enfocar";d.onclick=()=>{FOCUS=FOCUS===s.name?null:s.name;draw()};
    el.appendChild(d);
  }));
}
function renderTable(){
  const years={};A.dates.forEach((d,i)=>{const y=d.slice(0,4);if(!years[y]||A.series.rev[i]!=null)years[y]=i});
  const ys=Object.keys(years).sort().slice(-10);
  const rows=[["Ingresos","rev",fmtB],["EBIT","ebit",fmtB],["Beneficio neto","net",fmtB],["CFO","cfo",fmtB],["FCF","fcf",fmtB],
    ["CAPEX","capex",fmtB],["Margen EBIT",null,null],["EPS","eps",v=>"$"+fmtN(v)],["Dividendo/acción","dps",v=>"$"+fmtN(v)],["Acciones","shares",v=>(v/1e6).toFixed(0)+" M"]];
  let h="<div class='tblwrap'><table><tr><th></th>"+ys.map(y=>`<th>${y}</th>`).join("")+"</tr>";
  rows.forEach(([n,k,f])=>{h+=`<tr><td>${n}</td>`+ys.map(y=>{const i=years[y];
    const v=k?A.series[k][i]:(A.series.rev[i]?100*A.series.ebit[i]/A.series.rev[i]:null);
    return `<td>${(f||fmtP)(v)}</td>`}).join("")+"</tr>"});
  $("extra").innerHTML=h+"</table></div>";$("legend").innerHTML="";
}
function cagr(comp,key,years){const s=comp.series[key],dates=comp.dates;let li=-1;
  for(let i=s.length-1;i>=0;i--)if(s[i]!=null){li=i;break}if(li<0)return null;
  const target=new Date(dates[li]);target.setFullYear(target.getFullYear()-years);
  let bi=-1,bd=1e18;dates.forEach((d,i)=>{if(s[i]!=null){const dd=Math.abs(new Date(d)-target);if(dd<bd){bd=dd;bi=i}}});
  if(bi<0||s[bi]<=0||s[li]<=0)return null;return 100*(Math.pow(s[li]/s[bi],1/years)-1)}
function header(){
  const p=A.price[A.price.length-1];
  $("head").innerHTML=`<div class="name">${A.name} <span class="meta">${A.ticker}${B?" · vs "+B.ticker:""}</span></div>
  <div class="price">$${p?p[1].toFixed(2):"—"} <span class="meta">${p?p[0]:""}</span></div>
  <div class="cagr meta"><span>Ingresos 5a <b>${fmtP(cagr(A,"rev",5))}</b></span><span>Ingresos 10a <b>${fmtP(cagr(A,"rev",10))}</b></span>
  <span>Beneficio 5a <b>${fmtP(cagr(A,"net",5))}</b></span><span>Beneficio 10a <b>${fmtP(cagr(A,"net",10))}</b></span></div>`;
  const i=A.dates.length-1, s=A.series;
  const nd=s.ebitda[i]?((last(s.debt)||0)-(last(s.cashst)||0))/last(s.ebitda):null;
  const cov=last(s.interest)?last(s.ebit)/last(s.interest):null;
  const mf=last(s.rev)?100*last(s.fcf)/last(s.rev):null;
  const roic=100*last(s.ebit)/(((last(s.debt)||0)+(last(s.equity)||0))||1);
  const sh=s.shares.filter(v=>v!=null), dil=sh.length>20?100*(sh[sh.length-1]/sh[sh.length-21]-1):null;
  const chip=(n,v,f,cls)=>`<span class="chip"><span class="dot ${cls}"></span>${n}: <b>${f(v)}</b></span>`;
  $("sema").innerHTML=
    chip("Deuda neta/EBITDA",nd,fmtX,nd==null?"a":nd<1?"g":nd<3?"a":"r")+
    chip("Cobertura intereses",cov,fmtX,cov==null?"a":cov>8?"g":cov>3?"a":"r")+
    chip("Margen FCF",mf,fmtP,mf==null?"a":mf>15?"g":mf>5?"a":"r")+
    chip("ROIC",roic,fmtP,roic>15?"g":roic>8?"a":"r")+
    chip("Acciones 5a",dil,fmtP,dil==null?"a":dil<0?"g":dil<5?"a":"r");
}
async function load(ticker,slot){
  const r=await fetch(`data/companies/${ticker}.json`);if(!r.ok)return;
  const c=await r.json();if(slot===2)B=c;else{A=c;if(!B||B.ticker===c.ticker)B=null}
  FOCUS=null;header();draw();
}
function wireSearch(input,sug,slot){
  input.addEventListener("input",()=>{
    const q=input.value.trim().toLowerCase();
    if(q.length<1){sug.style.display="none";return}
    const hits=INDEX.filter(c=>c.ticker.toLowerCase().includes(q)||c.name.toLowerCase().includes(q)).slice(0,8);
    sug.innerHTML=hits.map(c=>`<div data-t="${c.ticker}"><b>${c.ticker}</b> <span>${c.name}</span></div>`).join("");
    sug.style.display=hits.length?"block":"none";
    sug.querySelectorAll("div").forEach(d=>d.onclick=()=>{input.value=d.dataset.t;sug.style.display="none";load(d.dataset.t,slot)});
  });
  input.addEventListener("keydown",e=>{if(e.key==="Enter"){const t=input.value.trim().toUpperCase();
    if(INDEX.some(c=>c.ticker===t)){sug.style.display="none";load(t,slot)}}});
}
function tabs(){
  const nav=$("tabs");nav.innerHTML="";
  TABS.forEach(t=>{const b=document.createElement("button");b.textContent=t;b.className=t===TAB?"on":"";
    b.onclick=()=>{TAB=t;FOCUS=null;tabs();draw()};nav.appendChild(b)});
  const r=document.createElement("span");r.className="ranges";
  ["1Y","5Y","10Y","ALL"].forEach(v=>{const b=document.createElement("button");b.textContent=v;b.className=v===RANGE?"on":"";
    b.onclick=()=>{RANGE=v;tabs();draw()};r.appendChild(b)});
  nav.appendChild(r);
}
$("cv").addEventListener("pointermove",e=>{
  const rect=e.target.getBoundingClientRect(),mx=e.clientX-rect.left,my=e.clientY-rect.top;
  const pi=Math.min(PANELS.length-1,Math.floor(my/(rect.height/Math.max(1,PANELS.length))));
  const panel=PANELS[pi];if(!panel||!panel._geom)return;
  const{left,right,X}=panel._geom;if(mx<left||mx>right){$("tip").style.display="none";return}
  let best=null,bd=1e18;
  panel.series.forEach(s=>s._pts.forEach(p=>{const dd=Math.abs(X(p[0])-mx);if(dd<bd){bd=dd;best=p[0]}}));
  if(!best)return;
  HOVER=best;
  const near=(s,d)=>{let r=null;for(const p of s._pts){if(p[0]<=d)r=p;else break}return r};
  const src=TAB==="PER vs Chart"?PANELS.flatMap(p=>p.series):panel.series;
  const lines=src.map(s=>{const p=near(s,best);return p?`${s.name}: <b>${s.fmt(p[1])}</b>`:null}).filter(Boolean);
  if(TAB==="PER vs Chart")draw();
  const tip=$("tip");tip.innerHTML=`<b>${best}</b><br>`+lines.join("<br>");
  tip.style.display="block";tip.style.left=Math.min(mx+14,rect.width-270)+"px";tip.style.top=(my+10)+"px";
});
$("cv").addEventListener("pointerleave",()=>{$("tip").style.display="none";if(HOVER){HOVER=null;if(TAB==="PER vs Chart")draw()}});
$("png").onclick=()=>{const a=document.createElement("a");a.download=`${A.ticker}-${TAB.replace(/[^A-Za-z]+/g,"")}.png`;
  a.href=$("cv").toDataURL("image/png");a.click()};
$("fs").onclick=()=>{const w=$("chartwrap");document.fullscreenElement?document.exitFullscreen():w.requestFullscreen()};
addEventListener("resize",()=>A&&draw());
(async()=>{
  const idx=await(await fetch("data/index.json")).json();INDEX=idx.companies;
  $("coverage").textContent=`${INDEX.length} empresas (S&P 500) · datos actualizados el ${idx.updated} · se actualizan solos cada día`;
  wireSearch($("q"),$("sug"),1);wireSearch($("q2"),$("sug2"),2);tabs();
  await load("ACN",1);
})();
