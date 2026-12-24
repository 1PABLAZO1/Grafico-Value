"use strict";
const $=id=>document.getElementById(id);
const COLORS=["#4da3ff","#2ecc71","#f5b041","#e74c3c","#bb8fce","#48c9b0","#f1948a","#f7dc6f","#85c1e9","#82e0aa","#f0b27a","#d7bde2"];
let INDEX=[],A=null,B=null,TAB="Chart",RANGE="ALL",FOCUS=null,PANELS=[],HOVER=null,SEL=null,DRAG=null,REF_DATE=null;
const CACHE={},LS={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch(_){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}}};
let RANK_SORT="score";
const BAR_TABS=["P&L","Cash Flow","Balance","Deuda","Retorno al accionista","Por acción"];
// Tipo de gráfico elegible en cada plantilla gráfica y recordado por
// plantilla. Apiladas solo donde hay componentes que suman de verdad
// (pasivos+patrimonio, corto+largo plazo, dividendos+recompras).
const GRAPH_TABS=["Chart","PER vs Chart","P&L","Cash Flow","Margen EBIT","PER","Valoración","Balance","Deuda","Retornos","Acciones en circulación","Retorno al accionista","Por acción"];
const CHART_TYPES=[["bar","▦ Barras"],["line","╱ Líneas"],["area","◢ Área"],["stack","▦ Apiladas"],["step","⌐ Escalón"],["points","• Puntos"]];
const STACK_TABS=["Balance","Deuda","Retorno al accionista"];
const DEFAULT_TYPE={"P&L":"bar","Cash Flow":"bar","Balance":"bar","Deuda":"bar","Retorno al accionista":"bar","Por acción":"bar","Margen EBIT":"area"};
const chartTypesFor=(tab=TAB)=>CHART_TYPES.filter(([k])=>k!=="stack"||STACK_TABS.includes(tab));
function chartType(tab=TAB){
  const saved=LS.get("gv-charttypes",{})||{};
  let t=saved[tab];
  // Migración: el antiguo selector global barras/líneas sigue valiendo
  // como punto de partida en las plantillas que lo tenían.
  if(!t&&BAR_TABS.includes(tab))t=LS.get("gv-charttype",null);
  if(!chartTypesFor(tab).some(([k])=>k===t))t=DEFAULT_TYPE[tab]||"line";
  return t;
}
function setChartType(t){const m=LS.get("gv-charttypes",{})||{};m[TAB]=t;LS.set("gv-charttypes",m)}
const showDD=()=>LS.get("gv-dd",true)!==false;
const favs=()=>LS.get("gv-favs",[]),recents=()=>LS.get("gv-recents",[]);
const TAB_GROUPS=[["Precio",["Chart","PER vs Chart"]],["Resultados",["P&L","Cash Flow","Margen EBIT","Segmentos"]],["Valoración",["PER","Valoración"]],["Balance y deuda",["Balance","Deuda","Retornos","Acciones en circulación"]],["Retorno",["Retorno al accionista","Por acción"]],["Herramientas",["Tabla","Calendario resultados","Ranking calidad"]]];
const TABS=TAB_GROUPS.flatMap(g=>g[1]);
const theme=()=>document.documentElement.dataset.theme==="light"?"light":"dark";
const pal=()=>theme()==="light"?{bg:"#f4f6fa",grid:"#d3dbe8",axis:"#5b6b82",title:"#5b6b82",ink:"#14202f",selBg:"rgba(244,246,250,0.94)",selLine:"#b9c6da",selTxt:"#14202f"}
:{bg:"#05070a",grid:"#1b222e",axis:"#77839a",title:"#8b96a8",ink:"#f2f5fa",selBg:"rgba(13,20,34,0.94)",selLine:"#2c3a57",selTxt:"#e8edf7"};
const inkCol=()=>pal().ink;
const SYM={USD:"$",EUR:"€",GBP:"£",CHF:"CHF ",NOK:"kr ",DKK:"kr ",SEK:"kr "};
const symOf=cur=>SYM[cur]||(cur?cur+" ":"$");
const fmtB=(v,sym="$")=>v==null?"—":(Math.abs(v)>=1e9?(v/1e9).toFixed(2)+" mil M"+sym:Math.abs(v)>=1e6?(v/1e6).toFixed(0)+" M"+sym:v.toFixed(0)+" "+sym);
const fmtCur=c=>v=>fmtB(v,symOf(c.fin_currency||c.currency));
const priceFmt=c=>v=>symOf(c.currency)+fmtN(v);
const finFmt=c=>v=>symOf(c.fin_currency||c.currency)+fmtN(v);
const fmtX=v=>v==null?"—":v.toFixed(1)+"x", fmtP=v=>v==null?"—":v.toFixed(1)+"%", fmtN=v=>v==null?"—":v.toFixed(2);
function last(arr){for(let i=arr.length-1;i>=0;i--)if(arr[i]!=null)return arr[i];return null}
function priceAt(comp,date){let best=null;for(const[d,p]of comp.price){if(d<=date)best=p;else break}return best}
function zip(comp,key,fn){return comp.dates.map((d,i)=>{const v=fn?fn(comp,i):comp.series[key][i];return v==null?null:[d,v]}).filter(Boolean)}
function ratio(comp,num,den,scale=1){return zip(comp,null,(c,i)=>{const n=typeof num==="function"?num(c,i):c.series[num][i],d=typeof den==="function"?den(c,i):c.series[den][i];return n!=null&&d?scale*n/d:null})}
const ratioShares=(comp,num)=>zip(comp,null,(c,i)=>{const n=c.series[num]?c.series[num][i]:null,sh=sharesAt(c,i);
  return n!=null&&sh>10000?n/sh:null});
function priceFinAt(c,date){const arr=c.price_fin&&c.price_fin.length?c.price_fin:c.price;let best=null;for(const[d,p]of arr){if(d<=date)best=p;else break}return best}
function sharesAt(c,i){const sh=c.series.shares||[];
  for(let j=i;j>=0;j--)if(sh[j]!=null){
    // Acciones obsoletas o absurdas no dan una capitalización fiable.
    if(j===i&&sh[j]<100000)return null;
    return sh[j]}
  for(let j=i+1;j<sh.length;j++)if(sh[j]!=null)return sh[j];return null}
function mktcap(c,i){const p=priceFinAt(c,c.dates[i]),s=sharesAt(c,i);return p&&s?p*s:null}
function ev(c,i){const m=mktcap(c,i);return m==null?null:m+(c.series.debt[i]||0)-(c.series.cashst[i]||0)}
function peSeries(c){return zip(c,null,(cc,i)=>{const p=priceFinAt(cc,cc.dates[i]),e=cc.series.eps[i];return p&&e>0&&p/e<=150?p/e:null})}
function stats(pts){const vs=pts.map(p=>p[1]).sort((a,b)=>a-b);if(!vs.length)return{};return{min:vs[0],max:vs[vs.length-1],med:vs[Math.floor(vs.length/2)]}}
function S(name,pts,fmt,area,log,dash,axis,col,bar){return{name,pts,fmt:fmt||fmtB,area:!!area,log:!!log,dash:!!dash,axis:axis||"L",col:col||null,bar:!!bar}}
const hasSeries=(c,k)=>(c.series[k]||[]).some(v=>v!=null);
// Última fecha con dato de una serie y si está vigente frente al último
// balance/resultados: una serie obsoleta (concepto que la empresa dejó de
// usar) no debe presentarse como cifra actual.
function lastDate(c,k){const a=c.series[k]||[];for(let i=a.length-1;i>=0;i--)if(a[i]!=null)return c.dates[i];return null}
function refDate(c){return ["assets","equity","net","rev"].map(k=>lastDate(c,k)).filter(Boolean).sort().pop()||c.dates[c.dates.length-1]}
function fresh(c,k,days=550){const d=lastDate(c,k),r=refDate(c);
  return !!d&&!!r&&(new Date(r)-new Date(d))<=days*864e5}
function lastR(c,k){return fresh(c,k)?last(c.series[k]||[]):null}
const isFin=c=>{const pr=c.profile||{};return pr.sector==="Financial Services"||/^(Banks|Insurance|Asset Management|Capital Markets|Credit Services|Mortgage Finance|Financial)/.test(pr.industry||"")};
const isREIT=c=>{const pr=c.profile||{};return pr.sector==="Real Estate"||/^REIT/.test(pr.industry||"")};
// Aseguradoras y bancos no reportan EBIT comparable: su margen es el neto.
// Igual si el EBIT consta solo obsoleto (concepto abandonado).
const marginKey=c=>fresh(c,"ebit")?"ebit":"net";
const marginLabel=c=>marginKey(c)==="ebit"?"Margen EBIT":"Margen neto";
// Equivalentes reales derivados de series que sí constan, para todas las
// empresas: pasivos por identidad contable, EBITDA=EBIT+D&A, FCF=CFO-CAPEX,
// EPS=beneficio/acciones, acciones=beneficio/EPS, dividendos=DPS×acciones,
// FFO aprox. en REIT (beneficio neto + D&A). Nada estimado sin base.
function derive(c){
  if(!c||c._derived)return c;c._derived=true;
  const s=c.series,n=c.dates.length;
  const fill=(k,fn)=>{if(!s[k])s[k]=Array(n).fill(null);
    for(let i=0;i<n;i++)if(s[k][i]==null){const v=fn(i);if(v!=null&&isFinite(v))s[k][i]=v}};
  const at=(k,i)=>s[k]?s[k][i]:null;
  fill("liab",i=>at("assets",i)!=null&&at("equity",i)!=null?at("assets",i)-at("equity",i):null);
  fill("ebitda",i=>at("ebit",i)!=null&&at("da",i)!=null?at("ebit",i)+at("da",i):null);
  fill("fcf",i=>at("cfo",i)!=null&&at("capex",i)!=null?at("cfo",i)-at("capex",i):null);
  fill("wc",i=>at("ca",i)!=null&&at("cl",i)!=null?at("ca",i)-at("cl",i):null);
  fill("cashst",i=>at("cash",i)!=null||at("stinv",i)!=null?(at("cash",i)||0)+(at("stinv",i)||0):null);
  fill("debt",i=>{const parts=[at("debt_nc",i),at("debt_c",i)].filter(v=>v!=null);
    const leaseParts=[at("lease_nc",i),at("lease_c",i)].filter(v=>v!=null);
    const leases=leaseParts.reduce((a,b)=>a+b,0);
    if(parts.length)return parts.reduce((a,b)=>a+b,0)+leases||null;
    if(at("debt_total",i)!=null)return at("debt_total",i)+leases||null;
    return leases||null});
  if(isREIT(c))fill("ffo",i=>at("net",i)!=null&&at("da",i)!=null?at("net",i)+at("da",i):null);
  if(!fresh(c,"shares")||(last(s.shares||[])||1e18)<100000)
    fill("shares",i=>{const e=at("eps",i),v=at("net",i);
      return e&&v!=null&&Math.sign(e)===Math.sign(v)&&Math.abs(v/e)>10000?v/e:null});
  const profShares=c.profile&&c.profile.shares_outstanding;
  if(profShares>10000&&!fresh(c,"shares")){if(!s.shares)s.shares=Array(n).fill(null);
    s.shares[n-1]=profShares}
  if(!fresh(c,"eps"))
    fill("eps",i=>{const sh=sharesAt(c,i);return at("net",i)!=null&&sh>10000?at("net",i)/sh:null});
  // EPS incoherente con beneficio/acciones (p. ej. split no reflejado): se recalcula
  if(s.eps)for(let i=0;i<n;i++){const e=s.eps[i],sh=sharesAt(c,i),v=at("net",i);
    if(e&&sh>10000&&v){const r=Math.abs(e*sh/v);if(r>3||r<1/3)s.eps[i]=v/sh}}
  if(!fresh(c,"divs"))
    fill("divs",i=>{const sh=sharesAt(c,i);return at("dps",i)!=null&&sh>10000?at("dps",i)*sh:null});
  const dpsBad=!fresh(c,"dps")||(lastR(c,"dps")!=null&&lastR(c,"divs")>0&&lastR(c,"shares")>10000&&
    lastR(c,"dps")*lastR(c,"shares")<0.3*lastR(c,"divs"));
  if(dpsBad)fill("dps",i=>{const sh=sharesAt(c,i);return at("divs",i)!=null&&sh>10000?at("divs",i)/sh:null});
  if(!hasSeries(c,"cfo"))fill("cfo_proxy",i=>at("net",i)!=null&&at("da",i)!=null?at("net",i)+at("da",i):null);
  const notes=[];
  if(isFin(c))notes.push("Banca/seguros: sin EBIT, EBITDA ni capital circulante comparables; se muestra beneficio neto, margen neto, ROE, apalancamiento (pasivos/patrimonio) y valoración por PER y precio/valor en libros.");
  if(isREIT(c))notes.push("REIT/inmobiliaria: además del beneficio neto se muestra FFO aproximado (beneficio neto + depreciación y amortización); el AFFO exige el CAPEX de mantenimiento, que no consta en la fuente, así que no se inventa.");
  if(!fresh(c,"rev")&&fresh(c,"net"))notes.push("Ingresos no vigentes en la fuente: el P&L se lee por beneficio neto y EPS.");
  if(!fresh(c,"rev")&&!fresh(c,"net"))notes.push("Fundamentales incompletos en la fuente (reorganización societaria o presentación extranjera): se muestra precio y balance, sin estimar resultados.");
  c._equivNote=notes.join(" ");
  return c;
}
function ddSeries(c,tag){let peak=0;const pts=inRange(c.price).map(p=>{peak=Math.max(peak,p[1]);return[p[0],100*(p[1]/peak-1)]});
  const s=S("Drawdown %"+(tag||""),pts,fmtP,false,false,false,"R","#e74c3c");s.hidden=true;s.ddband=true;return s}

function earningsOf(c){
  if(Array.isArray(c.earnings)&&c.earnings.length)
    return c.earnings.filter(e=>e&&e.date).map(e=>({date:e.date,period:e.period||e.date,rev:e.rev_q,eps:e.eps_q,kind:e.kind||"Resultados (presentación SEC)"}));
  // Datos anteriores a earnings: solo consta el cierre de trimestre y valores LTM.
  const out=[];
  c.dates.forEach((d,i)=>{const rev=c.series.rev[i],eps=c.series.eps[i];
    if(rev!=null&&eps!=null)out.push({date:d,period:d,rev,eps,kind:"Cierre de trimestre (LTM)"})});
  return out;
}
function approxForwardPE(c){
  if(c.forward_pe)return{pe:c.forward_pe,consensus:true};
  const e=earningsOf(c).filter(x=>x.eps!=null&&(x.kind.startsWith("Resultados")||c.region==="eu"));
  if(!e.length)return null;
  const q=e[e.length-1].eps,arr=c.price_fin&&c.price_fin.length?c.price_fin:c.price;
  const price=arr.length?arr[arr.length-1][1]:null,ppy=c.periods_per_year||4;
  return price&&q>0?{pe:price/(q*ppy),q,period:e[e.length-1].period,ppy}:null;
}
function quality(c){
  derive(c);const m=metricsOf(c);
  const cap=(v,lo,hi)=>v==null?null:Math.max(0,Math.min(100,100*(v-lo)/(hi-lo)));
  const ndScore=m.nd==null?null:m.ndKind==="lev"?100-cap(m.nd,0,15):
    m.ndKind==="pasivos"?100-cap(m.nd,0,90):100-cap(m.nd,-1,4);
  const parts=[cap(m.roic,0,35),cap(m.mf,-5,30),ndScore,cap(m.growth,-5,20)].filter(v=>v!=null);
  return{ticker:c.ticker,name:c.name,market:c.market||"",roic:m.roic,roicLbl:m.roicLbl,
    mf:m.mf,mfLbl:m.mfLbl,nd:m.nd,ndLbl:m.ndLbl,growth:m.growth,
    score:parts.length?parts.reduce((a,b)=>a+b,0)/parts.length:null};
}
function buildPanels(){
  const comps=B?[A,B]:[A], tag=c=>B?" "+c.ticker:"";
  REF_DATE=comps.map(c=>c.price.length?c.price[c.price.length-1][0]:refDate(c)).sort().pop();
  const P=[];
  const add=(title,series)=>P.push({title,series});
  if(TAB==="Chart"){
    // Un solo gráfico protagonista: precio logarítmico con el drawdown
    // integrado como banda en la parte baja del mismo panel.
    if(B){const start=comps.map(c=>c.price.length?c.price[0][0]:refDate(c)).sort().pop();
      const series=comps.map((c,ci)=>S(c.ticker,c.price.filter(p=>p[0]>=start).map(p=>[p[0],100*p[1]/priceAt(c,start)]),fmtN,false,false,false,"L",ci?"#7ea6d8":inkCol()));
      if(showDD())comps.forEach(c=>series.push(ddSeries(c," "+c.ticker)));
      add("Precio (base 100) + drawdown integrado",series);
    }else{const series=[S("Precio",A.price,priceFmt(A),false,true,false,"L",inkCol())];
      if(showDD())series.push(ddSeries(A,""));
      add("Precio (log) + drawdown integrado",series);}
  }else if(TAB==="P&L"){add("P&L",comps.flatMap(c=>{
      const out=[];
      if(hasSeries(c,"rev"))out.push(S((isFin(c)?"Ingresos netos (LTM)":"Revenues (LTM)")+tag(c),zip(c,"rev"),fmtCur(c),true,false,false,"L",null,true));
      if(fresh(c,"ebit"))out.push(S("EBIT (LTM)"+tag(c),zip(c,"ebit"),fmtCur(c),true,false,false,"L",null,true));
      // Beneficio neto siempre: en aseguradoras/bancos (sin EBIT) es la
      // línea de beneficio que sustituye al EBIT, sin hueco vacío.
      if(hasSeries(c,"net"))out.push(S("Beneficio neto (LTM)"+tag(c),zip(c,"net"),fmtCur(c),true,false,false,"L","#f59e0b",true));
      if(isREIT(c)&&hasSeries(c,"ffo"))out.push(S("FFO aprox. (LTM)"+tag(c),zip(c,"ffo"),fmtCur(c),true,false,false,"L","#48c9b0",true));
      if(!out.length&&hasSeries(c,"eps"))out.push(S("EPS (LTM)"+tag(c),zip(c,"eps"),finFmt(c),true,false,false,"L",null,true));
      return out}));
  }else if(TAB==="PER"){const series=[];comps.forEach((c,ci)=>{const pe=peSeries(c),st=stats(inRange(pe));
      series.push(S("Precio"+tag(c),c.price,priceFmt(c),false,true,false,"L",ci?"#7ea6d8":inkCol()));
      series.push(S("P/E trailing"+tag(c),pe,fmtX,false,false,false,"R",ci?"#f7c948":"#f59e0b"));
      if(!B&&st.med){series.push(
        S("High P/E",pe.map(p=>[p[0],st.max]),fmtX,false,false,true,"R","#e74c3c"),
        S("Mediana P/E",pe.map(p=>[p[0],st.med]),fmtX,false,false,true,"R","#8a94a6"),
        S("Low P/E",pe.map(p=>[p[0],st.min]),fmtX,false,false,true,"R","#2ecc71"));}
      });P.push({title:"PER (trailing, no NTM)",series,dual:true});
  }else if(TAB==="PER vs Chart"){
    const series=[];comps.forEach((c,ci)=>{
      series.push(S("Precio"+tag(c),c.price,priceFmt(c),false,true,false,"L",ci?"#7ea6d8":inkCol()));
      series.push(S("P/E trailing"+tag(c),peSeries(c),fmtX,false,false,false,"R",ci?"#f7c948":"#f59e0b"));});
    P.push({title:"Precio + PER trailing actual superpuestos",series,dual:true});
    add("Drawdown",comps.map(c=>{let peak=0;return S("Drawdown %"+tag(c),inRange(c.price).map(p=>{peak=Math.max(peak,p[1]);return[p[0],100*(p[1]/peak-1)]}),fmtP)}));
  }else if(TAB==="Cash Flow"){const keys=[["cfo","CFO (LTM)"],["fcf","FCF (LTM)"],["ffo","FFO aprox. (LTM)"],["acq","Cash Acq. (LTM)"],["net","Net Income (LTM)"],["repurchase","Repurchase Stock (LTM)"],["divs","Stk Divs (LTM)"],["sbc","Stk Comp (LTM)"],["capex","CAPEX (LTM)"],["cfo_proxy","Beneficio neto + D&A (aprox.)"]];
    const cfCol={cfo:"#3b82f6",fcf:"#22c55e",ffo:"#48c9b0",acq:"#f2f5fa",net:"#f59e0b",repurchase:"#f7dc6f",divs:"#bb8fce",sbc:"#e74c3c",capex:"#8a94a6",cfo_proxy:"#85c1e9"};
    // Solo series que constan: en banca no hay CAPEX comparable y en
    // Europa falta a menudo la compensación en acciones; sin huecos.
    add("Cash Flow",comps.flatMap(c=>keys.filter(([k])=>hasSeries(c,k)&&
      (k!=="ffo"||isREIT(c))&&(k!=="cfo_proxy"||!hasSeries(c,"cfo")))
      .map(([k,n])=>S(n+tag(c),zip(c,k),fmtCur(c),true,false,false,"L",cfCol[k],true))));
  }else if(TAB==="Balance"){const c=A;
    add("Balance",[S("Total Assets (FQ)",zip(c,"assets"),fmtCur(c),true,false,false,"L",null,true),S("Liabilities (FQ)",zip(c,"liab"),fmtCur(c),true,false,false,"L",null,true),S("Total Equity (FQ)",zip(c,"equity"),fmtCur(c),true,false,false,"L",null,true)]);
    if(hasSeries(c,"debt"))add("Deuda y caja",[S("Total Debt (FQ)",zip(c,"debt"),fmtCur(c),true,false,false,"L",null,true),S("Cash/ST Investments (FQ)",zip(c,"cashst"),fmtCur(c),true,false,false,"L",null,true)]);
    else add("Pasivos y patrimonio",[S("Pasivos totales (FQ)",zip(c,"liab"),fmtCur(c),true,false,false,"L",null,true),S("Patrimonio (FQ)",zip(c,"equity"),fmtCur(c),true,false,false,"L",null,true),S("Caja e inv. a corto (FQ)",zip(c,"cashst"),fmtCur(c),true,false,false,"L",null,true)]);
    if(isFin(c)||!fresh(c,"ebit"))
      add("Solvencia y rentabilidad",[S("ROE (LTM)",ratio(c,"net","equity",100),fmtP),
        S("ROA (LTM)",ratio(c,"net","assets",100),fmtP),
        S("Patrimonio / Activos % (FQ)",ratio(c,"equity","assets",100),fmtP),
        S("Apalancamiento pasivos/patrimonio (FQ)",ratio(c,"liab","equity"),fmtX)]);
    else
      add("Ratios",[S("EBIT / IE (LTM)",ratio(c,"ebit","interest"),fmtX),S("Net Debt / EBITDA (LTM)",zip(c,null,(cc,i)=>cc.series.ebitda[i]?((cc.series.debt[i]||0)-(cc.series.cashst[i]||0))/cc.series.ebitda[i]:null),fmtX),
        S("Patrimonio / Activos % (FQ)",ratio(c,"equity","assets",100),fmtP)]);
    if(hasSeries(c,"wc"))
      add("Capital circulante",[S("Working Capital (FQ)",zip(c,"wc"),fmtCur(c),true,false,false,"L",null,true),S("Net WC (FQ)",zip(c,"netwc"),fmtCur(c),true,false,false,"L",null,true)]);
    else
      // Banca/seguros/REIT no presentan circulante: solvencia en su lugar.
      add("Solvencia",[S("Patrimonio / Activos % (FQ)",ratio(c,"equity","assets",100),fmtP,true),
        S("Pasivos / Activos % (FQ)",ratio(c,"liab","assets",100),fmtP,true)]);
  }else if(TAB==="Deuda"){
    const sum=(c,keys)=>zip(c,null,(cc,i)=>{const vs=keys.map(k=>cc.series[k][i]).filter(v=>v!=null);return vs.length?vs.reduce((a,b)=>a+b,0):null});
    const net=c=>zip(c,null,(cc,i)=>cc.series.debt[i]!=null&&cc.series.cashst[i]!=null?cc.series.debt[i]-cc.series.cashst[i]:null);
    add("Deuda y caja",comps.flatMap(c=>hasSeries(c,"debt")?[
      S("Deuda total (FQ)"+tag(c),zip(c,"debt"),fmtCur(c),true,false,false,"L","#e74c3c",true),
      S("Deuda neta (FQ)"+tag(c),net(c),fmtCur(c),true,false,false,"L","#f59e0b",true),
      S("Caja e inv. a corto (FQ)"+tag(c),zip(c,"cashst"),fmtCur(c),true,false,false,"L","#2ecc71",true)]:[
      // Sin deuda desglosada en la fuente: pasivos totales, etiquetados.
      S("Pasivos totales (FQ)"+tag(c),zip(c,"liab"),fmtCur(c),true,false,false,"L","#e74c3c",true),
      S("Patrimonio (FQ)"+tag(c),zip(c,"equity"),fmtCur(c),true,false,false,"L","#f59e0b",true),
      S("Caja e inv. a corto (FQ)"+tag(c),zip(c,"cashst"),fmtCur(c),true,false,false,"L","#2ecc71",true)]));
    const cortoLargo=comps.flatMap(c=>[
      S("Vence a corto plazo (FQ)"+tag(c),sum(c,["debt_c","lease_c"]),fmtCur(c),true,false,false,"L","#f1948a",true),
      S("Deuda a largo plazo (FQ)"+tag(c),sum(c,["debt_nc","lease_nc"]),fmtCur(c),true,false,false,"L","#4da3ff",true),
      S("Arrendamientos (FQ)"+tag(c),sum(c,["lease_c","lease_nc"]),fmtCur(c),true,false,false,"L","#bb8fce",true)])
      .filter(x=>x.pts.length);
    if(cortoLargo.length)add("Corto frente a largo plazo",cortoLargo);
    else add("Solvencia",comps.flatMap(c=>[
      S("Patrimonio / Activos % (FQ)"+tag(c),ratio(c,"equity","assets",100),fmtP,true),
      S("Pasivos / Activos % (FQ)"+tag(c),ratio(c,"liab","assets",100),fmtP,true)]));
    add("Deuda neta / EBITDA",comps.flatMap(c=>{
      const nd=zip(c,null,(cc,i)=>cc.series.debt[i]!=null&&cc.series.cashst[i]!=null&&cc.series.ebitda[i]>0?(cc.series.debt[i]-cc.series.cashst[i])/cc.series.ebitda[i]:null);
      if(nd.length&&fresh(c,"ebitda"))return[S("Deuda neta/EBITDA (LTM)"+tag(c),nd,fmtX,false,false,false,"L","#f7c948")];
      // Banca/seguros/REIT sin EBITDA comparable: apalancamiento real.
      return isFin(c)?[S("Apalancamiento pasivos/patrimonio (FQ)"+tag(c),ratio(c,"liab","equity"),fmtX,false,false,false,"L","#f7c948")]
        :[S("Pasivos / Activos % (FQ)"+tag(c),ratio(c,"liab","assets",100),fmtP,false,false,false,"L","#f7c948")]}));
    add("Cobertura de intereses",comps.flatMap(c=>{
      if(fresh(c,"ebit")&&hasSeries(c,"interest"))
        return[S("EBIT / intereses (LTM)"+tag(c),ratio(c,"ebit","interest"),fmtX,false,false,false,"L","#48c9b0")];
      if(hasSeries(c,"ebitda")&&hasSeries(c,"interest"))
        return[S("EBITDA / intereses (LTM)"+tag(c),ratio(c,"ebitda","interest"),fmtX,false,false,false,"L","#48c9b0")];
      // Sin cobertura comparable: ROE como lectura de solvencia/rentabilidad.
      return[S("ROE (LTM)"+tag(c),ratio(c,"net","equity",100),fmtP,false,false,false,"L","#48c9b0")]}));
  }else if(TAB==="Retornos"){add("Retornos",comps.flatMap(c=>{
      const out=[];
      if(fresh(c,"ebit"))out.push(S("ROIC (LTM)"+tag(c),ratio(c,"ebit",(cc,i)=>(cc.series.debt[i]||0)+(cc.series.equity[i]||0),100),fmtP));
      out.push(S("ROE (LTM)"+tag(c),ratio(c,"net","equity",100),fmtP),
        S("ROA (LTM)"+tag(c),ratio(c,"net","assets",100),fmtP));
      if(isREIT(c)&&hasSeries(c,"ffo"))out.push(S("FFO / Activos % (LTM)"+tag(c),ratio(c,"ffo","assets",100),fmtP));
      return out}));
  }else if(TAB==="Acciones en circulación"){add("Acciones",comps.map(c=>S("Acciones en circulación"+tag(c),zip(c,"shares"),v=>(v/1e6).toFixed(0)+" M")));
  }else if(TAB==="Margen EBIT"){
    const anyNet=comps.some(c=>marginKey(c)==="net");
    add(comps.length===1?(anyNet?"Margen neto (sin EBIT comparable)":"Margen EBIT"):"Margen EBIT / neto",
      comps.flatMap(c=>{const out=[S(marginLabel(c)+" % (LTM)"+tag(c),ratio(c,marginKey(c),"rev",100),fmtP,true)];
        if(isREIT(c)&&hasSeries(c,"ffo"))out.push(S("Margen FFO % (LTM)"+tag(c),ratio(c,"ffo","rev",100),fmtP,true,false,false,"L","#48c9b0"));
        return out}));
  }else if(TAB==="Valoración"){
    const mult=(c,fn)=>zip(c,null,(cc,i)=>{const v=fn(cc,i);return v!=null&&v>0&&v<=120?v:null});
    const allDefs=[["PER (precio/beneficio)",c=>mult(c,(cc,i)=>{const p=priceFinAt(cc,cc.dates[i]);return p&&cc.series.eps[i]>0?p/cc.series.eps[i]:null})],
      ["EV/EBITDA",c=>mult(c,(cc,i)=>{const e=ev(cc,i);return e&&cc.series.ebitda[i]>0?e/cc.series.ebitda[i]:null})],
      ["EV/EBIT",c=>mult(c,(cc,i)=>{const e=ev(cc,i);return e&&cc.series.ebit[i]>0?e/cc.series.ebit[i]:null})],
      ["EV/FCF",c=>mult(c,(cc,i)=>{const e=ev(cc,i);return e&&cc.series.fcf[i]>0?e/cc.series.fcf[i]:null})],
      ["P/FCF",c=>mult(c,(cc,i)=>{const m=mktcap(cc,i);return m&&cc.series.fcf[i]>0?m/cc.series.fcf[i]:null})],
      ["P/FFO (precio/FFO aprox.)",c=>mult(c,(cc,i)=>{const m=mktcap(cc,i);return m&&cc.series.ffo&&cc.series.ffo[i]>0?m/cc.series.ffo[i]:null})],
      ["P/B (precio/valor en libros)",c=>mult(c,(cc,i)=>{const m=mktcap(cc,i);return m&&cc.series.equity[i]>0?m/cc.series.equity[i]:null})],
      ["P/S (precio/ventas)",c=>mult(c,(cc,i)=>{const m=mktcap(cc,i);return m&&cc.series.rev[i]>0?m/cc.series.rev[i]:null})]];
    // Banca/seguros: EV no es comparable (la deuda es materia prima);
    // PER, P/B y P/S son sus múltiplos. REIT: P/FFO. Solo paneles con datos.
    const defs=allDefs.filter(([name,fn])=>{
      if(name.startsWith("EV/")&&comps.every(c=>isFin(c)))return false;
      if(name.startsWith("P/FFO")&&!comps.some(c=>isREIT(c)))return false;
      if(name.startsWith("PER")&&!comps.every(c=>isFin(c)))return false;
      return comps.some(c=>fn(c).length)});
    defs.forEach(([name,fn])=>{const series=[];
      comps.forEach(c=>{const pts=fn(c);series.push(S(name+tag(c),pts,fmtX));
        if(!B){const st=stats(inRange(pts));if(st.med)series.push(
          S("Máx. "+name,pts.map(p=>[p[0],st.max]),fmtX,false,false,true,"L","#e74c3c"),
          S("Mediana "+name,pts.map(p=>[p[0],st.med]),fmtX,false,false,true,"L","#8a94a6"),
          S("Mín. "+name,pts.map(p=>[p[0],st.min]),fmtX,false,false,true,"L","#2ecc71"));}});
      add(name,series);});
    add("Rentabilidades %",comps.flatMap(c=>[
      S("FCF yield %"+tag(c),zip(c,null,(cc,i)=>{const m=mktcap(cc,i);return m&&cc.series.fcf[i]!=null?100*cc.series.fcf[i]/m:null}),fmtP),
      S("Rentabilidad dividendo %"+tag(c),zip(c,null,(cc,i)=>{const p=priceFinAt(cc,cc.dates[i]);return p&&cc.series.dps[i]!=null?100*cc.series.dps[i]/p:null}),fmtP)]));
  }else if(TAB==="Retorno al accionista"){
    add("Rentabilidad por dividendo y recompras",comps.flatMap(c=>[
      S("Rentabilidad dividendo % (LTM)"+tag(c),zip(c,null,(cc,i)=>{const p=priceFinAt(cc,cc.dates[i]);return p&&cc.series.dps[i]!=null?100*cc.series.dps[i]/p:null}),fmtP,true,false,false,"L","#bb8fce",true),
      S("Recompras netas % cap. (LTM)"+tag(c),zip(c,null,(cc,i)=>{const m=mktcap(cc,i);return m&&cc.series.repurchase[i]!=null?100*cc.series.repurchase[i]/m:null}),fmtP,true,false,false,"L","#f7dc6f",true),
      S("Retorno total % (LTM)"+tag(c),zip(c,null,(cc,i)=>{const m=mktcap(cc,i),p=priceFinAt(cc,cc.dates[i]);
        if(!m||!p)return null;const d=cc.series.dps[i]!=null?100*cc.series.dps[i]/p:0;
        const r=cc.series.repurchase[i]!=null?100*cc.series.repurchase[i]/m:0;return d+r}),fmtP,false,false,false,"L","#2ecc71",true)]));
    add("Payout y dividendo por acción",comps.flatMap(c=>[
      S("Payout % (dividendos/beneficio LTM)"+tag(c),zip(c,null,(cc,i)=>cc.series.divs[i]!=null&&cc.series.net[i]>0?100*cc.series.divs[i]/cc.series.net[i]:null),fmtP,false,false,false,"R","#e74c3c"),
      S("Dividendo por acción (LTM)"+tag(c),zip(c,"dps"),finFmt(c),false,false,false,"L","#bb8fce",true)]));
    P[P.length-1].dual=true;
    add("Importes devueltos (LTM)",comps.flatMap(c=>[
      S("Dividendos pagados (LTM)"+tag(c),zip(c,"divs"),fmtCur(c),true,false,false,"L","#bb8fce",true),
      S("Recompras (LTM)"+tag(c),zip(c,"repurchase"),fmtCur(c),true,false,false,"L","#f7dc6f",true)]));
  }else if(TAB==="Por acción"){add("Por acción",comps.flatMap(c=>{
      const out=[];
      if(hasSeries(c,"eps"))out.push(S("EPS (LTM)"+tag(c),zip(c,"eps"),finFmt(c),true,false,false,"L",null,true));
      if(isREIT(c)&&hasSeries(c,"ffo"))out.push(S("FFO por acción aprox."+tag(c),ratioShares(c,"ffo"),finFmt(c),true,false,false,"L","#48c9b0",true));
      if(hasSeries(c,"fcf")&&!isFin(c))out.push(S("FCF por acción"+tag(c),ratioShares(c,"fcf"),finFmt(c),true,false,false,"L",null,true));
      else if(hasSeries(c,"cfo")&&!isFin(c))out.push(S("CFO por acción"+tag(c),ratioShares(c,"cfo"),finFmt(c),true,false,false,"L",null,true));
      if(hasSeries(c,"equity")&&hasSeries(c,"shares"))out.push(S("Valor en libros por acción"+tag(c),ratioShares(c,"equity"),finFmt(c),true,false,false,"L","#85c1e9",true));
      if(hasSeries(c,"dps"))out.push(S("Dividendo por acción"+tag(c),zip(c,"dps"),finFmt(c),true,false,false,"L",null,true));
      return out}));
  }
  // Sin series vacías en leyenda ni paneles huecos: lo que no consta se
  // explica en la nota de la plantilla, no se dibuja como hueco.
  PANELS=P.map(p=>({...p,series:p.series.filter(x=>x.pts&&x.pts.length)}))
    .filter(p=>p.series.length);
  // Componentes que suman: solo esos se apilan; el total o la serie de
  // referencia se dibuja encima en línea (activos, retorno total…).
  PANELS.forEach(p=>p.series.forEach(x=>{
    x.stack=(TAB==="Balance"&&p.title==="Balance"&&/^(Liabilities|Total Equity)/.test(x.name))||
      (TAB==="Deuda"&&p.title==="Corto frente a largo plazo"&&/^(Vence a corto plazo|Deuda a largo plazo)/.test(x.name))||
      (TAB==="Retorno al accionista"&&p.title==="Importes devueltos (LTM)"&&/^(Dividendos pagados|Recompras) /.test(x.name))||
      (TAB==="Retorno al accionista"&&p.title.startsWith("Rentabilidad por dividendo")&&/^(Rentabilidad dividendo %|Recompras netas %)/.test(x.name));
    // En comparador se apila dentro de cada empresa, nunca entre empresas.
    x.stackKey=B?x.name.split(" ").pop():"";
  }));
  if(!PANELS.length)PANELS=[{title:TAB,series:[]}];
}
function rangeCut(){
  if(RANGE==="ALL"||!REF_DATE)return null;
  const cut=new Date(REF_DATE+"T00:00:00");
  if(RANGE==="YTD")cut.setMonth(0,1);
  else if(RANGE.endsWith("M"))cut.setMonth(cut.getMonth()-parseInt(RANGE));
  else cut.setFullYear(cut.getFullYear()-parseInt(RANGE));
  return cut;
}
function inRange(pts){
  if(RANGE==="ALL"||!pts.length)return pts;
  // Ancla común (último precio), no el último punto de cada serie: una serie
  // antigua sin datos recientes no debe arrastrar el eje años atrás.
  const cut=rangeCut();if(!cut)return pts;
  const cs=cut.toISOString().slice(0,10);
  const out=pts.filter(p=>p[0]>=cs);
  if(!out.length){
    // Fundamentales trimestrales con retraso: si la serie es reciente, últimos 2 puntos.
    const lastD=pts[pts.length-1][0];
    return (new Date(REF_DATE)-new Date(lastD))<270*864e5?pts.slice(-2):[];
  }
  // Rangos cortos con datos trimestrales: incluye el punto anterior para dibujar.
  if(out.length===1){const i=pts.indexOf(out[0]);if(i>0)return[pts[i-1],out[0]]}
  return out;
}
function deudaInfo(el){
  const chips=compsInfo().map(c=>{
    derive(c);const s=c.series,m=metricsOf(c);
    const tag=B?" "+c.ticker:"",chip=(n,v)=>`<span class="chip">${n}: <b>${v}</b></span>`,fb=fmtCur(c);
    const debt=lastR(c,"debt"),cash=lastR(c,"cashst"),liab=lastR(c,"liab"),eq=lastR(c,"equity");
    if(debt==null&&liab==null)return chip("Deuda"+tag,"sin datos en la fuente");
    const net=debt!=null&&cash!=null?debt-cash:null;
    const corto=[lastR(c,"debt_c"),lastR(c,"lease_c")].filter(v=>v!=null);
    const cortoV=corto.length?corto.reduce((a,b)=>a+b,0):null;
    return (debt!=null?chip("Deuda total"+tag,fb(debt))+chip("Deuda neta"+tag,fb(net))
      :chip("Pasivos totales"+tag,fb(liab))+chip("Patrimonio"+tag,fb(eq)))+
      chip("Caja"+tag,fb(cash))+
      chip(m.ndLbl+tag,m.nd==null?"—":(m.ndKind==="pasivos"?fmtP(m.nd):fmtX(m.nd)))+
      chip(m.covLbl+tag,fmtX(m.cov))+
      chip("Vence a corto"+tag,cortoV==null?"sin desglose en la fuente":fb(cortoV)+(debt?" ("+(100*cortoV/debt).toFixed(0)+"%)":""))+
      chip("Dato"+tag,fmtDate(lastDate(c,debt!=null?"debt":"liab")||refDate(c)));
  }).join("");
  el.innerHTML=`<div class="perchips">${chips}</div><p class="note">Cómo leerla: deuda neta = deuda total (incluye arrendamientos) menos caja e inversiones a corto; si es negativa, la empresa tiene caja neta. Deuda neta/EBITDA dice cuántos años de EBITDA harían falta para pagarla (menos es más cómodo); cobertura = EBIT o EBITDA / intereses (más es más cómodo). En banca y seguros la deuda es materia prima: se lee el apalancamiento pasivos/patrimonio y el patrimonio sobre activos. Si la fuente no desglosa la deuda, se muestran los pasivos totales etiquetados, sin inventar el desglose ni vencimientos año a año.</p>`;
}
function perInfo(){
  const el=$("perinfo");if(TAB==="Deuda"){deudaInfo(el);return}
  if(TAB==="Retorno al accionista"){
    const chips=compsInfo().map(c=>{const s=c.series,tag=B?" "+c.ticker:"";
      const chip=(n,v)=>`<span class="chip">${n}: <b>${v}</b></span>`;
      const p=priceFinAt(c,c.dates[c.dates.length-1]);
      const dy=p&&last(s.dps)!=null?100*last(s.dps)/p:null;
      const payout=last(s.divs)!=null&&last(s.net)>0?100*last(s.divs)/last(s.net):null;
      const m=mktcap(c,c.dates.length-1);
      const by=m&&last(s.repurchase)!=null?100*last(s.repurchase)/m:null;
      return chip("Rent. dividendo"+tag,fmtP(dy))+chip("Payout"+tag,fmtP(payout))+
        chip("Recompras % cap."+tag,fmtP(by))+chip("Retorno total"+tag,fmtP(dy!=null||by!=null?(dy||0)+(by||0):null));
    }).join("");
    el.innerHTML=`<div class="perchips">${chips}</div><p class="note">Retorno total = rentabilidad por dividendo + recompras netas sobre capitalización (LTM). Payout = dividendos pagados / beneficio neto; por encima del 100% la empresa devuelve más de lo que gana. Si una serie no consta en la fuente, va vacía, sin estimar.</p>`;
    return}
  if(TAB!=="PER vs Chart"&&TAB!=="PER"){
    const note=compsInfo().map(c=>{derive(c);return c._equivNote}).filter(Boolean).join(" ");
    el.innerHTML=note?`<p class="note">${esc(note)}</p>`:"";return}
  const chips=compsInfo().map(c=>{
    const pe=inRange(peSeries(c)),pr=inRange(c.price);
    const cur=pe.length?pe[pe.length-1][1]:null,price=pr.length?pr[pr.length-1][1]:null;
    const mx=pr.length?Math.max(...pr.map(p=>p[1])):null,dd=price&&mx?100*(price/mx-1):null;
    const tag=B?" "+c.ticker:"";
    const chip=(n,v)=>`<span class="chip">${n}: <b>${v}</b></span>`;
    const ap=approxForwardPE(c);
    return chip("PER actual"+tag,fmtX(cur))+(TAB==="PER vs Chart"?chip("Drawdown"+tag,fmtP(dd)):"")+
      chip(ap&&ap.consensus?"PER forward consenso":"PER forward aprox."+tag,ap?fmtX(ap.pe):"sin consenso");
  }).join("");
  const pe=peSeries(A),cur=pe.length?pe[pe.length-1][1]:null;
  let frase="";
  if(cur){frase=`${A.ticker} cotiza a ${fmtX(cur)} de PER trailing. Si el precio sube y el PER baja, el beneficio crece más rápido que la cotización; si ambos suben, manda el múltiplo.`}
  const apA=approxForwardPE(A);
  const apTxt=apA&&apA.consensus?`PER forward de consenso de analistas (Yahoo Finance, hoy): ${fmtX(apA.pe)}. Es una estimación, no el PER trailing del gráfico.`:
    apA?`PER forward aproximado ${fmtX(apA.pe)}: precio / (EPS del último periodo ${fmtDate(apA.period)} × ${apA.ppy||4}). No es consenso de analistas.`:
    "Sin consenso de analistas en la fuente gratuita: no se inventa un PER forward. Cuando los datos incluyan el EPS del periodo, se mostrará una aproximación anualizándolo.";
  el.innerHTML=`<div class="perchips">${chips}</div><p class="note">${apTxt}${TAB==="PER"?"":" Precio blanco (log) y PER naranja superpuestos; drawdown debajo. "+frase}</p>`;
}

const REF=/^(High|Low|Mediana|Máx\.|Mín\.)/;
function selSeries(panel){
  if(!panel||!panel.series.length)return null;
  const f=FOCUS&&panel.series.find(s=>s.name===FOCUS);
  return f||panel.series.find(s=>!s.hidden&&!REF.test(s.name))||panel.series[0];
}
function nearestPt(pts,date){
  let best=null,bd=Infinity;const t=new Date(date).getTime();
  for(const p of pts){const dd=Math.abs(new Date(p[0]).getTime()-t);if(dd<bd){bd=dd;best=p}}
  return best;
}
function fmtDate(d){
  const m=["ene","feb","mar","abr","may","jun","jul","ago","sept","oct","nov","dic"];
  const x=new Date(d+"T00:00:00");return x.getDate()+" "+m[x.getMonth()]+" "+x.getFullYear();
}
function fmtSigned(s,v){
  let r=String(s.fmt(v)).replace(".",",");
  if(v>0&&!r.startsWith("+"))r="+"+r;
  return r;
}
function selInfo(){
  if(!SEL)return null;
  const panel=PANELS[SEL.panel];if(!panel)return null;
  const s=selSeries(panel);if(!s||!s._pts||!s._pts.length)return null;
  const p0=nearestPt(s._pts,SEL.d0),p1=nearestPt(s._pts,SEL.d1);
  if(!p0||!p1)return null;
  const [a,b]=p0[0]<=p1[0]?[p0,p1]:[p1,p0];
  const diff=b[1]-a[1],pct=a[1]?100*diff/Math.abs(a[1]):null;
  const arrow=diff>0?"↑":diff<0?"↓":"→";
  const pctTxt=pct==null?"":` (${pct>0?"+":""}${pct.toFixed(2).replace(".",",")} %)`;
  const name=(panel.series.length>1||FOCUS)?s.name+": ":"";
  return{panel,series:s,a,b,diff,pct,
    label:`${name}${fmtSigned(s,diff)}${pctTxt} ${arrow}  ${fmtDate(a[0])} – ${fmtDate(b[0])}`};
}
function drawSelection(x,panel,pi){
  if(!SEL||!panel._geom)return;
  const info=selInfo();if(!info)return;
  const{left,right,top,bot,X}=panel._geom;
  const x1=Math.max(left,Math.min(right,X(info.a[0]))),x2=Math.max(left,Math.min(right,X(info.b[0])));
  if(x2-x1<2)return;
  const col=info.diff<0?"231,76,60":"46,204,113";
  x.fillStyle=`rgba(${col},0.20)`;x.fillRect(x1,top,x2-x1,bot-top);
  x.strokeStyle=pal().ink;x.globalAlpha=.75;x.lineWidth=1;x.setLineDash([4,4]);
  [x1,x2].forEach(xx=>{x.beginPath();x.moveTo(xx,top);x.lineTo(xx,bot);x.stroke()});
  x.setLineDash([]);x.globalAlpha=1;
  if(pi!==SEL.panel)return;
  const sc=panel._geom.scOf?panel._geom.scOf(info.series):null;
  if(sc){x.fillStyle=info.series._col||"#fff";
    [info.a,info.b].forEach(p=>{x.beginPath();x.arc(X(p[0]),sc.Y(p[1]),4,0,7);x.fill();
      x.strokeStyle=pal().bg;x.lineWidth=1.5;x.stroke()});}
  x.font="600 12.5px system-ui";
  const tw=x.measureText(info.label).width,pad=10,lw=tw+pad*2,lh=26;
  let lx=Math.min(Math.max(left,(x1+x2)/2-lw/2),Math.max(left,right-lw));
  const ly=top+8;
  x.fillStyle=pal().selBg;
  x.beginPath();
  if(x.roundRect)x.roundRect(lx,ly,lw,lh,7);else x.rect(lx,ly,lw,lh);
  x.fill();x.strokeStyle=pal().selLine;x.lineWidth=1;x.stroke();
  x.fillStyle=info.diff<0?"#e74c3c":info.diff>0?"#1e9e57":pal().selTxt;
  x.fillText(info.label,lx+pad,ly+17);
}
function compsInfo(){return B?[A,B]:[A]}

function boxTextCol(hex){
  const n=parseInt(hex.slice(1),16),r=n>>16&255,g=n>>8&255,b=n&255;
  return (0.299*r+0.587*g+0.114*b)>165?"#0b0f17":"#ffffff";
}
function drawValueBoxes(x,panel,top,bot,right){
  if(!panel._geom)return;
  const isArea=panel.series.some(s=>s.area);
  if(!panel.dual&&!isArea)return;
  // Enfocar no cambia escala ni dominio: se conservan todas las cajas y
  // solo se destaca la serie pinchada atenuando las demás.
  const vis=panel.series.filter(s=>!s.hidden&&s._pts&&s._pts.length);
  const groups={};
  vis.forEach(s=>{
    const colKey=panel.dual?(s.axis==="R"?"R":"L"):"L";
    const last=s._pts[s._pts.length-1];
    const y=panel._geom.scOf(s).Y(last[1]);
    let label=String(s.fmt(last[1])).replace(".",",");
    if(/^High/.test(s.name))label="H "+label;
    else if(/^Mediana/.test(s.name))label="Med "+label;
    else if(/^Low/.test(s.name))label="L "+label;
    (groups[colKey]=groups[colKey]||[]).push({s,y0:y,y,label});
  });
  const W=x.canvas.clientWidth||right+180;
  Object.entries(groups).forEach(([key,items])=>{
    const bw=panel.dual?66:80,bh=17,gap=3,step=bh+gap;
    let bx=panel.dual?(key==="R"?right+5:right+76):right+5;
    bx=Math.min(bx,Math.max(right+2,W-bw-4));
    items.sort((a,b)=>a.y-b.y);
    const lo=top+bh/2,hi=bot-bh/2;
    items.forEach(it=>it.y=Math.max(lo,Math.min(hi,it.y)));
    for(let pass=0;pass<12;pass++){
      for(let i=1;i<items.length;i++)
        if(items[i].y-items[i-1].y<step)items[i].y=items[i-1].y+step;
      if(items.length&&items[items.length-1].y>hi){
        items[items.length-1].y=hi;
        for(let i=items.length-2;i>=0;i--)
          if(items[i+1].y-items[i].y<step)items[i].y=items[i+1].y-step;
      }
      if(items.length&&items[0].y<lo){
        items[0].y=lo;
        for(let i=1;i<items.length;i++)
          if(items[i].y-items[i-1].y<step)items[i].y=items[i-1].y+step;
      }
    }
    items.forEach(it=>{
      const col=it.s._col||"#8a94a6";
      if(Math.abs(it.y-it.y0)>2){
        x.strokeStyle=col;x.globalAlpha=.55;x.lineWidth=1;
        x.beginPath();x.moveTo(right+1,it.y0);x.lineTo(bx,it.y);x.stroke();x.globalAlpha=1;
      }
      const dimBox=FOCUS&&it.s.name!==FOCUS,focusBox=FOCUS===it.s.name;
      x.globalAlpha=dimBox?0.28:1;
      x.fillStyle=col;x.beginPath();
      if(x.roundRect)x.roundRect(bx,it.y-bh/2,bw,bh,4);else x.rect(bx,it.y-bh/2,bw,bh);
      x.fill();
      if(focusBox){x.strokeStyle="#ffffff";x.lineWidth=1.6;x.stroke()}
      x.fillStyle=boxTextCol(col);x.font=(focusBox?"800 ":"700 ")+"10px system-ui";
      let label=it.label;
      while(label.length>4&&x.measureText(label).width>bw-10)label=label.slice(0,-2);
      if(label!==it.label)label=label.slice(0,-1)+"…";
      x.fillText(label,bx+5,it.y+3.5);
      x.globalAlpha=1;
    });
  });
}

function drawEarnings(x,panel,pi){
  panel._earnings=[];
  if(pi!==0||TAB==="Tabla"||TAB==="Segmentos"||TAB==="Ranking calidad"||TAB==="Calendario resultados"||!panel._geom)return;
  const{left,right,bot,X,d0,d1}=panel._geom;
  compsInfo().forEach((c,ci)=>{
    const col=ci?"#f7c948":pal().ink;
    earningsOf(c).forEach(e=>{
      const d=new Date(e.date+"T00:00:00");if(d<d0||d>d1)return;
      const px=X(e.date);if(px<left||px>right)return;
      panel._earnings.push({x:px,...e,ticker:c.ticker});
      x.save();x.fillStyle=col;x.strokeStyle=pal().bg;x.lineWidth=1;
      x.beginPath();x.moveTo(px,bot-7);x.lineTo(px+4,bot-2);x.lineTo(px,bot+3);x.lineTo(px-4,bot-2);x.closePath();x.fill();x.stroke();x.restore();
    });
  });
}
async function renderRanking(){
  const fav=favs();
  let tickers=fav.length?fav:Object.keys(CACHE);
  const rows=[];
  for(const t of tickers){
    let c=CACHE[t];
    if(!c){try{const r=await fetch(`data/companies/${t}.json`);if(r.ok){c=derive(await r.json());CACHE[t]=c}}catch(_){}}
    if(c)rows.push(quality(c));
  }
  const key={score:"score",roic:"roic",mf:"mf",nd:"nd",growth:"growth"}[RANK_SORT];
  rows.sort((a,b)=>RANK_SORT==="nd"?(a.nd??1e9)-(b.nd??1e9):(b[key]??-1e9)-(a[key]??-1e9));
  window._rankRows=rows;
  const btn=(k,n)=>`<button data-rank="${k}" class="${RANK_SORT===k?"on":""}">${n}</button>`;
  let h=`<p class="note" style="padding:4px 2px">${fav.length?"Ranking de tus favoritos (guardados en este navegador).":"Aún no hay favoritos: ranking de empresas abiertas en esta sesión. Marca ☆ Favorito para fijar las tuyas."} Puntuación 0-100 con ROIC o ROE, margen FCF o equivalente, deuda o apalancamiento y crecimiento 5a; pulsa una columna para ordenar.</p>
  <div class="rankctl">${btn("score","Puntuación")}${btn("roic","ROIC/ROE")}${btn("mf","Margen caja")}${btn("nd","Deuda/apalancamiento")}${btn("growth","Crecimiento 5a")}<button id="csvrank">Descargar CSV</button></div>`;
  if(!rows.length)h+='<div class="empty"><b>Sin empresas para clasificar</b>Abre alguna empresa o marca favoritos con ☆ y el ranking se construye solo.</div>';
  else h+=`<div class="tblwrap"><table><thead><tr><th>#</th><th>Empresa</th><th>Puntuación</th><th>ROIC/ROE</th><th>Margen caja</th><th>Deuda/apalancamiento</th><th>Crecimiento 5a</th></tr></thead><tbody>`+
    rows.map((r,i)=>`<tr><td>${i+1}</td><td><b>${r.ticker}</b> ${esc(r.name)}${r.market?` <span class="badge">${esc(r.market)}</span>`:""}</td><td><b>${r.score==null?"—":r.score.toFixed(0)}</b></td><td>${fmtP(r.roic)}</td><td>${fmtP(r.mf)}</td><td>${fmtX(r.nd)}</td><td>${fmtP(r.growth)}</td></tr>`).join("")+"</tbody></table></div>";
  $("extra").innerHTML=h;$("legend").innerHTML="";
  $("extra").querySelectorAll("[data-rank]").forEach(b=>b.onclick=()=>{RANK_SORT=b.dataset.rank;renderRanking()});
  const cb=$("csvrank");if(cb)cb.onclick=exportCSV;
}
function draw(){
  buildPanels();renderLegend();
  const cv=$("cv"),wrap=$("chartwrap"),dpr=devicePixelRatio||1;
  const W=Math.max(280,wrap.clientWidth-12);
  const vh=document.fullscreenElement?innerHeight-70:innerHeight-238;
  let H=Math.max(innerWidth<=820?380:440,Math.min(820,vh));
  if(PANELS.length>2)H=Math.min(1400,Math.round(H*(0.6+0.32*PANELS.length)));
  cv.width=W*dpr;cv.height=H*dpr;cv.style.height=H+"px";
  const x=cv.getContext("2d");x.scale(dpr,dpr);x.fillStyle=pal().bg;x.fillRect(0,0,W,H);
  $("extra").innerHTML="";perInfo();
  if(TAB==="Tabla"){cv.style.display="none";renderTable();return}
  if(TAB==="Ranking calidad"){cv.style.display="none";renderRanking();return}
  if(TAB==="Calendario resultados"){cv.style.display="none";renderCalendar();return}
  if(TAB==="Segmentos"){cv.style.display="none";$("extra").innerHTML=`<div class="empty"><b>Segmentos sin datos en la fuente</b>${A.region==="eu"?"La fuente europea no trae el desglose por segmento o geografía; consta en el informe anual de la empresa.":"La empresa presenta el desglose por segmento en su informe anual ante la SEC; no consta en los datos gratuitos."}<br>El resto de plantillas funciona con lo que consta, sin estimar lo que falta.</div>`;return}
  cv.style.display="block";
  const ph=H/PANELS.length;
  let common=null;
  if(TAB==="PER vs Chart"){const pr=inRange(A.price);if(pr.length)common=[new Date(pr[0][0]),new Date(pr[pr.length-1][0])]}
  PANELS.forEach((panel,pi)=>{
    const top=pi*ph+20,bot=(pi+1)*ph-22,left=6,right=panel.dual&&panel.series.some(s=>!s.hidden&&s.axis==="R")?W-142:(panel.series.some(s=>s.area)?W-86:W-76);
    x.fillStyle=pal().title;x.font="600 11px system-ui";x.fillText(panel.title.toUpperCase(),left,pi*ph+13);
    let all=[];panel.series.forEach(s=>{s._pts=inRange(s.pts);if(!s.hidden)all=all.concat(s._pts)});
    if(!all.length){x.save();x.textAlign="center";x.font="600 12px system-ui";x.fillStyle=pal().axis;
      x.fillText("Sin datos en la fuente para esta plantilla",left+(right-left)/2,top+(bot-top)/2);
      x.font="11px system-ui";x.fillText("No se estima lo que no consta",left+(right-left)/2,top+(bot-top)/2+18);x.restore();return}
    // Sin zoom al enfocar: la escala siempre se calcula con todas las
    // series del panel, igual que en «Ver todo».
    const vis=panel.series.filter(s=>!s.hidden);
    const scaleFor=list=>{
      let vals=[];list.forEach(s=>s._pts.forEach(p=>vals.push(p[1])));
      const log=list.some(s=>s.log);let mn=Math.min(...vals),mx=Math.max(...vals);
      // Barras y apiladas parten de cero (salvo precio logarítmico) y la
      // escala apilada debe caber la suma de componentes, no cada uno.
      if((chartType()==="bar"||chartType()==="stack")&&!log){mn=Math.min(mn,0);mx=Math.max(mx,0)}
      if(chartType()==="stack"){
        const sums={};
        list.filter(s=>s.stack).forEach(s=>s._pts.forEach(p=>{
          const k=(s.stackKey||"")+"|"+p[0],a=sums[k]||(sums[k]=[0,0]);
          if(p[1]>=0)a[0]+=p[1];else a[1]+=p[1]}));
        Object.values(sums).forEach(([pos,neg])=>{mx=Math.max(mx,pos);mn=Math.min(mn,neg)});
      }
      if(log){mn=Math.max(mn,0.01)}const pad=(mx-mn)*0.08||1;if(!log){mn-=pad;mx+=pad}
      return{mn,mx,log,fmt:list[0].fmt,
        Y:v=>log?bot-(bot-top)*(Math.log(Math.max(v,mn))-Math.log(mn))/(Math.log(mx)-Math.log(mn)):bot-(bot-top)*(v-mn)/(mx-mn)}};
    const scales={};
    if(panel.dual&&vis.some(s=>s.axis==="R")&&vis.some(s=>s.axis!=="R")){
      scales.L=scaleFor(vis.filter(s=>s.axis!=="R").length?vis.filter(s=>s.axis!=="R"):panel.series.filter(s=>s.axis!=="R"));
      scales.R=scaleFor(vis.filter(s=>s.axis==="R").length?vis.filter(s=>s.axis==="R"):panel.series.filter(s=>s.axis==="R"));
    }else scales.L=scaleFor(vis);
    const scOf=s=>panel.dual&&s.axis==="R"?scales.R:scales.L;
    const {mn,mx,log}=scales.L;const Y=scales.L.Y;
    const dates=all.map(p=>p[0]).sort(),rc=rangeCut();
    const d0=common?common[0]:(rc?new Date(Math.min(rc,new Date(dates[0]))):new Date(dates[0])),d1=common?common[1]:(rc?new Date(REF_DATE):new Date(dates[dates.length-1]));
    const X=d=>left+(right-left)*(new Date(d)-d0)/Math.max(1,(d1-d0));
    x.strokeStyle=pal().grid;x.fillStyle=pal().axis;x.font="10.5px system-ui";
    for(let g=0;g<=4;g++){const y=bot-(bot-top)*g/4;x.beginPath();x.moveTo(left,y);x.lineTo(right,y);x.globalAlpha=.55;x.stroke();x.globalAlpha=1;
      if(panel.dual&&scales.R){
        const vl=log?Math.exp(Math.log(mn)+(Math.log(mx)-Math.log(mn))*g/4):mn+(mx-mn)*g/4;
        const vr=scales.R.mn+(scales.R.mx-scales.R.mn)*g/4;
        x.fillStyle="#f59e0b";x.fillText(scales.R.fmt(vr),right+6,y+4);
        x.fillStyle=pal().ink;x.fillText(scales.L.fmt(vl),right+82,y+4);
        x.fillStyle=pal().axis;
      }else if(!panel.series.some(s=>s.area))x.fillText(panel.series[0].fmt(mn+(mx-mn)*g/4),right+6,y+4)}
    // Eje X adaptativo: meses en rangos cortos y años sin repetir en rangos largos.
    const spanDays=(d1-d0)/864e5,mon=["ene","feb","mar","abr","may","jun","jul","ago","sept","oct","nov","dic"];
    const tickLabel=d=>spanDays<=400?mon[d.getMonth()]+" "+String(d.getFullYear()).slice(2):String(d.getFullYear());
    const seenTick=new Set();
    for(let g=0;g<=5;g++){const d=new Date(d0.getTime()+(d1-d0)*g/5),lab=tickLabel(d);if(seenTick.has(lab))continue;seenTick.add(lab);
      const tx=Math.min(right-18,Math.max(left,X(d.toISOString().slice(0,10))-14));x.fillText(lab,tx,bot+16)}
    panel._geom={left,right,top,bot,X,scOf,d0,d1};
    x.save();x.beginPath();x.rect(left,top,right-left,bot-top);x.clip();
    // Tipo de gráfico de esta plantilla. Las referencias (High/Mediana/
    // Low, Máx./Mín.) quedan siempre en línea discontinua y la banda de
    // drawdown no cambia; el resto sigue el tipo elegido.
    const type=chartType();
    const drawable=panel.series.filter(s=>!s.hidden&&!REF.test(s.name));
    const stackSeries=type==="stack"?drawable.filter(s=>s.stack):[];
    const stackBase=new Map(),stackGroups=[...new Set(stackSeries.map(s=>s.stackKey||""))];
    // Agrupar barras solo si las series comparten cadencia; en doble eje
    // (precio diario frente a PER trimestral) van centradas en su fecha.
    const lens=drawable.map(s=>s._pts.length);
    const offsetBars=!panel.dual&&lens.length>1&&Math.min(...lens)>0.5*Math.max(...lens);
    const stepOf=s=>{let step=26,prev=null;
      for(const p of s._pts){const px=X(p[0]);if(prev!=null&&px>prev)step=Math.min(step,px-prev);prev=px}
      return step};
    const drawSeries=(s,si)=>{
      const col=s.col||COLORS[(PANELS.slice(0,pi).reduce((n,p)=>n+p.series.length,0)+si)%COLORS.length];s._col=col;
      if(s.hidden||!s._pts.length)return;
      const dim=FOCUS&&s.name!==FOCUS,sc=scOf(s);
      const eff=REF.test(s.name)?"line":type;
      if(eff==="bar"||(eff==="stack"&&!stackSeries.length)){
        const y0=sc.log?bot:sc.Y(0),gn=offsetBars?drawable.length:1;
        const bw=Math.max(0.8,Math.min(16,(stepOf(s)*0.82)/gn));
        const off=offsetBars?(drawable.indexOf(s)-(gn-1)/2)*bw:0;
        x.fillStyle=col;
        x.globalAlpha=dim?0.10:(FOCUS===s.name?0.95:(panel.dual?0.62:0.78));
        s._pts.forEach(p=>{const px=X(p[0])+off,py=sc.Y(p[1]);
          x.fillRect(px-bw/2,Math.min(py,y0),bw,Math.max(1,Math.abs(y0-py)))});
        x.globalAlpha=1;return;
      }
      if(eff==="stack"&&s.stack){
        const gn=Math.max(1,stackGroups.length);
        const bw=Math.max(1.5,Math.min(22,(stepOf(s)*0.72)/gn));
        const off=(stackGroups.indexOf(s.stackKey||"")-(gn-1)/2)*bw;
        x.fillStyle=col;x.globalAlpha=dim?0.10:(FOCUS===s.name?0.95:0.82);
        s._pts.forEach(p=>{
          const k=(s.stackKey||"")+"|"+p[0],base=stackBase.get(k)||{pos:0,neg:0};
          let from,to;
          if(p[1]>=0){from=base.pos;to=base.pos+p[1];base.pos=to}
          else{from=base.neg;to=base.neg+p[1];base.neg=to}
          stackBase.set(k,base);
          const px=X(p[0])+off,y1=sc.Y(from),y2=sc.Y(to);
          x.fillRect(px-bw/2,Math.min(y1,y2),bw,Math.max(1,Math.abs(y2-y1)))});
        x.globalAlpha=1;return;
      }
      // Línea, área, escalón y puntos; en modo apiladas, lo que no suma
      // (total, ratios) se dibuja en línea sobre las barras.
      const mode=eff==="stack"?"line":eff;
      x.globalAlpha=dim?0.10:1;x.strokeStyle=col;x.fillStyle=col;
      x.lineWidth=FOCUS===s.name?2.4:1.2;
      x.shadowColor=FOCUS===s.name?col:"transparent";x.shadowBlur=FOCUS===s.name?7:0;
      if(mode==="points"){
        const r=s._pts.length>300?1.4:(FOCUS===s.name?3:2.3);
        x.globalAlpha=dim?0.15:0.9;
        s._pts.forEach(p=>{x.beginPath();x.arc(X(p[0]),sc.Y(p[1]),r,0,7);x.fill()});
        x.globalAlpha=1;x.shadowBlur=0;x.shadowColor="transparent";return;
      }
      const path=()=>{x.beginPath();let prevY=null;
        s._pts.forEach((p,i)=>{const px=X(p[0]),py=sc.Y(p[1]);
          if(!i)x.moveTo(px,py);
          else if(mode==="step"){x.lineTo(px,prevY);x.lineTo(px,py)}
          else x.lineTo(px,py);
          prevY=py})};
      if(mode==="area"){
        const baseY=sc.log?bot:sc.Y(Math.max(sc.mn,Math.min(sc.mx,0)));
        path();x.lineTo(X(s._pts[s._pts.length-1][0]),baseY);
        x.lineTo(X(s._pts[0][0]),baseY);x.closePath();
        x.save();x.globalAlpha=dim?0.02:(FOCUS===s.name?0.22:0.13);x.fill();x.restore();
        x.globalAlpha=dim?0.10:1;path();
      }else path();
      x.setLineDash(s.dash?[5,4]:[]);x.stroke();x.setLineDash([]);
      x.globalAlpha=1;x.shadowBlur=0;x.shadowColor="transparent";
    };
    // Apiladas primero para que el total en línea quede encima.
    const order=panel.series.map((s,si)=>[s,si])
      .sort((a,b)=>((type==="stack"&&b[0].stack?1:0)-(type==="stack"&&a[0].stack?1:0)));
    order.forEach(([s,si])=>drawSeries(s,si));
    // Banda de drawdown integrada en el mismo panel (Chart unificado).
    panel.series.filter(s=>s.ddband&&s._pts.length).forEach((s,di)=>{
      const bandH=(bot-top)*0.20,bandTop=bot-bandH;
      const minDD=Math.min(-5,...s._pts.map(p=>p[1]));
      const Ydd=v=>bandTop+bandH*Math.min(1,Math.abs(Math.min(0,v))/Math.abs(minDD));
      x.save();x.beginPath();x.rect(left,top,right-left,bot-top);x.clip();
      x.beginPath();let st=false;
      s._pts.forEach(p=>{const px=X(p[0]),py=Ydd(p[1]);if(!st){x.moveTo(px,bandTop);x.lineTo(px,py);st=true}else x.lineTo(px,py)});
      x.lineTo(X(s._pts[s._pts.length-1][0]),bandTop);x.closePath();
      x.fillStyle=di?"rgba(247,201,72,0.30)":"rgba(231,76,60,0.32)";x.fill();
      x.strokeStyle=di?"#f7c948":"#e74c3c";x.lineWidth=1;x.beginPath();st=false;
      s._pts.forEach(p=>{const px=X(p[0]),py=Ydd(p[1]);if(!st){x.moveTo(px,py);st=true}else x.lineTo(px,py)});
      x.stroke();x.restore();
      if(di===0){x.fillStyle=pal().axis;x.font="10px system-ui";
        const cur=s._pts[s._pts.length-1][1];
        x.fillText("Drawdown (banda inferior) · máx. "+fmtP(minDD)+" · actual "+fmtP(cur),left+2,bandTop-3);}
    });
    x.restore();
    drawEarnings(x,panel,pi);drawSelection(x,panel,pi);drawValueBoxes(x,panel,top,bot,right);
    if(HOVER&&TAB==="PER vs Chart"){const hx=panel._geom.X(HOVER);
      x.strokeStyle=pal().ink;x.globalAlpha=.45;x.setLineDash([4,4]);
      x.beginPath();x.moveTo(hx,top);x.lineTo(hx,bot);x.stroke();x.setLineDash([]);x.globalAlpha=1}
  });
}
function renderLegend(){
  const el=$("legend");el.innerHTML="";
  if(FOCUS){const b=document.createElement("button");b.textContent="Ver todo";b.className="tbtn";b.onclick=()=>{FOCUS=null;draw()};el.appendChild(b)}
  if(GRAPH_TABS.includes(TAB)){
    const wrap=document.createElement("div");wrap.className="charttype";
    wrap.setAttribute("role","group");wrap.setAttribute("aria-label","Tipo de gráfico de esta plantilla");
    const lab=document.createElement("span");lab.textContent="Gráfico";wrap.appendChild(lab);
    chartTypesFor().forEach(([k,n])=>{
      const b=document.createElement("button");b.className="tbtn"+(chartType()===k?" on":"");
      b.textContent=n;b.setAttribute("aria-pressed",chartType()===k?"true":"false");
      b.title=k==="stack"?"Apila solo los componentes que suman; el total va en línea. Se recuerda en esta plantilla."
        :"Ver esta plantilla en "+n.slice(2).toLowerCase()+" (se recuerda en esta plantilla)";
      b.onclick=()=>{setChartType(k);draw()};
      wrap.appendChild(b)});
    el.appendChild(wrap);
  }
  if(TAB==="Chart"){
    const b=document.createElement("button");b.className="tbtn";
    b.textContent=showDD()?"Drawdown: sí":"Solo precio";
    b.title="Mostrar u ocultar la banda de drawdown integrada";
    b.onclick=()=>{LS.set("gv-dd",!showDD());draw()};
    el.appendChild(b);
  }
  PANELS.forEach(p=>p.series.filter(s=>!s.hidden&&!REF.test(s.name)).forEach((s,si)=>{
    const pts=inRange(s.pts),v=pts.length?pts[pts.length-1][1]:null;
    const d=document.createElement("div");d.className="leg"+(FOCUS===s.name?" focus":FOCUS?" dim":"");
    d.style.borderLeftColor=s._col||COLORS[si%COLORS.length];
    d.innerHTML=`<span>${s.name}</span><b>${s.fmt(v)}</b>`;
    d.title="Toca para enfocar";d.onclick=()=>{FOCUS=FOCUS===s.name?null:s.name;draw()};
    el.appendChild(d);
  }));
}
function tableRows(){
  derive(A);
  const anchor=["net","assets","rev"].map(k=>lastDate(A,k)).filter(Boolean).sort().pop()||A.dates[A.dates.length-1];
  const years={};A.dates.forEach((d,i)=>{const y=d.slice(0,4);
    if(d<=anchor&&(!years[y]||A.series.net[i]!=null||A.series.assets[i]!=null))years[y]=i});
  const ys=Object.keys(years).sort().slice(-10);
  const defs=[[isFin(A)?"Ingresos netos":"Ingresos","rev"],["EBIT","ebit"],["Beneficio neto","net"],
    ["FFO aprox.","ffo"],["CFO","cfo"],["FCF","fcf"],["CAPEX","capex"],[marginLabel(A)+" %",null],
    ["ROE %","roe"],["EPS","eps"],["Dividendo/acción","dps"],["Activos","assets"],
    ["Pasivos","liab"],["Patrimonio","equity"],["Deuda","debt"],["Acciones","shares"]];
  const mk=marginKey(A);
  const rows=defs.map(([n,k])=>[n,...ys.map(y=>{const i=years[y];
    if(k==="roe")return A.series.net[i]!=null&&A.series.equity[i]>0?100*A.series.net[i]/A.series.equity[i]:null;
    return k?(A.series[k]?A.series[k][i]:null):(A.series.rev[i]&&A.series[mk][i]!=null?100*A.series[mk][i]/A.series.rev[i]:null)})])
    .filter(r=>r.slice(1).some(v=>v!=null));
  return{ys,rows};
}
function growthRows(){
  const defs=[["Ingresos","rev"],["Beneficio neto","net"],["EPS","eps"],["FCF","fcf"]];
  if(isREIT(A)&&hasSeries(A,"ffo"))defs.push(["FFO aprox.","ffo"]);
  return defs.map(([n,k])=>[n,...[1,3,5,10].map(y=>cagr(A,k,y))]);
}
function downloadCSV(name,rows){
  const esc=v=>v==null?"":typeof v==="number"?String(Math.round(v*100)/100):`"${String(v).replace(/"/g,'""')}"`;
  const csv="\ufeff"+rows.map(r=>r.map(esc).join(",")).join("\n");
  const a=document.createElement("a");a.download=name;
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
function exportCSV(){
  if(TAB==="Ranking calidad"&&window._rankRows){
    downloadCSV("ranking-calidad.csv",[["#","Ticker","Empresa","Mercado","Puntuación","ROIC/ROE %","Margen caja %","Deuda/apalancamiento","Crecimiento 5a %"],
      ...window._rankRows.map((r,i)=>[i+1,r.ticker,r.name,r.market,r.score,r.roic,r.mf,r.nd,r.growth])]);return}
  const{ys,rows}=tableRows();
  downloadCSV(`${A.ticker}-tabla.csv`,[[`${A.ticker} ${A.name}`,...ys],...rows,[],
    ["Crecimiento CAGR %","1 año","3 años","5 años","10 años"],...growthRows()]);
}
function renderTable(){
  const{ys,rows}=tableRows();const fb=fmtCur(A);
  const fmtFor=n=>n.startsWith("Margen")||n==="ROE %"?fmtP:n==="EPS"||n.startsWith("Dividendo")?finFmt(A):
    n==="Acciones"?v=>v==null?"—":(v/1e6).toFixed(0)+" M":fb;
  let h=`<div class="rankctl"><button id="csvtable">Descargar CSV</button></div>`+
    "<div class='tblwrap'><table><thead><tr><th>Concepto (LTM)</th>"+ys.map(y=>`<th>${y}</th>`).join("")+"</tr></thead><tbody>";
  rows.forEach(r=>{const f=fmtFor(r[0]);
    h+=`<tr><td>${r[0]}</td>`+r.slice(1).map(v=>`<td>${f(v)}</td>`).join("")+"</tr>"});
  h+="</tbody></table></div><div class='tbltitle'>Crecimiento (CAGR)</div>"+
    "<div class='tblwrap'><table><thead><tr><th>Concepto</th><th>1 año</th><th>3 años</th><th>5 años</th><th>10 años</th></tr></thead><tbody>"+
    growthRows().map(r=>`<tr><td>${r[0]}</td>`+r.slice(1).map(v=>`<td>${fmtP(v)}</td>`).join("")+"</tr>").join("")+
    "</table></div><p class='note' style='padding:4px 2px'>CAGR sobre valores LTM; «—» si no hay histórico suficiente o el valor inicial no es positivo. En Europa el histórico fundamental es más corto, así que 10 años puede no constar.</p>";
  $("extra").innerHTML=h;$("legend").innerHTML="";
  const b=$("csvtable");if(b)b.onclick=exportCSV;
}
async function renderCalendar(){
  const fav=favs(),tickers=fav.length?fav:recents();
  const rows=[];
  for(const t of tickers){
    let c=CACHE[t];
    if(!c){try{const r=await fetch(`data/companies/${t}.json`);if(r.ok){c=derive(await r.json());CACHE[t]=c}}catch(_){}}
    if(c)rows.push(c);
  }
  const today=new Date().toISOString().slice(0,10);
  rows.sort((a,b)=>((a.next_earnings||{}).date||"9999").localeCompare((b.next_earnings||{}).date||"9999"));
  let h=`<p class="note" style="padding:4px 2px">${fav.length?"Próxima presentación de resultados de tus favoritos":"Aún no hay favoritos: calendario de empresas abiertas recientemente. Marca ☆ Favorito para fijar las tuyas."} Fuente: Yahoo Finance; «estimada» cuando la empresa aún no la ha confirmado. Si una empresa no trae fecha en los datos, se rellenará en la próxima actualización diaria; no se inventa.</p>`;
  if(!rows.length)h+='<div class="empty"><b>Calendario vacío</b>Abre alguna empresa o marca favoritos con ☆ y aquí verás sus próximos resultados.</div>';
  else h+=`<div class="tblwrap"><table><thead><tr><th>Empresa</th><th>Próximos resultados</th><th>En</th><th>Tipo</th></tr></thead><tbody>`+
    rows.map(c=>{const ne=c.next_earnings;
      const days=ne&&ne.date?Math.round((new Date(ne.date)-new Date(today))/864e5):null;
      return `<tr><td><b>${c.ticker}</b> ${esc(c.name)}${c.market?` <span class="badge">${esc(c.market)}</span>`:""}</td>`+
      `<td>${ne&&ne.date?fmtDate(ne.date):"sin fecha en los datos"}</td>`+
      `<td>${days==null?"—":days<0?"ya pasada":days===0?"hoy":days+" días"}</td>`+
      `<td>${ne?(ne.estimate?"estimada":"confirmada"):"—"}</td></tr>`}).join("")+"</tbody></table></div>";
  $("extra").innerHTML=h;$("legend").innerHTML="";
}
function cagr(comp,key,years){const s=comp.series[key],dates=comp.dates;let li=-1;
  for(let i=s.length-1;i>=0;i--)if(s[i]!=null){li=i;break}if(li<0)return null;
  const target=new Date(dates[li]);target.setFullYear(target.getFullYear()-years);
  let bi=-1,bd=1e18;dates.forEach((d,i)=>{if(s[i]!=null){const dd=Math.abs(new Date(d)-target);if(dd<bd){bd=dd;bi=i}}});
  if(bi<0||s[bi]<=0||s[li]<=0)return null;
  if((new Date(dates[li])-new Date(dates[bi]))< (years-1.2)*365*864e5)return null;
  return 100*(Math.pow(s[li]/s[bi],1/years)-1)}

const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const SECTORES={"Technology":"tecnología","Financial Services":"servicios financieros","Healthcare":"salud","Consumer Cyclical":"consumo discrecional","Consumer Defensive":"consumo defensivo","Communication Services":"servicios de comunicación","Industrials":"industria","Energy":"energía","Basic Materials":"materiales básicos","Real Estate":"inmobiliario","Utilities":"servicios públicos"};
const INDUSTRIAS={"Information Technology Services":"servicios de tecnología de la información","Software - Infrastructure":"software de infraestructura","Software - Application":"software de aplicaciones","Semiconductors":"semiconductores","Semiconductor Equipment & Materials":"equipos y materiales para semiconductores","Consumer Electronics":"electrónica de consumo","Internet Content & Information":"contenido e información en internet","Internet Retail":"comercio minorista en internet","Banks - Diversified":"banca diversificada","Banks - Regional":"banca regional","Insurance - Diversified":"seguros diversificados","Asset Management":"gestión de activos","Capital Markets":"mercados de capitales","Credit Services":"servicios de crédito","Drug Manufacturers - General":"fabricantes de medicamentos","Biotechnology":"biotecnología","Medical Devices":"dispositivos médicos","Health Care Plans":"seguros y planes de salud","Oil & Gas Integrated":"petróleo y gas integrados","Oil & Gas E&P":"exploración y producción de petróleo y gas","Aerospace & Defense":"aeroespacial y defensa","Auto Manufacturers":"fabricantes de automóviles","Restaurants":"restaurantes","Beverages - Non-Alcoholic":"bebidas sin alcohol","Beverages - Wineries & Distilleries":"vino y destilerías","Household & Personal Products":"productos del hogar y personales","Discount Stores":"tiendas de descuento","Home Improvement Retail":"bricolaje y mejoras del hogar","Airlines":"aerolíneas","Railroads":"ferrocarriles","Specialty Retail":"comercio minorista especializado","Entertainment":"entretenimiento","Telecom Services":"servicios de telecomunicaciones","Utilities - Regulated Electric":"electricidad regulada","REIT - Industrial":"inmobiliario industrial (REIT)","REIT - Retail":"inmobiliario comercial (REIT)","Chemicals":"química","Steel":"acero","Gold":"oro","Packaged Foods":"alimentos envasados","Tobacco":"tabaco","Diagnostics & Research":"diagnóstico e investigación","Medical Instruments & Supplies":"instrumentos y suministros médicos","Farm & Heavy Construction Machinery":"maquinaria agrícola y de construcción","Industrial Machinery":"maquinaria industrial","Electrical Equipment & Parts":"equipos y componentes eléctricos","Conglomerates":"conglomerados","Travel Services":"servicios de viaje","Lodging":"hoteles y alojamiento","Apparel Retail":"comercio minorista de ropa","Footwear & Accessories":"calzado y accesorios","Grocery Stores":"supermercados","Building Materials":"materiales de construcción","Waste Management":"gestión de residuos","Staffing & Employment Services":"servicios de empleo","Consulting Services":"servicios de consultoría","Electronic Components":"componentes electrónicos","Computer Hardware":"hardware informático","Communication Equipment":"equipos de comunicación","Solar":"energía solar","Auto Parts":"componentes de automóvil","Residential Construction":"construcción residencial","Engineering & Construction":"ingeniería y construcción","Specialty Chemicals":"química especializada","Agricultural Inputs":"insumos agrícolas","Oil & Gas Midstream":"transporte y almacenamiento de petróleo y gas","Oil & Gas Refining & Marketing":"refino y comercialización de petróleo y gas","Insurance - Property & Casualty":"seguros de daños","Insurance - Life":"seguros de vida","Financial Data & Stock Exchanges":"datos financieros y bolsas","Mortgage Finance":"financiación hipotecaria","Shell Companies":"sociedades pantalla"};
function descripcion(){
  const pr=A.profile||{};
  const sector=SECTORES[pr.sector]||pr.sector, industria=INDUSTRIAS[pr.industry]||pr.industry;
  if(!sector&&!industria&&!pr.description_en){
    const notas=(A.notes&&A.notes.length)?`<details class="covnotes"><summary>Cobertura y limitaciones de los datos</summary>${A.notes.map(n=>`<p class="note">${esc(n)}</p>`).join("")}</details>`:"";
    return `<div class="desc">Descripción aún no disponible en los datos; se añadirá en la próxima actualización diaria.</div>${notas}`;
  }
  let txt="";
  if(industria&&sector)txt=`Empresa de ${industria}, dentro del sector de ${sector}.`;
  else if(industria)txt=`Empresa de ${industria}.`;
  else if(sector)txt=`Empresa del sector de ${sector}.`;
  if(pr.employees)txt+=` Empleados: ${Number(pr.employees).toLocaleString("es-ES")}.`;
  const PAISES={"United States":"Estados Unidos","Ireland":"Irlanda","United Kingdom":"Reino Unido","Canada":"Canadá","Netherlands":"Países Bajos","Switzerland":"Suiza","Germany":"Alemania","France":"Francia","Spain":"España","Italy":"Italia","Finland":"Finlandia","Norway":"Noruega","Luxembourg":"Luxemburgo","Bermuda":"Bermudas","Cayman Islands":"Islas Caimán","China":"China","Japan":"Japón","India":"India","Israel":"Israel","Australia":"Australia","Brazil":"Brasil","Mexico":"México"};
  if(pr.country)txt+=` País según la fuente: ${PAISES[pr.country]||pr.country}.`;
  const fuente=pr.source?` <span class="src">Fuente: ${esc(pr.source)}.</span>`:"";
  const mas=pr.description_en?`<button id="descmore" type="button">Ver más</button><div class="full" id="descfull" hidden>${esc(pr.description_en)}</div>`:"";
  const notas=(A.notes&&A.notes.length)?`<details class="covnotes"><summary>Cobertura y limitaciones de los datos</summary>${A.notes.map(n=>`<p class="note">${esc(n)}</p>`).join("")}</details>`:"";
  return `<div class="desc">${esc(txt)}${fuente}${mas}</div>${notas}`;
}
function infoPanel(){
  const c=A,pr=c.profile||{},s=c.series,i=c.dates.length-1;
  const sector=SECTORES[pr.sector]||pr.sector,industria=INDUSTRIAS[pr.industry]||pr.industry;
  const PAISES={"United States":"Estados Unidos","Ireland":"Irlanda","United Kingdom":"Reino Unido","Canada":"Canadá","Netherlands":"Países Bajos","Switzerland":"Suiza","Germany":"Alemania","France":"Francia","Spain":"España","Italy":"Italia","Finland":"Finlandia","Norway":"Noruega","Luxembourg":"Luxemburgo","Bermuda":"Bermudas","Cayman Islands":"Islas Caimán","China":"China","Japan":"Japón","India":"India","Israel":"Israel","Australia":"Australia","Brazil":"Brasil","Mexico":"México"};
  const mc=mktcap(c,i),peL=peSeries(c),per=peL.length?peL[peL.length-1][1]:null;
  const fwd=approxForwardPE(c);
  const evv=ev(c,i),evebitda=evv&&last(s.ebitda)>0?evv/last(s.ebitda):null;
  const price=c.price.length?c.price[c.price.length-1][1]:null;
  const pfin=priceFinAt(c,c.dates[i]);
  const dy=pfin&&last(s.dps)!=null?100*last(s.dps)/pfin:null;
  const cutoff=new Date((c.price.length?c.price[c.price.length-1][0]:c.dates[i])+"T00:00:00");cutoff.setFullYear(cutoff.getFullYear()-1);
  const y52=c.price.filter(p=>new Date(p[0])>=cutoff).map(p=>p[1]);
  const lo52=y52.length?Math.min(...y52):null,hi52=y52.length?Math.max(...y52):null;
  const pos52=price!=null&&hi52>lo52?100*(price-lo52)/(hi52-lo52):null;
  const m=metricsOf(c);
  const nd=m.nd,roic=m.roic,mf=m.mf;
  const ne=c.next_earnings;
  const row=(n,v)=>`<div class="irow"><span>${n}</span>${v==null||v===""?'<b class="nodata">sin datos</b>':`<b>${v}</b>`}</div>`;
  const sec=n=>`<div class="isec">${n}</div>`;
  const pf=priceFmt(c),fb=fmtCur(c);
  $("inforows").innerHTML=
    sec("Perfil")+
    row("Mercado",esc(c.market||"")+(c.currency?" · "+esc(c.currency):""))+
    row("Sector",sector?esc(sector):null)+
    row("Industria",industria?esc(industria):null)+
    row("País",pr.country?esc(PAISES[pr.country]||pr.country):null)+
    row("Empleados",pr.employees?Number(pr.employees).toLocaleString("es-ES"):null)+
    sec("Valoración")+
    row("Capitalización",mc?fb(mc):null)+
    row("PER trailing",per?fmtX(per):null)+
    row(fwd&&fwd.consensus?"PER forward (consenso)":"PER forward aprox.",fwd?fmtX(fwd.pe):null)+
    row(isFin(c)?"P/B (precio/valor en libros)":"EV/EBITDA",
      isFin(c)?(m.pb?fmtX(m.pb):null):(evebitda?fmtX(evebitda):(m.pb?fmtX(m.pb)+" (P/B)":null)))+
    row("P/S (precio/ventas)",m.ps?fmtX(m.ps):null)+
    row("Rent. dividendo",dy!=null?fmtP(dy):null)+
    row("Dividendo/acción",last(s.dps)!=null?finFmt(c)(last(s.dps)):null)+
    row("Rango 52 sem.",lo52!=null?pf(lo52)+" – "+pf(hi52):null)+
    row("Posición en rango",pos52!=null?pos52.toFixed(0)+"%":null)+
    sec("Calidad y crecimiento")+
    row("Ingresos CAGR 5a",fmtP(cagr(c,"rev",5))==="—"?null:fmtP(cagr(c,"rev",5)))+
    row("Ingresos CAGR 10a",fmtP(cagr(c,"rev",10))==="—"?null:fmtP(cagr(c,"rev",10)))+
    row(m.ndLbl,nd!=null?(m.ndKind==="pasivos"?fmtP(nd):fmtX(nd)):null)+
    row(m.roicLbl,roic!=null?fmtP(roic):null)+
    row(m.mfLbl,mf!=null?fmtP(mf):null)+
    (m.eqRatio!=null?row("Patrimonio/Activos",fmtP(m.eqRatio)):"")+
    sec("Eventos")+
    row("Próximos resultados",ne&&ne.date?fmtDate(ne.date)+(ne.estimate?" (estimada)":" (confirmada)"):null)+
    (pr.website?row("Web oficial",`<a href="${esc(pr.website)}" target="_blank" rel="noopener">${esc(pr.website.replace(/^https?:\/\//,""))}</a>`):"")+
    sec("Semáforo de calidad explicado")+semaforoHtml()+
    sec("Comparación con el sector")+sectorHtml()+
    sec("Precio objetivo orientativo")+precioObjetivoHtml()+
    sec("Alertas (este navegador)")+alertasHtml()+
    sec("Estimaciones")+estimacionesHtml()+
    sec("Insiders e instituciones")+insidersHtml();
  wireAlertas();
}

/* ===== Mejoras tras la review del experto ===== */
let SECTORS=null,PRESENTACION=false;
async function loadSectors(){if(SECTORS!==null)return SECTORS;
  try{const r=await fetch("data/sectors.json");SECTORS=r.ok?await r.json():{}}catch(_){SECTORS={}}
  return SECTORS}
function metricsOf(c){derive(c);const lv=k=>lastR(c,k);
  const fin=isFin(c),reit=isREIT(c);
  let nd=lv("ebitda")>0&&lv("debt")!=null?((lv("debt")||0)-(lv("cashst")||0))/lv("ebitda"):null;
  let ndLbl="Deuda neta/EBITDA",ndKind="nd";
  if(nd==null&&fin&&lv("liab")!=null&&lv("equity")>0){nd=lv("liab")/lv("equity");ndLbl="Apalancamiento pasivos/patrimonio";ndKind="lev"}
  else if(nd==null&&lv("liab")!=null&&lv("assets")>0){nd=100*lv("liab")/lv("assets");ndLbl="Pasivos/Activos %";ndKind="pasivos"}
  let roic=lv("ebit")!=null&&((lv("debt")||0)+(lv("equity")||0))?100*lv("ebit")/((lv("debt")||0)+(lv("equity")||0)):null;
  let roicLbl="ROIC";
  const roe=lv("net")!=null&&lv("equity")>0?100*lv("net")/lv("equity"):null;
  if(roic==null){roic=roe;roicLbl="ROE"}
  const ebitm=lv("rev")&&lv("ebit")!=null?100*lv("ebit")/lv("rev"):null;
  const netm=lv("rev")&&lv("net")!=null?100*lv("net")/lv("rev"):null;
  const margin=ebitm!=null?ebitm:netm,marginLbl=ebitm!=null?"Margen EBIT":"Margen neto";
  let mf=lv("rev")&&lv("fcf")!=null&&!fin?100*lv("fcf")/lv("rev"):null,mfLbl="Margen FCF";
  if(mf==null&&reit&&lv("rev")&&lv("ffo")!=null){mf=100*lv("ffo")/lv("rev");mfLbl="Margen FFO"}
  else if(mf==null&&fin){const price=c.price.length?c.price[c.price.length-1][1]:null;
    if(price&&lv("dps")!=null){mf=100*lv("dps")/price;mfLbl="Rentabilidad dividendo"}
    else{mf=netm;mfLbl="Margen neto"}}
  else if(mf==null&&lv("rev")&&lv("cfo")!=null){mf=100*lv("cfo")/lv("rev");mfLbl="Margen CFO"}
  let growth=cagr(c,"rev",5),growthLbl="Ingresos CAGR 5a";
  if(growth==null||!fresh(c,"rev")){const g=cagr(c,"net",5);if(g!=null){growth=g;growthLbl="Beneficio CAGR 5a"}}
  const pe=peSeries(c),per=fresh(c,"eps")&&pe.length?pe[pe.length-1][1]:null;
  const i=c.dates.length-1,mc=mktcap(c,i);
  const pb=mc&&lv("equity")>0?mc/lv("equity"):null;
  const ps=mc&&lv("rev")>0?mc/lv("rev"):null;
  const eqRatio=lv("equity")!=null&&lv("assets")>0?100*lv("equity")/lv("assets"):null;
  let cov=lv("interest")&&lv("ebit")!=null?lv("ebit")/lv("interest"):null,covLbl="Cobertura EBIT/intereses";
  if(cov==null&&lv("interest")&&lv("ebitda")!=null){cov=lv("ebitda")/lv("interest");covLbl="Cobertura EBITDA/intereses"}
  return{nd,ndLbl,ndKind,roic,roicLbl,roe,ebitm,netm,margin,marginLbl,mf,mfLbl,growth,growthLbl,per,pb,ps,eqRatio,cov,covLbl}}
function verdicts(c){const m=metricsOf(c);
  const v=(name,val,fmt,cls,txt)=>({name,val,fmt,cls,txt});
  const ndCls=m.nd==null?"a":m.ndKind==="lev"?(m.nd<8?"g":m.nd<20?"a":"r"):
    m.ndKind==="pasivos"?(m.nd<50?"g":m.nd<70?"a":"r"):(m.nd<1?"g":m.nd<3?"a":"r");
  const ndTxt=m.nd==null?"sin datos":m.ndKind==="lev"?(m.nd<8?"apalancamiento bajo para banca":m.nd<20?"apalancamiento típico de banca":"apalancamiento alto"):
    m.ndKind==="pasivos"?(m.nd<50?"balance sólido":m.nd<70?"balance apalancado":"balance muy apalancado"):
    (m.nd<0?"caja neta":m.nd<1?"deuda cómoda":m.nd<3?"deuda moderada":"deuda exigente");
  return[
   v(m.ndLbl,m.nd,m.ndKind==="pasivos"?fmtP:fmtX,ndCls,ndTxt),
   v(m.roicLbl,m.roic,fmtP,m.roic==null?"a":m.roic>15?"g":m.roic>8?"a":"r",
     m.roic==null?"sin datos":m.roic>15?"rentabilidad alta":m.roic>8?"rentabilidad correcta":"rentabilidad floja"),
   v(m.marginLbl,m.margin,fmtP,m.margin==null?"a":m.margin>20?"g":m.margin>8?"a":"r",
     m.margin==null?"sin datos":m.margin>20?"margen amplio":m.margin>8?"margen medio":"margen estrecho"),
   v(m.mfLbl,m.mf,fmtP,m.mf==null?"a":m.mf>15?"g":m.mf>5?"a":"r",
     m.mf==null?"sin datos":m.mf>15?"convierte muy bien en caja":m.mf>5?"convierte en caja":"poca caja libre"),
   v(m.growthLbl,m.growth,fmtP,m.growth==null?"a":m.growth>8?"g":m.growth>0?"a":"r",
     m.growth==null?"sin histórico suficiente":m.growth>8?"crece con fuerza":m.growth>0?"crece despacio":"en retroceso")]}
function resumenFrase(){const c=A,pr=c.profile||{},m=metricsOf(c);
  const sector=SECTORES[pr.sector]||pr.sector,industria=INDUSTRIAS[pr.industry]||pr.industry;
  const que=industria?`empresa de ${industria}`:sector?`empresa del sector de ${sector}`:"empresa cotizada";
  const vs=verdicts(c).filter(x=>x.val!=null);
  const fuerte=vs.find(x=>x.cls==="g"),debil=vs.find(x=>x.cls==="r")||vs.find(x=>x.cls==="a");
  let txt=`<b>${esc(c.name)}</b> es una ${esc(que)}`;
  if(m.margin!=null)txt+=` con ${m.marginLbl.toLowerCase()} del ${fmtP(m.margin).replace(".",",")}`;
  if(m.growth!=null)txt+=` e ingresos creciendo al ${fmtP(m.growth).replace(".",",")} anual (5 años)`;
  txt+=".";
  if(fuerte)txt+=` Punto fuerte: ${fuerte.name.toLowerCase()} (${fuerte.fmt(fuerte.val).replace(".",",")}, ${fuerte.txt}).`;
  if(debil&&debil!==fuerte)txt+=` A vigilar: ${debil.name.toLowerCase()} (${debil.fmt(debil.val).replace(".",",")}, ${debil.txt}).`;
  if(!vs.length)txt+=" Los datos gratuitos no traen métricas suficientes para un veredicto de calidad.";
  $("summary").innerHTML=`<span class="slabel">Resumen en una frase · desde los datos</span>${txt}`}
function semaforoHtml(){return verdicts(A).map(x=>
  `<div class="qrow"><span class="dot ${x.cls}"></span><span class="qname">${x.name}</span><span class="qval">${x.val==null?"sin datos":x.fmt(x.val)}</span><span class="qverdict">${x.txt}</span></div>`).join("")}
function sectorHtml(){const pr=A.profile||{},m=metricsOf(A);
  if(!pr.sector)return `<p class="note">Sin sector en los datos: no se puede comparar con la mediana sectorial.</p>`;
  const sec=SECTORS&&SECTORS.sectors?SECTORS.sectors[pr.sector]:null;
  if(!sec)return `<p class="note">Medianas sectoriales aún no generadas en los datos; se calculan en la actualización diaria desde las empresas del índice. No se estiman.</p>`;
  const row=(n,v,med,f)=>`<div class="irow"><span>${n}</span><b>${v==null?"sin datos":f(v)} <span style="color:var(--dim);font-weight:550">· mediana ${med==null?"—":f(med)}</span></b></div>`;
  return row("PER trailing",m.per,sec.per,fmtX)+
    row(m.marginLbl,m.margin,m.ebitm!=null?sec.ebit_margin:sec.net_margin,fmtP)+
    row(m.roicLbl,m.roic,m.roicLbl==="ROE"?sec.roe:sec.roic,fmtP)+
    `<p class="note">Mediana de ${sec.n} empresas del sector «${esc(SECTORES[pr.sector]||pr.sector)}» en el índice (${SECTORS.updated||""}). Comparar dentro del sector: banca y tecnología no cotizan igual.</p>`}
function precioObjetivoHtml(){const c=A,eps=lastR(c,"eps"),price=c.price.length?c.price[c.price.length-1][1]:null;
  const finPrice=priceFinAt(c,c.dates[c.dates.length-1]);
  if(!eps||eps<=0||!price)return `<p class="note">Sin EPS positivo en los datos: no se calcula rango orientativo.</p>`;
  const cut=new Date();cut.setFullYear(cut.getFullYear()-10);
  const pes=peSeries(c).filter(p=>new Date(p[0])>=cut).map(p=>p[1]).sort((a,b)=>a-b);
  if(pes.length<8)return `<p class="note">Histórico de PER insuficiente para un rango orientativo fiable.</p>`;
  const q=f=>pes[Math.min(pes.length-1,Math.floor(f*pes.length))];
  const g=cagr(c,"eps",5),gUse=g==null?0:Math.max(0,Math.min(20,g))/100;
  const eps1=eps*(1+gUse),pf=priceFmt(c);
  // EPS en moneda de cuentas; convertir el rango a moneda de cotización con el precio actual.
  const conv=finPrice&&price?price/finPrice:1;
  const lo=eps1*q(0.25)*conv,mid=eps1*q(0.5)*conv,hi=eps1*q(0.75)*conv;
  const up=100*(mid/price-1);
  return `<div class="irow"><span>Rango orientativo</span><b>${pf(lo)} – ${pf(hi)}</b></div>`+
   `<div class="irow"><span>Centro (PER mediano 10a ${fmtX(q(0.5))})</span><b>${pf(mid)} (${up>=0?"+":""}${up.toFixed(0)}% vs hoy)</b></div>`+
   `<p class="note">Estimación mecánica: EPS LTM${gUse?` crecido un año al ${fmtP(gUse*100)} (CAGR 5a, capado al 20%)`:" sin crecimiento aplicado"} × PER histórico (percentiles 25-75 de 10 años). No es recomendación ni precio objetivo de analista.</p>`}
function alertasHtml(){const al=LS.get("gv-alerts",{})[A.ticker]||{};
  const pf=symOf(A.currency);
  return `<p class="note">Niveles para ${A.ticker} guardados solo en este navegador. Al abrir la web se avisa si un favorito cruza su nivel o presenta resultados en 7 días o menos. Sin servidor ni correo.</p>
  <div class="alertform"><label>Por encima de ${pf}</label><input id="al-above" type="number" step="any" value="${al.above??""}" placeholder="—">
  <label>Por debajo de ${pf}</label><input id="al-below" type="number" step="any" value="${al.below??""}" placeholder="—">
  <button id="al-save" type="button">Guardar alerta</button><button id="al-clear" type="button">Quitar</button></div>
  <div id="al-msg" class="note"></div>`}
function wireAlertas(){const save=$("al-save");if(!save)return;
  save.onclick=()=>{const above=parseFloat($("al-above").value),below=parseFloat($("al-below").value);
    const all=LS.get("gv-alerts",{});
    all[A.ticker]={above:isNaN(above)?null:above,below:isNaN(below)?null:below};
    LS.set("gv-alerts",all);
    let f=favs();if(!f.includes(A.ticker)){f=[A.ticker,...f];LS.set("gv-favs",f);header()}
    $("al-msg").textContent="Alerta guardada y empresa marcada como favorita.";checkAlertas()};
  $("al-clear").onclick=()=>{const all=LS.get("gv-alerts",{});delete all[A.ticker];LS.set("gv-alerts",all);
    $("al-above").value="";$("al-below").value="";$("al-msg").textContent="Alerta eliminada.";checkAlertas()}}
async function checkAlertas(){const banner=$("alertbanner");if(!banner)return;
  const fav=favs(),alerts=LS.get("gv-alerts",{}),msgs=[];
  const today=new Date();today.setHours(0,0,0,0);
  for(const t of fav){let c=CACHE[t];
    if(!c){try{const r=await fetch(`data/companies/${t}.json`);if(r.ok){c=derive(await r.json());CACHE[t]=c}}catch(_){}}
    if(!c)continue;
    const price=c.price&&c.price.length?c.price[c.price.length-1][1]:null,al=alerts[t]||{};
    if(price!=null&&al.above!=null&&price>=al.above)msgs.push(`<b>${t}</b> cotiza a ${symOf(c.currency)}${price.toFixed(2)}, por encima de tu nivel ${al.above}.`);
    if(price!=null&&al.below!=null&&price<=al.below)msgs.push(`<b>${t}</b> cotiza a ${symOf(c.currency)}${price.toFixed(2)}, por debajo de tu nivel ${al.below}.`);
    const ne=c.next_earnings;
    if(ne&&ne.date){const days=Math.round((new Date(ne.date+"T00:00:00")-today)/864e5);
      if(days>=0&&days<=7)msgs.push(`<b>${t}</b> presenta resultados ${days===0?"hoy":"en "+days+" día"+(days===1?"":"s")} (${fmtDate(ne.date)}${ne.estimate?", estimada":""}).`)}}
  banner.hidden=!msgs.length;
  banner.innerHTML=msgs.length?`<b>Avisos de tus favoritos</b><br>${msgs.join("<br>")}`:""}
function estimacionesHtml(){const fwd=approxForwardPE(A);
  let h="";
  if(Array.isArray(A.estimates_history)&&A.estimates_history.length)
    h+=A.estimates_history.slice(-6).map(e=>`<div class="irow"><span>${esc(e.date||"")}</span><b>${esc(e.eps??"—")}</b></div>`).join("");
  else h+=`<p class="note">Histórico de revisiones de estimaciones: no consta en la fuente gratuita, así que no se inventa.</p>`;
  h+=`<p class="note">${fwd&&fwd.consensus?`Consenso actual: PER forward ${fmtX(fwd.pe)} (Yahoo Finance).`:fwd?`Sin consenso en la fuente; aproximación anualizando el último periodo: PER forward aprox. ${fmtX(fwd.pe)}.`:"Sin consenso ni aproximación posible con los datos actuales."}</p>`;
  return h}
function insidersHtml(){
  if(Array.isArray(A.insiders)&&A.insiders.length)
    return A.insiders.slice(-6).map(e=>`<div class="irow"><span>${esc(e.date||"")} ${esc(e.name||"")}</span><b>${esc(e.action||"")}</b></div>`).join("");
  return `<p class="note">Compras/ventas de insiders y grandes instituciones: no constan en la fuente gratuita de esta web (SEC EDGAR de fundamentales, StockAnalysis y precio Yahoo), así que no se muestran ni se estiman. Para EE. UU. constan en los formularios 4 y 13F de la SEC.</p>`}

function header(){
  const p=A.price.length?A.price[A.price.length-1]:null,p0=A.price.length>1?A.price[A.price.length-2]:null;
  const chg=p&&p0&&p0[1]?100*(p[1]/p0[1]-1):null;
  const chgHtml=chg==null?"":`<span class="chg ${chg>=0?"up":"down"}" title="Variación frente al cierre anterior (${p0[0]})">${chg>=0?"▲":"▼"} ${Math.abs(chg).toFixed(2).replace(".",",")}%</span>`;
  $("company").innerHTML=`<span class="name">${esc(A.name)}</span> <span class="tick">${A.ticker}${A.market?" · "+esc(A.market):""}${B?" · vs "+B.ticker:""}</span><span class="price">${symOf(A.currency)}${p?p[1].toFixed(2):"—"}</span>${chgHtml}<span class="pdate">${p?fmtDate(p[0]):""}</span>`;
  $("desc").innerHTML=descripcion();resumenFrase();infoPanel();
  const dm=$("descmore");if(dm)dm.onclick=()=>{const f=$("descfull");f.hidden=!f.hidden;dm.textContent=f.hidden?"Ver más":"Ver menos"};
  const i=A.dates.length-1, s=A.series;
  const m=metricsOf(A);
  const nd=m.nd,cov=m.cov,mf=m.mf,roic=m.roic;
  const sh=s.shares.filter(v=>v!=null), dil=sh.length>20?100*(sh[sh.length-1]/sh[sh.length-21]-1):null;
  const chip=(n,v,f,cls)=>`<span class="chip"><span class="dot ${cls}"></span>${n} <b>${f(v)}</b></span>`;
  $("metrics").innerHTML=
    `<span>Ing. 5a <b>${fmtP(cagr(A,"rev",5))}</b></span><span>Ing. 10a <b>${fmtP(cagr(A,"rev",10))}</b></span>`+
    `<span>Ben. 5a <b>${fmtP(cagr(A,"net",5))}</b></span><span>Ben. 10a <b>${fmtP(cagr(A,"net",10))}</b></span>`+
    chip(m.ndKind==="nd"?"Deuda/EBITDA":m.ndKind==="lev"?"Apalancamiento":"Pasivos/Activos",nd,
      m.ndKind==="pasivos"?fmtP:fmtX,
      nd==null?"a":m.ndKind==="lev"?(nd<8?"g":nd<20?"a":"r"):m.ndKind==="pasivos"?(nd<50?"g":nd<70?"a":"r"):(nd<1?"g":nd<3?"a":"r"))+
    chip("Cobertura",cov,fmtX,cov==null?"a":cov>8?"g":cov>3?"a":"r")+
    chip(m.mfLbl,mf,fmtP,mf==null?"a":mf>15?"g":mf>5?"a":"r")+
    chip(m.roicLbl,roic,fmtP,roic==null?"a":roic>15?"g":roic>8?"a":"r")+
    chip("Acciones 5a",dil,fmtP,dil==null?"a":dil<0?"g":dil<5?"a":"r");
  const isFav=favs().includes(A.ticker);
  $("fav").textContent=isFav?"★ Favorito":"☆ Favorito";$("fav").classList.toggle("on",isFav);
  const notes=LS.get("gv-notes",{});
  $("notes").innerHTML=`<span class="notehead">Mi tesis ${A.ticker}</span>
    <textarea id="notetext" rows="1" placeholder="Tesis corta: por qué la sigo, qué vigilar, precio o PER que me interesa… Se guarda solo en este navegador."></textarea>`;
  const ta=$("notetext");ta.value=notes[A.ticker]||"";
  ta.addEventListener("input",()=>{const n=LS.get("gv-notes",{});n[A.ticker]=ta.value;LS.set("gv-notes",n)});
}
async function load(ticker,slot){
  let c=CACHE[ticker];
  if(!c){const r=await fetch(`data/companies/${ticker}.json`);if(!r.ok)return;c=derive(await r.json());CACHE[ticker]=c}
  if(slot===2)B=c;else{A=c;if(!B||B.ticker===c.ticker)B=null}
  const rec=[ticker,...recents().filter(t=>t!==ticker)].slice(0,8);LS.set("gv-recents",rec);
  FOCUS=null;SEL=null;header();draw();syncURL();
}
function syncURL(){
  if(!A)return;
  const q=new URLSearchParams({t:A.ticker,tab:TAB,rango:RANGE});
  if(B)q.set("vs",B.ticker);if(PRESENTACION)q.set("presentacion","1");
  history.replaceState(null,"","#"+q.toString());
}
const normQ=t=>String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/['’`]/g,"").toLowerCase();
function wireSearch(input,sug,slot){
  let items=[],sel=-1;
  const entryOf=t=>INDEX.find(c=>c.ticker===t)||{ticker:t,name:""};
  function render(list){
    items=list;sel=list.length?0:-1;
    let lastGroup="";
    sug.innerHTML=list.map((c,i)=>{
      const head=c.group&&c.group!==lastGroup?`<div class="sughead">${c.group}</div>`:"";lastGroup=c.group||lastGroup;
      return head+`<div data-i="${i}" class="${i===sel?"sel":""}">${favs().includes(c.ticker)?'<span class="star">★</span> ':""}<b>${c.ticker}</b> <span>${esc(c.name)}</span>${c.market?` <span class="badge">${esc(c.market)}${c.currency?" · "+esc(c.currency):""}</span>`:""}</div>`;
    }).join("");
    sug.style.display=list.length?"block":"none";
    sug.querySelectorAll("[data-i]").forEach(d=>d.onclick=()=>pick(items[+d.dataset.i]));
  }
  function pick(c){if(!c)return;input.value=c.ticker;sug.style.display="none";load(c.ticker,slot)}
  function show(){
    const q=normQ(input.value.trim());
    if(!q){
      const f=favs().map(t=>({...entryOf(t),group:"Favoritos"}));
      const r=recents().filter(t=>!favs().includes(t)).map(t=>({...entryOf(t),group:"Recientes"}));
      render([...f,...r].slice(0,10));return;
    }
    const rank=c=>normQ(c.ticker)===q?0:normQ(c.ticker).startsWith(q)?1:
      normQ(c.name).startsWith(q)?2:c.region==="eu"?3:4;
    const hits=INDEX.filter(c=>normQ(c.ticker).includes(q)||normQ(c.name).includes(q))
      .sort((a,b)=>rank(a)-rank(b)||a.ticker.localeCompare(b.ticker)).slice(0,8);
    render(hits);
  }
  input.addEventListener("input",show);
  input.addEventListener("focus",show);
  input.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();
      if(!items.length)show();
      sel=Math.max(0,Math.min(items.length-1,sel+(e.key==="ArrowDown"?1:-1)));
      sug.querySelectorAll("[data-i]").forEach(d=>d.classList.toggle("sel",+d.dataset.i===sel));
    }else if(e.key==="Enter"){e.preventDefault();pick(items[sel]||items[0])}
    else if(e.key==="Escape")sug.style.display="none";
  });
  document.addEventListener("click",e=>{if(!sug.contains(e.target)&&e.target!==input)sug.style.display="none"});
}
function tabs(){
  const nav=$("tabs");nav.innerHTML="";
  TAB_GROUPS.forEach(([g,ts])=>{const h=document.createElement("div");h.className="tabgroup";h.textContent=g;nav.appendChild(h);
    ts.forEach(t=>{const b=document.createElement("button");b.textContent=t;b.className=t===TAB?"on":"";b.title=t;
      b.onclick=()=>{TAB=t;FOCUS=null;SEL=null;tabs();draw();syncURL()};nav.appendChild(b)})});
  const r=$("ranges");r.innerHTML="";
  [["1M","1M"],["3M","3M"],["6M","6M"],["YTD","YTD"],["1A","1A"],["3A","3A"],["5A","5A"],["10A","10A"],["ALL","Histórico"]].forEach(([v,label])=>{const b=document.createElement("button");b.textContent=label;b.className=v===RANGE?"on":"";b.title=v==="ALL"?"Histórico completo":"Último "+label;
    b.onclick=()=>{RANGE=v;SEL=null;$("tip").style.display="none";tabs();draw();syncURL()};r.appendChild(b)});
}
function panelAt(my,rect){
  const pi=Math.min(PANELS.length-1,Math.max(0,Math.floor(my/(rect.height/Math.max(1,PANELS.length)))));
  return{pi,panel:PANELS[pi]};
}
function dateAtX(panel,mx){
  const{left,right,d0,d1}=panel._geom;
  const t=d0.getTime()+(Math.min(right,Math.max(left,mx))-left)/Math.max(1,right-left)*(d1-d0);
  return new Date(t).toISOString().slice(0,10);
}
$("cv").addEventListener("pointerdown",e=>{
  if(TAB==="Tabla"||TAB==="Segmentos"||TAB==="Ranking calidad"||TAB==="Calendario resultados")return;
  const rect=e.target.getBoundingClientRect(),mx=e.clientX-rect.left,my=e.clientY-rect.top;
  const{pi,panel}=panelAt(my,rect);if(!panel||!panel._geom)return;
  DRAG={id:e.pointerId,pi,x0:mx,y0:my,moved:false,date0:dateAtX(panel,mx)};
  try{e.target.setPointerCapture(e.pointerId)}catch(_){}
});
function showTip(panel,mx,my,date){
  const cv=$("cv"),rect=cv.getBoundingClientRect();
  const{left,right,X}=panel._geom;
  let best=date||null;
  if(!best){
    let bd=1e18;
    panel.series.forEach(s=>s._pts.forEach(p=>{const dd=Math.abs(X(p[0])-mx);if(dd<bd){bd=dd;best=p[0]}}));
  }
  if(!best)return;
  HOVER=best;
  const near=(s,d)=>{let r=null;for(const p of s._pts){if(p[0]<=d)r=p;else break}return r};
  let src=TAB==="PER vs Chart"?PANELS.flatMap(p=>p.series):panel.series;
  if(FOCUS&&src.some(s=>s.name===FOCUS))src=src.filter(s=>s.name===FOCUS);
  const rows=src.map(s=>{
    const p=near(s,best);if(!p)return null;
    const idx=s._pts.indexOf(p),prev=idx>0?s._pts[idx-1]:null;
    let delta="";
    if(prev&&prev[1]){const pc=100*(p[1]-prev[1])/Math.abs(prev[1]);
      if(Math.abs(pc)>=0.005)delta=`<span class="tip-delta ${pc>0?"up":"down"}">${pc>0?"▲":"▼"} ${Math.abs(pc).toFixed(2).replace(".",",")} %</span>`}
    return `<div class="tip-row" style="--c:${s._col||"#93a1b8"}">
      <span class="tip-dot"></span>
      <span class="tip-main"><span class="tip-label">${s.name}</span>
      <span class="tip-value">${String(s.fmt(p[1])).replace(".",",")}</span></span>${delta}</div>`;
  }).filter(Boolean);
  const earn=(panel._earnings||[]).filter(e=>Math.abs(e.x-mx)<=9).sort((a,b)=>Math.abs(a.x-mx)-Math.abs(b.x-mx)).slice(0,1);
  earn.forEach(e=>rows.push(`<div class="tip-row earn" style="--c:#f7c948"><span class="tip-dot"></span>
    <span class="tip-main"><span class="tip-label">${e.kind} ${e.ticker} · ${fmtDate(e.period)}</span>
    <span class="tip-value">Ing. ${e.rev==null?"—":fmtB(e.rev,symOf((CACHE[e.ticker]||{}).fin_currency||(CACHE[e.ticker]||{}).currency))} · EPS ${e.eps==null?"—":symOf((CACHE[e.ticker]||{}).fin_currency||(CACHE[e.ticker]||{}).currency)+fmtN(e.eps)}</span></span></div>`));
  const tip=$("tip");
  // Dos columnas solo si el área de trazado da para un tooltip ancho de
  // verdad; si no, una columna. Antes se forzaban dos columnas dentro de
  // un max-width de 340px y la columna derecha quedaba recortada.
  const plotW=Math.max(120,right-left);
  const wide=rows.length>6&&plotW>=560;
  tip.innerHTML=`<div class="tip-head">${fmtDate(best)}</div><div class="tip-rows${wide?" wide":""}">${rows.join("")}</div>`;
  tip.style.display="block";
  tip.style.width=wide?Math.min(540,plotW-12)+"px":"";
  tip.style.maxWidth=Math.min(340,plotW-12)+"px";
  if(wide)tip.style.maxWidth=Math.min(540,plotW-12)+"px";
  tip.style.minWidth=Math.min(180,plotW-12)+"px";
  tip.style.maxHeight=Math.max(80,rect.height-8)+"px";
  let tw=tip.offsetWidth||260,th=tip.offsetHeight||120;
  if(th>rect.height-12){tip.classList.add("compact");tw=tip.offsetWidth||tw;th=tip.offsetHeight||th}
  else tip.classList.remove("compact");
  const ox=cv.offsetLeft,oy=cv.offsetTop;
  // Nunca tapar las cajas del eje derecho: el tooltip entero vive dentro
  // del área de trazado [left,right] en cualquier posición del cursor.
  const minL=ox+left+4,maxL=Math.max(minL,ox+right-tw-4);
  let lx=ox+mx+18;
  if(lx>maxL)lx=ox+mx-tw-18;
  lx=Math.max(minL,Math.min(lx,maxL));
  const minT=oy+4,maxT=Math.max(minT,oy+rect.height-th-4);
  let ly=oy+my+16;
  if(ly>maxT)ly=oy+my-th-16;
  ly=Math.max(minT,Math.min(ly,maxT));
  tip.style.left=lx+"px";tip.style.top=ly+"px";
}
$("cv").addEventListener("pointermove",e=>{
  const rect=e.target.getBoundingClientRect(),mx=e.clientX-rect.left,my=e.clientY-rect.top;
  if(DRAG&&e.pointerId===DRAG.id){
    if(Math.abs(mx-DRAG.x0)>6)DRAG.moved=true;
    if(DRAG.moved){
      const panel=PANELS[DRAG.pi];
      SEL={panel:DRAG.pi,d0:DRAG.date0,d1:dateAtX(panel,mx)};
      const info=selInfo();
      draw();
      const p2=PANELS[DRAG.pi];
      if(info&&p2&&p2._geom)showTip(p2,p2._geom.X(info.b[0]),my,info.b[0]);
      return;
    }
    if(e.pointerType!=="mouse")return;
  }
  const{panel}=panelAt(my,rect);if(!panel||!panel._geom)return;
  const{left,right}=panel._geom;if(mx<left||mx>right){$("tip").style.display="none";return}
  if(TAB==="PER vs Chart"||SEL)draw();
  const{panel:p2}=panelAt(my,rect);if(!p2||!p2._geom)return;
  showTip(p2,mx,my,null);
});
function endDrag(e,cancelled){
  if(!DRAG||e.pointerId!==DRAG.id)return;
  const wasMoved=DRAG.moved,pi=DRAG.pi;DRAG=null;
  if(cancelled){if(wasMoved){SEL=null;$("tip").style.display="none";draw()}return}
  if(!wasMoved&&SEL){SEL=null;$("tip").style.display="none";draw();return}
  if(wasMoved){
    const info=selInfo(),panel=PANELS[pi];
    if(info&&panel&&panel._geom){
      const rect=$("cv").getBoundingClientRect();
      showTip(panel,panel._geom.X(info.b[0]),e.clientY-rect.top,info.b[0]);
    }
  }
}
$("cv").addEventListener("pointerup",e=>endDrag(e,false));
$("cv").addEventListener("pointercancel",e=>endDrag(e,true));
$("cv").addEventListener("pointerleave",()=>{if(DRAG)return;$("tip").style.display="none";if(HOVER){HOVER=null;if(TAB==="PER vs Chart")draw()}});
addEventListener("keydown",e=>{if(e.key==="Escape"&&SEL){SEL=null;draw()}});
$("fav").onclick=()=>{if(!A)return;let f=favs();
  f=f.includes(A.ticker)?f.filter(t=>t!==A.ticker):[A.ticker,...f];LS.set("gv-favs",f);header();
  if(TAB==="Ranking calidad")draw()};
$("png").onclick=()=>{const a=document.createElement("a");a.download=`${A.ticker}-${TAB.replace(/[^A-Za-z]+/g,"")}.png`;
  a.href=$("cv").toDataURL("image/png");a.click()};
$("linkbtn").onclick=async()=>{syncURL();
  try{await navigator.clipboard.writeText(location.href);$("linkbtn").textContent="Enlace copiado"}
  catch(_){$("linkbtn").textContent="Copia la URL"}
  setTimeout(()=>$("linkbtn").textContent="Enlace",1800)};
$("csvbtn").onclick=()=>A&&exportCSV();
function themeBtn(){$("theme").textContent=theme()==="light"?"☾ Oscuro":"☀ Claro"}
$("theme").onclick=()=>{const t=theme()==="light"?"dark":"light";
  document.documentElement.dataset.theme=t;
  try{localStorage.setItem("gv-theme",t)}catch(_){}
  themeBtn();
(function(){const info=$("info"),btn=$("infotoggle");
  const apply=open=>{info.classList.toggle("closed",!open);btn.textContent=open?"Ocultar":"Info"};
  let open=LS.get("gv-info",null);
  if(open==null)open=innerWidth>820;
  apply(open===true);
  btn.onclick=()=>{open=!open;LS.set("gv-info",open);apply(open);setTimeout(()=>A&&draw(),30)};
})();if(A)draw()};
themeBtn();
$("pdfbtn").onclick=()=>window.print();
$("shareview").onclick=async()=>{PRESENTACION=true;syncURL();
  try{await navigator.clipboard.writeText(location.href);$("shareview").textContent="Enlace limpio copiado"}
  catch(_){$("shareview").textContent="Copia la URL"}
  setTimeout(()=>$("shareview").textContent="Vista limpia",1800)};
$("fs").onclick=()=>{const w=$("chartwrap");document.fullscreenElement?document.exitFullscreen():w.requestFullscreen()};
document.addEventListener("fullscreenchange",()=>setTimeout(()=>A&&draw(),60));
addEventListener("resize",()=>A&&draw());
(async()=>{
  const idx=await(await fetch("data/index.json")).json();INDEX=idx.companies;
  const nEu=INDEX.filter(c=>c.region==="eu").length;
  $("coverage").innerHTML=`<b>${INDEX.length} empresas</b> · EE. UU. + Europa<br>Datos ${fmtDate(idx.updated)} · actualización diaria`;
  $("coverage").title=`${INDEX.length} empresas: ${INDEX.length-nEu} de EE. UU. (S&P 500 y grandes del Nasdaq, SEC EDGAR) y ${nEu} europeas (IBEX 35, FTSE 100, CAC 40, DAX 40 y grandes europeas, StockAnalysis), datos actualizados el ${idx.updated}, actualización diaria automática`;
  wireSearch($("q"),$("sug"),1);wireSearch($("q2"),$("sug2"),2);
  const q=new URLSearchParams(location.hash.slice(1));
  if(q.get("tema")==="claro"||q.get("tema")==="oscuro"){
    document.documentElement.dataset.theme=q.get("tema")==="claro"?"light":"dark";themeBtn()}
  const _tab=(q.get("tab")||"").replace(/^-\s*/,"");if(TABS.includes(_tab))TAB=_tab;
  if(["1M","3M","6M","YTD","1A","3A","5A","10A","ALL"].includes(q.get("rango")))RANGE=q.get("rango");
  if(q.get("presentacion")==="1"||q.get("vista")==="limpia"){PRESENTACION=true;document.body.classList.add("presentacion")}
  tabs();await loadSectors();
  const t0=INDEX.some(c=>c.ticker===q.get("t"))?q.get("t"):"ACN";
  $("q").value=t0;await load(t0,1);
  if(q.get("vs")&&INDEX.some(c=>c.ticker===q.get("vs"))&&q.get("vs")!==t0){
    $("q2").value=q.get("vs");await load(q.get("vs"),2)}
  checkAlertas();
})();
