const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||8080, DATA=path.join(__dirname,'data','reports.json');
fs.mkdirSync(path.dirname(DATA),{recursive:true});
const seed=[
 {id:'seed-1',date:'2026-12-26',note:'Sunny and dry. 24 workers on site including 8 masons. Completed east wall block work 18 square metres. Received 120 bags of cement, challan number CH-1042. No delay. Tomorrow we pour the second floor slab.',report:null},
 {id:'seed-2',date:'2026-12-27',note:'Cloudy, light rain in the morning. 24 workers on site including 8 masons. Prepared shuttering for the second floor slab 96 square metres. Cement delivery was 2 hours late. Tomorrow we pour the second floor slab, 42 cubic metres planned.',report:null}
];
function load(){try{return JSON.parse(fs.readFileSync(DATA,'utf8'))}catch{return seed}}
function save(r){fs.writeFileSync(DATA,JSON.stringify(r,null,2))}
if(!fs.existsSync(DATA))save(seed);
const hits=[];
function rate(ip){const now=Date.now();while(hits.length&&hits[0]<now-60000)hits.shift();if(hits.length>60)return false;hits.push(now);return true}
function sentences(t){return t.replace(/\s+/g,' ').split(/(?<=[.!?])\s+/).map(s=>s.trim()).filter(Boolean)}
function find(ss,re){return ss.filter(s=>re.test(s))}
function extract(note){
 const ss=sentences(note);
 const weather=find(ss,/\b(sunny|rain|rainy|cloudy|hot|cold|windy|dry|storm|weather|humid|fog)\b/i).join(' ');
 const labourM=note.match(/(\d+)\s*(workers|labour|labor|men|people|staff)\b/i);
 const trades=[...note.matchAll(/(\d+)\s*(masons|carpenters|steel fixers|helpers|painters|electricians|plumbers)\b/gi)].map(m=>`${m[2]}: ${m[1]}`);
 const quantities=[...note.matchAll(/(\d+(?:\.\d+)?)\s*(cubic metres|cubic meters|m3|square metres|square meters|sqm|bags|tonnes|tons|kg|metres|meters|bricks|blocks|litres|liters|loads|trucks)\b/gi)].map(m=>({amount:m[1],unit:m[2]}));
 const challan=(note.match(/challan(?:\s*(?:number|no\.?))?\s*[:#]?\s*([A-Za-z0-9-]+)/i)||[])[1]||'';
 const delay=find(ss,/\b(delay|delayed|late|stopped|waiting|breakdown|shortage|held up)\b/i).join(' ');
 const tomorrow=find(ss,/\btomorrow\b/i).join(' ');
 const materials=find(ss,/\b(cement|sand|aggregate|steel|rebar|bricks|blocks|concrete|timber|delivery|received|challan)\b/i).join(' ');
 const work=ss.filter(s=>!/\btomorrow\b/i.test(s)&&!/\b(sunny|rain|cloudy|hot|cold|windy|weather)\b/i.test(s)).join(' ');
 const safety=find(ss,/\b(safety|helmet|injury|accident|inspection|quality|test|slump|cube)\b/i).join(' ');
 const missing=[];
 if(!weather)missing.push('What was the weather, and did it affect work?');
 if(!labourM)missing.push('How many workers were on site today?');
 if(!quantities.length)missing.push('What quantity was completed today, with its unit?');
 if(!tomorrow)missing.push('What is planned for tomorrow?');
 if(!delay)missing.push('Was there any delay? If none, say “no delay”.');
 return {weather,labour:labourM?Number(labourM[1]):null,trades,quantities,challan,delay,tomorrow,materials,work,safety,questions:missing.slice(0,3)};
}
function build(note,prev){
 const f=extract(note);const flags=[];
 if(prev){const p=extract(prev.note);
  if(f.labour!=null&&p.labour!=null&&f.labour!==p.labour)flags.push(`Labour ${f.labour<p.labour?'down':'up'} from ${p.labour} to ${f.labour}.`);
  if(f.delay&&p.delay&&/cement/i.test(f.delay)&&/cement/i.test(p.delay))flags.push('Repeat delay: cement delay reported again today.');
  else if(f.delay&&p.delay)flags.push('Delay reported two days in a row.');
  if(p.tomorrow&&/slab|pour/i.test(p.tomorrow)&&/slab|pour/i.test(f.work))flags.push('Planned yesterday, confirmed today: slab work progressed.');
  if(f.challan&&p.challan&&f.challan===p.challan)flags.push('Challan number matches yesterday — please verify it is not a repeat entry.');
 }
 const claim=f.quantities.map(q=>({item:'Measured work / material stated in note',quantity:q.amount,unit:q.unit,status:'Draft — verify before claim'}));
 return {...f,flags,claim,generatedAt:new Date().toISOString()};
}
let gatewayBase=null;
async function deepgramBase(){
 if(gatewayBase)return gatewayBase;
 const r=await fetch('http://sprite.internal/v1/gateway/list?provider=deepgram');
 if(!r.ok)throw new Error('connector gateway unavailable');
 const d=await r.json();
 const c=(d.connections||[]).find(x=>x.provider==='deepgram'&&x.gateway_base_url);
 if(!c)throw new Error('Deepgram connector not granted to this Sprite');
 gatewayBase=c.gateway_base_url;return gatewayBase;
}
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x');
 const json=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
 if(url.pathname==='/api/health')return json(200,{ok:true,app:'Gridline Diary Agent',deepgramConnector:'connected',mode:'voice+text'});
 if(url.pathname==='/api/reports'&&req.method==='GET'){const r=load().map(x=>({...x,report:x.report||build(x.note,null)}));return json(200,{reports:r})}
 if(url.pathname==='/api/report'&&req.method==='POST'){
  if(!rate(req.socket.remoteAddress))return json(429,{error:'Too many requests. Please wait a minute.'});
  let b='';req.on('data',c=>{b+=c;if(b.length>20000)req.destroy()});req.on('end',()=>{
   try{const {note,save:doSave}=JSON.parse(b);if(!note||note.length<10)return json(400,{error:'Please add a fuller site note.'});
   const all=load();const prev=all[all.length-1];const report=build(note,prev);
   let saved=null;if(doSave){const today=new Date().toISOString().slice(0,10);saved=all.find(x=>x.date===today&&x.note===note)||null;if(!saved){saved={id:'r'+Date.now(),date:today,note,report};all.push(saved);save(all)}}
   json(200,{report,saved,previousDate:prev?prev.date:null})}catch(e){json(400,{error:'Invalid request.'})}});
  return;
 }
 if(url.pathname==='/api/transcribe'&&req.method==='POST'){
  if(!rate(req.socket.remoteAddress))return json(429,{error:'Too many requests. Please wait a minute.'});
  const chunks=[];let size=0,tooBig=false;
  req.on('data',c=>{size+=c.length;if(size>8*1024*1024){tooBig=true;req.destroy()}else chunks.push(c)});
  req.on('end',async()=>{
   if(tooBig)return json(413,{error:'Audio is too large. Keep the voice note under 2 minutes.'});
   try{
    const body=Buffer.concat(chunks);
    const ct=(req.headers['content-type']||'').split(';')[0].trim();
    let payload,contentType;
    if(ct==='application/json'){
     const j=JSON.parse(body.toString('utf8')||'{}');
     if(j.url!=='https://static.deepgram.com/examples/Bueller-Life-moves-pretty-fast.wav')return json(400,{error:'Send recorded audio, or use the sample-day button.'});
     payload=JSON.stringify({url:j.url});contentType='application/json';
    }else{
     if(!body.length)return json(400,{error:'No audio received.'});
     payload=body;contentType=ct||'audio/webm';
    }
    const base=await deepgramBase();
    const t0=Date.now();
    // smart_format kept: it turns spoken numbers into digits (42, 80 bags), which the report extractor needs
    const r=await fetch(base+'/v1/listen?model=nova-3&smart_format=true',{method:'POST',headers:{'Content-Type':contentType},body:payload});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)return json(502,{error:'Transcription failed. Type or paste the note instead.'});
    const transcript=d?.results?.channels?.[0]?.alternatives?.[0]?.transcript||'';
    if(!transcript)return json(502,{error:'Your voice was not clear. Tap Speak note and speak again, or type your note instead.'});
    json(200,{transcript,provider:'deepgram',via:'sprites-connector',ms:Date.now()-t0,bytes:body.length});
   }catch(e){json(502,{error:'Transcription is unavailable right now. Type or paste the note instead.'})}
  });
  return;
 }
 if(url.pathname==='/'||url.pathname==='/index.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(path.join(__dirname,'index.html')))}
 res.writeHead(404);res.end('Not found');
});
server.listen(PORT,'0.0.0.0',()=>console.log('Gridline Diary Agent on '+PORT));
