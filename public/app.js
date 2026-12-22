"use strict";
const $=(s,e=document)=>e.querySelector(s), $$=(s,e=document)=>[...e.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const I=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const nf=(d)=>new Intl.NumberFormat("en-IN",{minimumFractionDigits:d,maximumFractionDigits:d});
const n0=nf(0),n2=nf(2);
const rs=(x,d=0)=>x==null?"–":(x<0?"-":"")+"₹"+(d?n2:n0).format(Math.abs(x));
const sg=(x,d=0)=>(x>0?"+":"")+rs(x,d), pc=x=>x==null?"–":(x>0?"+":"")+n2.format(x)+"%";
const col=x=>x>0?"g":x<0?"r":"";
const num=s=>{const v=parseFloat(String(s).replace(/[,₹\s]/g,""));return isFinite(v)?v:0};
const dt=(s,o={day:"numeric",month:"short",year:"numeric"})=>new Date(s.length>10?s:s+"T12:00:00+05:30").toLocaleDateString("en-GB",{timeZone:"Asia/Kolkata",...o});
const tm=s=>new Date(s).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit"}).toUpperCase();
let S=null, me=null, view="", token=0, plan=null, P=null, timer=null;

async function api(path,data){
  let r,j;
  try{ r=await fetch("/api/"+path,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json","X-Steadyfund":"1"},body:JSON.stringify(data)}); j=await r.json(); }
  catch{ throw Error("Could not reach Steadyfund. Check your internet and try again."); }
  if(r.status===401&&me?.signed_in){ me.signed_in=false; render(); }
  if(!r.ok) throw Error(j.error||"Something went wrong."); return j;
}
let tt; const toast=m=>{ $("#toast").textContent=m; clearTimeout(tt); tt=setTimeout(()=>$("#toast").textContent="",5500); };
const busy=async(b,f)=>{ if(b.disabled)return; b.disabled=true; try{ await f(); }catch(e){ const x=$("#modal .err")||$("#err"); x?x.textContent=e.message:toast(e.message); }finally{ b.disabled=false; } };
const go=h=>{ if(location.hash===h) render(); else location.hash=h; };
const logo=`<div class="logo"><i>${I("leaf")}</i>Steadyfund</div>`, sim=`<span class="pill sim">Simulated money</span>`;

let back=null;
function modal(html){ back=document.activeElement; $("#modal").innerHTML=`<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="mt">${html}</div>`; ($("#modal textarea,#modal input")||$("#modal button")).focus(); $$("#modal .shut").forEach(b=>b.onclick=shut); }
function shut(){ $("#modal").innerHTML=""; back?.focus?.(); }
$("#modal").addEventListener("mousedown",e=>{ if(e.target.id==="modal") shut(); });
addEventListener("keydown",e=>{ if(!$(".dlg"))return; if(e.key==="Escape")shut(); if(e.key==="Tab"){ const f=$$(".dlg button:not(:disabled),.dlg input,.dlg textarea"); if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===f.at(-1)){e.preventDefault();f[0].focus()} } });

/* ---------- sign in ---------- */
function auth(){
  const reset=location.hash==="#/reset"&&me.setup, first=!me.setup;
  $("#app").innerHTML=`<div class="auth"><div class="left">${logo}<div><h1>Run your own fund, one market day at a time.</h1><p>You decide where each day's money goes. Every buy, sell and pause is recorded with its reason. All money is simulated.</p></div>
  <div class="trio"><div>${I("cal")}<b>Market days only</b><small>Money lands on each open day</small></div><div>${I("shield")}<b>10% cap per stock</b><small>Of the total money put in</small></div><div>${I("hist")}<b>Full history</b><small>Every move with its reason</small></div></div></div>
  <div class="right"><form id="f"><h1 style="font-size:30px">${first?"Set up Steadyfund":reset?"Choose a new password":"Sign in"}</h1><p class="mute" style="margin:6px 0 26px">${first?"Only the person with the setup code can do this.":reset?"Use the setup code you saved in Cloudflare.":"Welcome back. Enter your details to continue."}</p>
  ${first?`<div class="field"><label for="nm">Your first name</label><div class="in"><input id="nm" required maxlength="40" autocomplete="given-name"></div></div>`:""}
  ${first||reset?`<div class="field"><label for="sc">Setup code</label><div class="in"><input id="sc" type="password" required autocomplete="off"></div><p class="hint">The SETUP_CODE you added in Cloudflare.</p></div>`:""}
  ${reset?"":`<div class="field"><label for="em">Email</label><div class="in"><input id="em" type="email" required autocomplete="username" placeholder="you@example.com"></div></div>`}
  <div class="field"><label for="pw">${reset?"New password":"Password"}</label><div class="in">${I("lock")}<input id="pw" type="password" required ${first||reset?'minlength="8" autocomplete="new-password"':'autocomplete="current-password"'}><button type="button" id="eye" aria-label="Show password">${I("eye")}</button></div>${first||reset?`<p class="hint">At least 8 characters. Don't reuse your Fyers password.</p>`:""}</div>
  <p class="err" id="err" role="alert"></p><button class="btn full">${first?"Create sign-in":reset?"Save new password":"Sign in"}</button>${first?"":`<p class="hint" style="text-align:center;margin-top:18px"><a href="#/${reset?"dashboard":"reset"}">${reset?"Back to sign in":"Forgot your password?"}</a></p>`}</form></div></div>`;
  $("#eye").onclick=()=>{ const p=$("#pw"); p.type=p.type==="password"?"text":"password"; };
  $("#f").onsubmit=e=>{ e.preventDefault(); busy($("#f .btn"),async()=>{ await api(first?"setup":reset?"reset":"login",{code:$("#sc")?.value,name:$("#nm")?.value,email:$("#em")?.value,password:$("#pw").value}); me=await api("me"); go("#/dashboard"); render(); }); };
}

/* ---------- set-up steps ---------- */
const steps=n=>`<header class="steps">${logo}<ol>${["Create fund","Connect Fyers","Pick stocks","Allocate","Approve"].map((s,i)=>`<li class="${i<n?"done":i===n?"on":""}"><b>${i<n?"✓":i+1}</b><span>${s}</span></li>`).join("")}</ol>${sim}</header>`;
function create(){
  $("#app").innerHTML=steps(0)+`<div class="wrap two"><form class="card" id="f"><h1>Create your fund</h1><p class="mute" style="margin:6px 0 26px">You do this once. You can change the daily amount later in Settings.</p>
  <div class="field"><label for="fn">Fund name</label><div class="in"><input id="fn" required maxlength="60" value="My Steady Fund"></div></div>
  <div class="field"><label for="st">Starting money</label><div class="in"><span>₹</span><input id="st" class="money" inputmode="numeric" value="10,00,000"></div><p class="hint">It sits in cash until you allocate it.</p></div>
  <div class="half"><div class="field"><label for="da">Daily amount</label><div class="in"><span>₹</span><input id="da" class="money" inputmode="numeric" value="2,000"></div><p class="hint">Added on each market day, starting from the next one.</p></div>
  <div class="field"><label for="qi">Quarterly increase</label><div class="in"><input id="qi" inputmode="decimal" value="5"><span>%</span></div><p class="hint">The daily amount rises by this every quarter.</p></div></div>
  <div class="field"><label for="fi">First increase on</label><div class="in"><select id="fi">${S.first_options.map((d,i)=>`<option value="${d}" ${i?"selected":""}>${dt(d)}</option>`).join("")}</select></div><p class="hint">Later increases come every 3 months: 1 Jan, 1 Apr, 1 Jul and 1 Oct.</p></div></form>
  <div class="card sum"><h2>Summary</h2><div id="sm" style="margin:12px 0"></div><p class="err" id="err" role="alert"></p><button class="btn full" id="ok">Continue to Connect Fyers</button></div></div>`;
  const up=()=>{ const d=num($("#da").value),q=num($("#qi").value); $("#sm").innerHTML=[["Starting money",rs(num($("#st").value))],["Daily amount",rs(d)],["Next increase",dt($("#fi").value)],["Daily amount after it",rs(Math.round(d*(1+q/100)))],["Limit per stock today",rs(num($("#st").value)/10)]].map(x=>`<div class="kv"><span class="mute">${x[0]}</span><b>${x[1]}</b></div>`).join(""); };
  money(); $("#f").oninput=up; up(); $("#f").onsubmit=e=>{e.preventDefault();$("#ok").click()};
  $("#ok").onclick=e=>busy(e.currentTarget,async()=>{ await api("fund",{name:$("#fn").value,start:$("#st").value,daily:$("#da").value,pct:$("#qi").value,first:$("#fi").value}); go("#/connect"); });
}
const money=()=>$$(".money").forEach(i=>i.onblur=()=>i.value=n0.format(num(i.value)));

function connect(q){
  const on=S.fyers==="connected", setup=!S.fund.traded, keys=!S.has_keys||q.includes("keys");
  const badge=on?`<span class="pill green">${I("ok")} Connected</span>`:q.includes("failed")?`<span class="pill" style="background:var(--rbg);color:var(--red)">${I("warn")} Failed</span>`:S.fyers==="expired"?`<span class="pill amber">${I("clock")} Expired</span>`:"";
  $("#app").innerHTML=(setup?steps(1):"")+`<div class="wrap" style="max-width:680px"><div class="card" style="text-align:center;padding:36px"><div class="logo" style="justify-content:center;margin-bottom:16px"><i style="width:60px;height:60px;background:var(--tint);color:var(--navy);font-size:22px">${I("plug")}</i></div>
  <h1 style="font-size:24px">Connect your Fyers account</h1><p class="mute" style="margin:8px 0 18px">Steadyfund only reads live prices from Fyers. All buys and sells are simulated.</p>${badge}
  ${q.includes("failed")?`<p class="err">${esc(S.message||"The connection did not finish. Try again.")}</p>`:""}
  ${on?`<p class="mute" style="margin-top:14px">Live prices are working. Fyers ends every login at 6:30 AM, so you will connect once each day.</p>`:keys?`
  <div style="text-align:left;margin-top:22px"><b>One-time set-up in Fyers</b><ol class="steps5"><li>Open <a href="https://myapi.fyers.in/dashboard" target="_blank" rel="noopener">the Fyers API dashboard</a> and sign in.</li><li>Create a new app. Give it any name.</li><li>As the Redirect URL, paste exactly this: <br><code id="ru">${esc(S.redirect)}</code> <button class="btn text sm" id="cp">${I("copy")} Copy</button></li><li>For permissions, allow <b>only historical data and quotes (market data)</b>. Leave order placement off.</li><li>Copy the App ID and Secret ID into the boxes below.</li></ol>
  <form id="k"><div class="field"><label for="ai">App ID</label><div class="in"><input id="ai" required value="${esc(S.app_id)}" placeholder="ABCD1234XY-100" autocomplete="off"></div></div><div class="field"><label for="se">Secret ID</label><div class="in"><input id="se" type="password" required autocomplete="off"></div><p class="hint">Stored locked in your own Cloudflare database. Never share it or paste it in a chat.</p></div><p class="err" id="err" role="alert"></p><button class="btn full">Save and connect</button></form></div>`:
  `<p class="err" id="err" role="alert"></p><button class="btn full" id="cn">${I("link")} Connect Fyers</button><p class="hint"><a href="#/connect?keys">Change App ID or Secret ID</a></p>`}</div>
  <div style="display:flex;justify-content:space-between;margin-top:24px">${setup?`<span></span>`:`<button class="btn text" id="bk">Back to Dashboard</button>`}${setup?`<button class="btn" id="nx" ${on?"":"disabled"}>Continue to Pick stocks</button>`:""}</div></div>`;
  const open=async()=>{ location.href=(await api("fyers/connect",{})).url; };
  $("#cp")&&($("#cp").onclick=()=>navigator.clipboard.writeText(S.redirect).then(()=>toast("Copied")));
  $("#k")&&($("#k").onsubmit=e=>{ e.preventDefault(); busy($("#k .btn"),async()=>{ await api("fyers/keys",{app_id:$("#ai").value,secret:$("#se").value}); await open(); }); });
  $("#cn")&&($("#cn").onclick=e=>busy(e.currentTarget,open)); $("#nx")&&($("#nx").onclick=()=>go("#/pick")); $("#bk")&&($("#bk").onclick=()=>go("#/dashboard"));
}

function pick(){
  const setup=!S.fund.traded; let q="",page=0,t;
  const html=`<div class="two wide"><div><h1>Pick your stocks</h1><p class="mute" style="margin:6px 0 18px">Choose 10 or more from the Nifty 500 to invest fully.</p><div class="in" style="margin-bottom:16px">${I("search")}<input id="q" aria-label="Search the Nifty 500" placeholder="Search by name, symbol or industry"></div><p class="err" id="note"></p><div id="ls"></div><div style="display:flex;gap:10px;align-items:center" id="pg"></div></div>
  <div class="card" style="position:sticky;top:20px"><div class="head" style="margin:0"><h2>Your stocks</h2><b class="small" id="ct" style="color:var(--navy)"></b></div><p class="mute small">Up to 10% of total money put in, for any one stock.</p><div class="picks" id="pk"></div><button class="btn full" id="nx">Continue to Allocate</button></div></div>`;
  setup?$("#app").innerHTML=steps(2)+`<div class="wrap">${html}</div>`:shell("allocate",html);
  const me_=token, load=async()=>{ const j=await api(`stocks?q=${encodeURIComponent(q)}&page=${page}`); if(me_!==token)return; const have=new Set(j.picks.map(p=>p.symbol));
    $("#note").textContent=j.note||"";
    $("#ls").innerHTML=j.rows.map(r=>`<div class="stock"><div><b>${esc(r.name)}</b><br><small>${esc(r.code)} · ${esc(r.industry)}</small></div><div class="b">${r.price?rs(r.price,1):"–"}</div><div class="${col(r.pct)}">${pc(r.pct)}</div><button class="btn sm ${have.has(r.symbol)?"":"line"}" data-s="${esc(r.symbol)}" data-on="${have.has(r.symbol)?0:1}" aria-label="${have.has(r.symbol)?"Remove":"Add"} ${esc(r.name)}">${have.has(r.symbol)?"Added ✓":"Add"}</button></div>`).join("")||`<p class="empty">No stock matches that search.</p>`;
    $("#pg").innerHTML=j.total>20?`<button class="btn line sm" id="pv" ${page?"":"disabled"}>Previous</button><span class="mute small">${page*20+1} to ${Math.min(j.total,page*20+20)} of ${j.total}</span><button class="btn line sm" id="nt" ${page*20+20<j.total?"":"disabled"}>Next</button>`:"";
    $("#ct").textContent=j.picks.length+" selected"; $("#nx").disabled=!j.picks.length;
    $("#pk").innerHTML=j.picks.map(p=>`<div class="pick"><span>${esc(p.name)}</span><button data-s="${esc(p.symbol)}" data-on="0" aria-label="Remove ${esc(p.name)}">${I("x")}</button></div>`).join("")||`<p class="mute">No stocks chosen yet.</p>`;
    $$("[data-s]").forEach(b=>b.onclick=()=>busy(b,async()=>{ await api("picks",{symbol:b.dataset.s,on:b.dataset.on==="1"}); await load(); }));
    $("#pv")&&($("#pv").onclick=()=>{page--;load()}); $("#nt")&&($("#nt").onclick=()=>{page++;load()}); };
  $("#q").oninput=e=>{ clearTimeout(t); t=setTimeout(()=>{ q=e.target.value; page=0; load().catch(x=>toast(x.message)); },350); };
  $("#nx").onclick=()=>go("#/allocate"); load().catch(e=>toast(e.message)); timer=setInterval(()=>load().catch(()=>{}),20000);
}

/* ---------- main screens ---------- */
function shell(on,html){
  const nav=[["dashboard","dash","Dashboard"],["allocate","alloc","Allocate"],["holdings","hold","Holdings"],["performance","perf","Performance"],["history","hist","History"],["settings","set","Settings"]];
  $("#app").innerHTML=`<div class="shell"><aside class="side">${logo}<nav aria-label="Main">${nav.map(n=>`<a href="#/${n[0]}" class="${n[0]===on?"on":""}" ${n[0]===on?'aria-current="page"':""}>${I(n[1])}${n[2]}</a>`).join("")}</nav><div class="foot"><button class="btn text sm" id="lo">${I("out")} Sign out</button></div></aside><main>${html}</main></div>`;
  $("#lo").onclick=async()=>{ await api("logout",{}); me=await api("me"); render(); };
}
const pills=()=>{ const f=S.fund; return `<div class="pills" id="pills">${sim}${S.fyers!=="connected"?`<span class="pill grey">${I("plug")} Prices paused</span>`:f.market==="open"?`<span class="pill green">● Market open</span>`:`<span class="pill grey">${I("moon")} Market closed</span>`}${f.paused?`<span class="pill amber">${I("pause")} Paused</span>`:`<span class="pill">${I("play")} Active</span>`}</div>`; };
const top_=t=>`<div class="top"><div><span class="mute small">${dt(S.now,{weekday:"short",day:"numeric",month:"short",year:"numeric"})}</span><h1>${t}</h1></div>${pills()}</div>`;
const offline=()=>S.fyers==="connected"?(S.message?`<div class="banner am"><i>${I("warn")}</i><div class="grow"><h2>Prices are delayed</h2><p>${esc(S.message)}</p></div></div>`:""):`<div class="banner am"><i>${I("plug")}</i><div class="grow"><h2>${S.fyers==="none"?"Fyers is not connected":"Fyers is disconnected"}</h2><p>${S.fund.prices_at&&S.fund.holdings.length?`Showing the last prices, from ${tm(S.fund.prices_at)} on ${dt(S.fund.prices_at,{day:"numeric",month:"short"})}. `:""}Connect to get live prices and add any missed daily money.</p></div><a class="btn" style="text-decoration:none" href="#/connect">${I("link")} Connect Fyers</a></div>`;
const stat=(l,v,x="")=>`<div class="card stat"><span class="mute">${l}</span><b>${v}</b>${x}</div>`;
const val=(v,p)=>`<span class="${col(v)}">${sg(v)} <small>(${pc(p)})</small></span>`;
const ICON={START:["down","green"],DAILY:["down","green"],BUY:["cart",""],SELL:["up","red"],PAUSE:["pause","amber"],RESUME:["play",""],STAY:["wallet",""],INCREASE:["spark","green"],SETTINGS:["set",""],ADJUST:["note",""]};
const what=r=>({START:"Fund started",DAILY:"Daily amount added",BUY:`Bought ${r.qty} ${esc(r.name)}`,SELL:`Sold ${r.qty} ${esc(r.name)}`,PAUSE:"Fund paused",RESUME:"Fund resumed",STAY:"Stayed in cash",INCREASE:"Quarterly increase",SETTINGS:"Settings changed",ADJUST:`Shares adjusted: ${esc(r.name)}`}[r.type]);
const flow=r=>({START:r.amount,DAILY:r.amount,BUY:-(r.amount+r.charges),SELL:r.amount-r.charges,ADJUST:r.amount||null}[r.type]??null);
const act=(r,full)=>{ const f=flow(r); return `<div class="act"><i class="${ICON[r.type][1]}">${I(ICON[r.type][0])}</i><div><b>${what(r)}</b><br><span class="mute small">${full?"":dt(r.date,{day:"numeric",month:"short"})+(r.reason?" · ":"")}${esc(r.reason)}${full&&r.price?`<br>${r.qty} shares at ${rs(r.price,1)}${r.charges?`, charges ${rs(r.charges,1)}`:""}`:""}</span></div>${full?`<b class="${f>0?"g":""}">${f==null?"":sg(f,1)}</b>`:""}</div>`; };

let period="daily";
const periodSel=`<select id="pd" aria-label="Chart period"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="yearly">Yearly</option><option value="since">Since start</option></select>`;
const chartCard=`<div class="card"><div class="head"><h2>Fund vs Nifty 50</h2>${periodSel}</div><div id="ch"></div></div>`;
function wireChart(){ const s=$("#pd"); s.value=period; s.onchange=()=>{ period=s.value; drawChart(); }; drawChart(); }
async function drawChart(){
  const my=token; let j; try{ j=await api("chart?period="+period); }catch{ return; } if(my!==token||!$("#ch"))return;
  let p=j.points.filter(x=>x.fund!=null); const box=$("#ch");
  if(p.length<2){ box.innerHTML=`<p class="empty">${period==="daily"?"Today's line builds up during market hours, once Fyers is connected.":"This chart starts after your first full market day."}</p>`; return; }
  const W=720,H=300,L=56,R=14,T=12,B=30,v=p.flatMap(x=>[x.fund,x.nifty]).filter(x=>x!=null); let lo=Math.min(0,...v),hi=Math.max(0,...v); const pad=Math.max((hi-lo)*.08,.02); if(lo<0)lo-=pad; hi+=pad;
  const raw=(hi-lo)/4,m=10**Math.floor(Math.log10(raw)),st=[1,2,2.5,5,10].map(k=>k*m).find(k=>k>=raw), dec=st<.01?3:st<1?2:st%1?1:0;
  const X=i=>L+(W-L-R)*i/(p.length-1),Y=y=>T+(H-T-B)*(1-(y-lo)/(hi-lo));
  const line=k=>{ let d="",pen=0; p.forEach((x,i)=>{ if(x[k]==null){pen=0;return} d+=(pen?"L":"M")+X(i).toFixed(1)+" "+Y(x[k]).toFixed(1); pen=1; }); return d; };
  let g=""; for(let y=Math.ceil(lo/st)*st;y<=hi;y+=st) g+=`<line x1="${L}" x2="${W-R}" y1="${Y(y)}" y2="${Y(y)}" stroke="${Math.abs(y)<1e-9?"#94a3b8":"#e2e8f0"}"/><text x="${L-8}" y="${Y(y)+4}" text-anchor="end">${(Math.abs(y)<1e-9?0:y).toFixed(dec)}%</text>`;
  const lab=x=>period==="daily"?x:dt(x,{day:"numeric",month:"short",...(period==="since"&&p.length>200?{year:"2-digit"}:{})}), n=Math.min(6,p.length), seen=new Set();
  for(let k=0;k<n;k++){ const i=Math.round(k*(p.length-1)/(n-1)); if(seen.has(lab(p[i].x)))continue; seen.add(lab(p[i].x)); g+=`<text x="${X(i)}" y="${H-8}" text-anchor="${k===0?"start":k===n-1?"end":"middle"}">${lab(p[i].x)}</text>`; }
  const e=p.at(-1);
  box.innerHTML=`<div><span class="key"><i></i>${esc(S.fund.name)} <b class="${col(e.fund)}">${pc(e.fund)}</b></span><span class="key"><i class="n"></i>Nifty 50 <b>${pc(e.nifty)}</b></span></div><div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fund ${pc(e.fund)}, Nifty 50 ${pc(e.nifty)}" font-size="12" fill="#5b6b80">${g}<path d="${line("nifty")}" fill="none" stroke="#7c8ba1" stroke-width="2" stroke-dasharray="5 4"/><path d="${line("fund")}" fill="none" stroke="#0d4f6c" stroke-width="2.8" stroke-linejoin="round"/><line id="cr" y1="${T}" y2="${H-B}" stroke="#94a3b8" visibility="hidden"/></svg><div class="tip" hidden></div></div>`;
  const c=$(".chart",box),tip=$(".tip",box),cr=$("#cr",box);
  c.onpointermove=ev=>{ const b=c.getBoundingClientRect(),i=Math.max(0,Math.min(p.length-1,Math.round(((ev.clientX-b.left)/b.width*W-L)/(W-L-R)*(p.length-1)))); cr.setAttribute("x1",X(i));cr.setAttribute("x2",X(i));cr.setAttribute("visibility","visible"); tip.hidden=false; tip.innerHTML=`<b>${lab(p[i].x)}</b><br>Fund ${pc(p[i].fund)}<br>Nifty 50 ${pc(p[i].nifty)}`; const px=X(i)/W*b.width; tip.style.left=(px>b.width/2?px-tip.offsetWidth-12:px+12)+"px"; };
  c.onpointerleave=()=>{ tip.hidden=true; cr.setAttribute("visibility","hidden"); };
}

function dashboard(){
  const f=S.fund,h=+new Date(S.now).toLocaleString("en-GB",{hour:"2-digit",hour12:false,timeZone:"Asia/Kolkata"}), hi=h<12?"Good morning":h<17?"Good afternoon":"Good evening";
  const cash=`${rs(f.cash)} in cash is waiting`, inc=f.today_in?`Includes today's ${rs(f.today_in)}. `:"";
  const ban=f.paused?`<div class="banner am"><i>${I("pause")}</i><div class="grow"><h2>Fund is paused since ${dt(f.pause.date,{day:"numeric",month:"short"})}</h2><p>Reason: ${esc(f.pause.reason)}. Daily money still arrives and stays in cash. You can still sell.</p></div><button class="btn" id="res">Resume fund</button></div><div class="banner lt"><i>${I("wallet")}</i><div class="grow"><h2>${cash}</h2><p>${inc}It stays in cash until you resume.</p></div></div>`
   :f.cash<1?"":f.stay?`<div class="banner lt"><i>${I("wallet")}</i><div class="grow"><h2>Staying in cash today: ${rs(f.cash)}</h2><p>You can still allocate if you change your mind.</p></div><a class="btn line" style="text-decoration:none" href="#/allocate">Allocate</a></div>`
   :`<div class="banner"><i>${I("wallet")}</i><div class="grow"><h2>${cash}</h2><p>${f.picks.length?inc+"Allocate it now or keep it in cash.":"Pick 10 or more stocks to start investing."}</p></div><a class="btn w" style="text-decoration:none" href="#/${f.picks.length?"allocate":"pick"}">${f.picks.length?"Allocate":"Pick stocks"}</a><button class="btn o" id="stay">Stay in cash</button></div>`;
  return top_(`${hi}, ${esc(S.name)}`)+offline()+ban+`<div class="grid">${stat("Fund value",rs(f.value))}${stat("Total put in",rs(f.put_in))}${stat("Total profit / loss",val(f.profit,f.profit_pct))}${stat(f.change_label,val(f.change,f.change_pct))}${stat("Cash",rs(f.cash))}${stat("NAV per unit",rs(f.nav,1))}</div>`;
}
function dashExtra(){
  const w=()=>{ $("#stay")&&($("#stay").onclick=()=>{ modal(`<h2 id="mt">Stay in cash today</h2><p class="mute" style="margin:6px 0 16px">Your cash stays as it is. This goes into your history.</p><label for="rs">Reason (optional)</label><textarea id="rs" maxlength="300"></textarea><p class="err"></p><div class="end"><button class="btn line shut">Go back</button><button class="btn" id="ok">Stay in cash</button></div>`); $("#ok").onclick=e=>busy(e.currentTarget,async()=>{ await api("stay",{reason:$("#rs").value}); shut(); render(); }); }); $("#res")&&($("#res").onclick=e=>busy(e.currentTarget,async()=>{ await api("pause",{on:false}); toast("Fund resumed"); render(); })); };
  w(); return w;
}
async function dashScreen(){
  const f=S.fund;
  shell("dashboard",`<div id="live">${dashboard()}</div>${f.traded?`<div class="split">${chartCard}<div class="card"><h2 style="margin-bottom:8px">Recent activity</h2><div id="ra"></div></div></div>`:`<div class="split"><div class="card empty"><h2>No stocks yet</h2><p style="margin-bottom:18px">Your chart starts after the first allocation.</p><a class="btn" style="text-decoration:none" href="#/${f.picks.length?"allocate":"pick"}">${f.picks.length?"Allocate":"Pick stocks"}</a></div><div class="card"><h2>How it works</h2><ol class="steps5"><li><b>Pick 10 or more stocks</b> from the Nifty 500.</li><li><b>Allocate your cash</b> evenly or unevenly, with a 10% limit per stock.</li><li><b>Approve the plan.</b> Simulated buys happen at the live price.</li></ol></div></div>`}`);
  const wire=dashExtra(); if(f.traded){ wireChart(); api("history?kind=all&limit=5").then(j=>{ if($("#ra"))$("#ra").innerHTML=j.rows.map(r=>act(r)).join(""); }).catch(()=>{}); }
  let k=0; live(()=>{ $("#live").innerHTML=dashboard(); wire(); if(f.traded&&++k%6===0)drawChart(); });
}
function live(fn){ const my=token; timer=setInterval(async()=>{ if(document.hidden)return; try{ const was=S.fund?.traded; S=await api("state"); if(my!==token)return; if($(".dlg"))return; if(S.fund.traded!==was)return render(); fn(); }catch(e){ if(my===token)toast(e.message); } },10000); }

/* allocate */
function allocate(){
  const f=S.fund;
  if(!f.picks.length){ shell("allocate",top_("Allocate cash")+offline()+`<div class="card empty"><h2>Pick your stocks first</h2><p style="margin-bottom:18px">Choose 10 or more from the Nifty 500.</p><a class="btn" style="text-decoration:none" href="#/pick">Pick stocks</a></div>`); return; }
  plan=plan||(f.plan?{...f.plan,amount:Math.min(f.plan.amount,f.cash)}:{amount:f.cash,mode:"even",weights:{},topup:false});
  if(!plan.touched&&!f.plan)plan.amount=f.cash;
  shell("allocate",`<div id="tp">${top_("Allocate cash")}${offline()}</div><div class="card controls"><div style="width:290px;max-width:100%"><label for="am">Amount to invest</label><div class="in"><span>₹</span><input id="am" class="money" inputmode="decimal" value="${n0.format(Math.floor(plan.amount))}"></div><p class="hint" id="ca"></p></div><div><label id="sl">Split the amount</label><div class="seg" role="group" aria-labelledby="sl"><button data-m="even">Even</button><button data-m="uneven">Uneven</button></div></div><div class="push" style="text-align:right"><button class="btn line" id="tu">${I("spark")} Use leftover cash</button><p class="hint" style="max-width:290px">Buys extra whole shares of the stocks with the least invested.</p></div></div>
  <div class="head"><p class="mute" id="cap"></p><a href="#/pick" class="b">Change stocks</a></div><div class="tbl"><table><thead><tr><th>Stock</th><th>Live price</th><th>Split %</th><th>Shares</th><th>Cost</th><th>Already invested</th><th>Room left under 10%</th></tr></thead><tbody id="tb"></tbody></table></div>
  <div class="bar"><div><span class="mute small">Total used</span><b id="us"></b></div><div><span class="mute small">Charges</span><b id="cg"></b></div><div><span class="mute small">Cash left</span><b id="lf"></b></div><div class="msg" id="ms" role="status"></div><button class="btn line" id="sv">Save plan</button><button class="btn" id="ap" disabled>Approve</button></div>`);
  let seq=0,t; const note={limit:"Limit reached",small:"Not enough for 1 share",noprice:"Waiting for a price"};
  const load=async(keep)=>{ const s=++seq,my=token; try{ P=await api("plan",plan); }catch(e){ $("#ms")&&($("#ms").textContent=e.message,$("#ap").disabled=true); return; } if(s!==seq||my!==token)return;
    $$("[data-m]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.m===plan.mode)); const tu=$("#tu"); tu.setAttribute("aria-pressed",plan.topup); tu.innerHTML=I(plan.topup?"ok":"spark")+(plan.topup?" Using leftover cash":" Use leftover cash");
    $("#ca").textContent="Cash available "+rs(P.cash); $("#cap").innerHTML=`Limit per stock: <b>${rs(P.cap)}</b> (10% of ${rs(P.put_in)} put in)`;
    const act=document.activeElement?.dataset?.w;
    const cells=r=>[r.price?rs(r.price,1):"–",null,n0.format(r.shares),rs(r.cost),rs(r.invested),r.status==="over"?`<b>Over by ${rs(r.over)}</b>`:`<b>${rs(Math.max(0,r.room))}</b>`];
    if(!(keep&&act)||$$("#tb tr").length!==P.rows.length) $("#tb").innerHTML=P.rows.map(r=>`<tr data-r="${esc(r.symbol)}"><td>${esc(r.name)}<small></small></td><td></td><td>${plan.mode==="uneven"?`<input class="pc" data-w="${esc(r.symbol)}" inputmode="decimal" aria-label="Percent for ${esc(r.name)}" value="${plan.weights[r.symbol]??0}">`:""}</td><td></td><td></td><td></td><td></td></tr>`).join("");
    P.rows.forEach((r,i)=>{ const tr=$$("#tb tr")[i]; tr.className=r.status==="over"?"over":r.status==="limit"||r.status==="noprice"?"dim":""; $("small",tr).textContent=r.shares&&r.status!=="limit"?"":(note[r.status]||""); cells(r).forEach((c,k)=>{ if(c!==null)tr.children[k+1].innerHTML=c; else if(plan.mode==="even")tr.children[2].textContent=n2.format(r.pct)+"%"; }); });
    $("#us").textContent=rs(P.used,1); $("#cg").textContent=rs(P.charges,1); $("#lf").textContent=rs(P.left,1); const ms=$("#ms"); ms.textContent=P.block||(plan.mode==="uneven"?`Your split adds up to ${P.total_pct}%`:""); ms.className="msg "+(P.block?"r":"mute"); $("#ap").disabled=!!P.block; $("#ap").innerHTML=(P.block?I("lock"):"")+" Approve";
    $$("[data-w]").forEach(i=>i.oninput=()=>{ plan.weights[i.dataset.w]=num(i.value); later(true); }); };
  const later=k=>{ plan.touched=true; $("#ap").disabled=true; clearTimeout(t); t=setTimeout(()=>load(k),300); };
  money(); $("#am").addEventListener("input",e=>{ plan.amount=num(e.target.value); later(); });
  $$("[data-m]").forEach(b=>b.onclick=()=>{ if(b.dataset.m==="uneven"&&plan.mode==="even"&&!Object.values(plan.weights).some(Boolean)){ const n=P.rows.length; P.rows.forEach(r=>plan.weights[r.symbol]=Math.floor(1000/n)/10); } plan.mode=b.dataset.m; $("#tb").innerHTML=""; later(); });
  $("#tu").onclick=()=>{ plan.topup=!plan.topup; later(); };
  $("#sv").onclick=e=>busy(e.currentTarget,async()=>{ await api("plan/save",plan); toast("Plan saved. It will be here when you come back."); });
  $("#ap").onclick=()=>{ const r=P.rows.filter(x=>x.shares); 
    modal(`<h2 id="mt">Approve this plan</h2><p class="mute">Simulated buys at the live price. No real order is placed.</p><div style="overflow-x:auto"><table class="plain"><thead><tr><th>Stock</th><th>Shares</th><th>Price</th><th>Amount</th></tr></thead><tbody>${r.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.shares}</td><td>${rs(x.price,1)}</td><td>${rs(x.cost,1)}</td></tr>`).join("")}</tbody></table></div><div class="kv"><span class="mute">Estimated charges</span><b>${rs(P.charges,1)}</b></div><div class="kv" style="margin-bottom:10px"><span class="mute">Cash left after this</span><b>${rs(P.left,1)}</b></div><label for="rs">Why are you making this decision?</label><textarea id="rs" maxlength="300" placeholder="For example: strong results, adding on a dip"></textarea><p class="err" role="alert"></p><div class="end"><button class="btn line shut">Go back</button><button class="btn" id="ok">Approve</button></div>`);
    const orders=Object.fromEntries(r.map(x=>[x.symbol,x.shares]));
    $("#ok").onclick=e=>busy(e.currentTarget,async()=>{ const j=await api("buy",{orders,reason:$("#rs").value}); plan=null; shut(); toast(j.notes.length?`Bought ${j.done} stocks. ${j.notes[0]}${j.notes.length>1?` (and ${j.notes.length-1} more changes)`:""}.`:`Bought ${j.done} stock${j.done>1?"s":""}.`); go("#/dashboard"); }); };
  load(); live(()=>{ $("#tp").innerHTML=top_("Allocate cash")+offline(); load(true); });
}

/* holdings */
function holdings(){
  const body=()=>{ const f=S.fund,h=f.holdings,inv=h.reduce((a,x)=>a+x.invested,0),v=h.reduce((a,x)=>a+x.value,0),off=S.fyers!=="connected"||f.market!=="open";
    if(!h.length)return top_("Your holdings")+offline()+`<div class="card empty"><h2>No stocks yet</h2><p>They appear here after you approve a plan.</p></div>`;
    const old=S.fyers!=="connected",at=old&&f.prices_at?`<span class="mute small">As of ${dt(f.prices_at,{day:"numeric",month:"short"})}, ${tm(f.prices_at)}</span>`:"";
    return top_("Your holdings")+offline()+`<div class="grid four">${stat("Stocks",h.length)}${stat("Invested",rs(inv))}${stat(old?"Value at last price":"Value now",rs(v),at)}${stat("Profit on current stocks",val(v-inv,(v/inv-1)*100),at)}</div><div class="tbl"><table><thead><tr><th>Stock</th><th>Shares</th><th>Average price</th><th>${old?"Last price":"Live price"}</th><th>Invested</th><th>Value</th><th>Profit / loss</th><th><span hidden>Sell</span></th></tr></thead><tbody>${h.map(x=>`<tr><td>${esc(x.name)}</td><td>${n0.format(x.qty)}</td><td>${rs(x.avg,1)}</td><td>${rs(x.price,1)}</td><td>${rs(x.invested)}</td><td>${rs(x.value)}</td><td class="${col(x.profit)}">${sg(x.profit)} <small style="display:inline">(${pc(x.pct)})</small></td><td><button class="btn line sm" data-sell="${esc(x.symbol)}" ${off?"disabled":""} aria-label="Sell ${esc(x.name)}">Sell</button></td></tr>`).join("")}</tbody></table></div><p class="hint">${off?(old?"Selling is off until Fyers is connected again.":"Selling opens at 9:15 AM on the next market day."):"Profit here is before charges. The Dashboard total includes charges and stocks you have sold."}</p>`; };
  const wire=()=>$$("[data-sell]").forEach(b=>b.onclick=()=>sell(S.fund.holdings.find(x=>x.symbol===b.dataset.sell)));
  shell("holdings",`<div id="live">${body()}</div>`); wire(); live(()=>{ $("#live").innerHTML=body(); wire(); });
}
function sell(h){
  modal(`<h2 id="mt">Sell ${esc(h.name)}</h2><p class="mute" style="margin-bottom:16px">Simulated sale at the live price, ${rs(h.price,1)}.</p><label for="qt">Shares to sell</label><div class="in"><input id="qt" inputmode="numeric" value="${h.qty}"><span>of ${h.qty}</span></div><div id="sq" style="margin:12px 0"></div><label for="rs">Why are you selling?</label><textarea id="rs" maxlength="300"></textarea><p class="err" role="alert"></p><div class="end"><button class="btn line shut">Cancel</button><button class="btn" id="ok">Confirm sell</button></div>`);
  let t,n=0; const q=()=>num($("#qt").value), est=async()=>{ const v=q(),k=++n; if(v<1||v>h.qty||v%1){ $("#sq").innerHTML=`<p class="err">Enter a whole number from 1 to ${h.qty}.</p>`; $("#ok").disabled=true; return; } const j=await api(`sell?symbol=${encodeURIComponent(h.symbol)}&qty=${v}`); if(k!==n||!$("#sq"))return; const p=j.amount-v*h.avg; $("#ok").disabled=false; $("#sq").innerHTML=[["Sale amount",rs(j.amount,1)],["Estimated charges",rs(j.charges,1)],["Money returned to cash",rs(j.amount-j.charges,1)],["Profit / loss after charges",`<span class="${col(p-j.charges)}">${sg(p-j.charges,1)}</span>`]].map(x=>`<div class="kv" style="padding:5px 0"><span class="mute">${x[0]}</span><b>${x[1]}</b></div>`).join(""); };
  $("#qt").oninput=()=>{ clearTimeout(t); t=setTimeout(()=>est().catch(()=>{}),250); }; est().catch(()=>{});
  $("#ok").onclick=e=>busy(e.currentTarget,async()=>{ const j=await api("sell",{symbol:h.symbol,qty:q(),reason:$("#rs").value}); shut(); toast(`Sold. ${rs(j.amount-j.charges)} is back in cash.`); render(); });
}

/* performance, history, settings */
async function performance(){
  const p=await api("performance"),f=S.fund,my=token;
  shell("performance",`<div class="top"><div><h1>Performance</h1><p class="mute">Tracking started on ${dt(p.start)}. Longer returns unlock as time passes.</p></div>${pills()}</div>${offline()}<div class="grid">${stat("Return since start",`<span class="${col(p.since)}">${pc(p.since)}</span>`,`<span class="mute small">From NAV, so added money never counts as profit</span>`)}${stat("Total profit / loss",`<span class="${col(p.profit)}">${sg(p.profit)}</span>`,`<span class="mute small">After ${rs(p.charges)} in charges</span>`)}${stat("Biggest fall",p.when?`<span class="r">${pc(p.fall)}</span>`:"None yet",p.when?`<span class="mute small">${p.when[0]===p.when[1]?dt(p.when[1]):`From ${dt(p.when[0])} to ${dt(p.when[1])}`}</span>`:"")}</div>${chartCard}
  <h2 style="margin:30px 0 14px">Annualised return (CAGR)</h2><div class="grid">${p.cagr.map(c=>`<div class="card stat ${c.fund==null?"lockc":""}"><div class="head" style="margin:0"><span class="b">${c.years} year${c.years>1?"s":""}</span>${c.fund==null?`<span class="mute">${I("lock")}</span>`:""}</div>${c.fund==null?`<b class="mute">–</b><span class="mute small">Unlocks in ${dt(c.unlock,{month:"short",year:"numeric"})}</span><div class="meter"><i style="width:${c.progress*100}%"></i></div>`:`<b class="${col(c.fund)}">${pc(c.fund)}</b><span class="mute small">Nifty 50: ${pc(c.nifty)} a year</span>`}</div>`).join("")}</div>
  <div class="card"><h2>Nifty 50 comparison</h2><div style="overflow-x:auto"><table class="plain"><thead><tr><th>Period</th><th>Fund</th><th>Nifty 50</th></tr></thead><tbody>${p.table.map(r=>`<tr><td>${r.period}</td><td class="${col(r.fund)} b">${pc(r.fund)}</td><td>${pc(r.nifty)}</td></tr>`).join("")}</tbody></table></div><p class="hint">Dividends are not counted for your fund or for the Nifty 50.</p></div>`);
  wireChart(); live(()=>{ const x=$("#pills"); if(x)x.outerHTML=pills(); });
}
let kind="all",lim=100;
async function history_(){
  const draw=async()=>{ const my=token,j=await api(`history?kind=${kind}&limit=${lim}`); if(my!==token)return; let d="",o=""; j.rows.forEach((r,i)=>{ if(r.date!==d){ o+=(d?"</div>":"")+`<div class="day">${dt(r.date)}</div><div class="card log">`; d=r.date; } o+=act(r,1); }); $("#hl").innerHTML=(o?o+"</div>":`<div class="card empty">Nothing here yet.</div>`)+(j.more?`<button class="btn line" id="mo" style="margin-top:16px">Show more</button>`:""); $("#mo")&&($("#mo").onclick=()=>{lim+=200;draw()}); $$("[data-k]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.k===kind)); };
  shell("history",`<div class="top"><div><h1>History</h1><p class="mute">Every buy, sell, daily addition and pause, with the date and reason.</p></div>${pills()}</div><div class="chips">${[["all","All"],["buys","Buys"],["sells","Sells"],["money","Money added"],["pauses","Pauses"]].map(k=>`<button data-k="${k[0]}">${k[1]}</button>`).join("")}</div><div id="hl"></div>`);
  $$("[data-k]").forEach(b=>b.onclick=()=>{ kind=b.dataset.k; lim=100; draw(); }); await draw();
}
function settings(){
  const f=S.fund,on=S.fyers==="connected";
  shell("settings",`<div class="top"><div><h1>Settings</h1><p class="mute">Changes apply to the next daily addition.</p></div>${pills()}</div><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))"><form class="card" id="sf"><h2 style="margin-bottom:16px">Your plan</h2><div class="field"><label for="da">Daily amount</label><div class="in"><span>₹</span><input id="da" class="money" inputmode="numeric" value="${n0.format(f.daily)}"></div><p class="hint">Added on each market day.</p></div><div class="field"><label for="qi">Quarterly increase</label><div class="in"><input id="qi" inputmode="decimal" value="${f.pct}"><span>%</span></div><p class="hint" id="nx"></p></div><p class="err" id="err" role="alert"></p><button class="btn">Save changes</button></form>
  <div style="display:grid;gap:16px;align-content:start"><div class="card"><h2>Fund status</h2><p style="margin:12px 0 4px" class="b">${f.paused?"Fund is paused":"Fund is active"}</p><p class="mute small" style="margin-bottom:16px">Pausing stops new buys. Daily money still arrives and stays in cash, and you can still sell.</p><button class="btn line" id="pz">${f.paused?"Resume fund":"Pause fund"}</button></div>
  <div class="card"><h2>Fyers connection</h2><p style="margin:14px 0">${on?`<span class="pill green">${I("ok")} Connected</span> <span class="mute small">Until 6:30 AM tomorrow</span>`:`<span class="pill amber">${I("clock")} Not connected</span>`}</p>${on?`<button class="btn text danger" id="dc">Disconnect</button>`:`<a class="btn" style="text-decoration:none" href="#/connect">Connect Fyers</a>`} <a class="btn text" style="text-decoration:none" href="#/connect?keys" ${on?"hidden":""}>Change keys</a><p class="hint">Fyers is used only to read prices.</p></div></div></div>`);
  const up=()=>$("#nx").textContent=`Next increase on ${dt(f.next_increase)}, when the daily amount becomes ${rs(Math.round(num($("#da").value)*(1+num($("#qi").value)/100)))}.`; up(); money(); $("#sf").oninput=up;
  $("#sf").onsubmit=e=>{ e.preventDefault(); busy($("#sf .btn"),async()=>{ await api("settings",{daily:$("#da").value,pct:$("#qi").value}); toast("Saved"); $("#err").textContent=""; S=await api("state"); }); };
  $("#dc")&&($("#dc").onclick=e=>busy(e.currentTarget,async()=>{ await api("fyers/disconnect",{}); render(); }));
  $("#pz").onclick=e=>{ if(f.paused)return busy(e.currentTarget,async()=>{ await api("pause",{on:false}); toast("Fund resumed"); render(); });
    modal(`<h2 id="mt">Pause the fund</h2><p class="mute" style="margin:6px 0 16px">New buys stop until you resume.</p><label for="rs">Why are you pausing?</label><textarea id="rs" maxlength="300"></textarea><p class="err" role="alert"></p><div class="end"><button class="btn line shut">Cancel</button><button class="btn" id="ok">Pause fund</button></div>`);
    $("#ok").onclick=x=>busy(x.currentTarget,async()=>{ await api("pause",{on:true,reason:$("#rs").value}); shut(); toast("Fund paused"); render(); }); };
}

/* ---------- which screen ---------- */
async function render(){
  const my=++token; clearInterval(timer); shut();
  try{
    me=me||await api("me"); if(!me.signed_in)return auth();
    const s=await api("state"); if(my!==token)return; S=s;
    if(!S.fund)return create();
    const [h,q=""]=(location.hash.slice(2)||"dashboard").split("?");
    if(h!=="allocate"&&h!=="pick")plan=plan?.touched?plan:null;
    window.scrollTo(0,0);
    await ({connect:()=>connect(q),pick,allocate,holdings,performance,history:history_,settings}[h]||(!S.fund.traded&&!S.has_keys?()=>connect(q):dashScreen))();
  }catch(e){ if(my===token){ if(!$("#app").innerHTML)$("#app").innerHTML=`<div class="wrap"><div class="card empty"><h2>Could not open Steadyfund</h2><p>${esc(e.message)}</p></div></div>`; else toast(e.message); } }
}
addEventListener("hashchange",render); render();
