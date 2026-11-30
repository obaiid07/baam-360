// GET /api/feeds — latest headlines from the RSS/Atom feeds saved in Admin > News sources (staff only).
// Only headline, a short summary and the link are read (what publishers offer in their feeds); articles are never scraped.
const SB_URL='https://mqpfsqokaydsztanpkhj.supabase.co',SB_KEY='sb_publishable_-vfCDMw3va6C-NOeXYZc5w_pidx_JiR';
const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store'}});
const ent=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&amp;/g,'&');
const txt=s=>ent(s||'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const tag=(b,n)=>{const m=b.match(new RegExp('<'+n+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+n+'>','i'));return m?m[1]:''};
function parseFeed(xml,name){
 return (xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi)||[]).map(b=>{
  let link=txt(tag(b,'link'));if(!link){const m=b.match(/<link[^>]*href=["']([^"']+)["']/i);link=m?m[1]:''}
  const d=txt(tag(b,'pubDate')||tag(b,'published')||tag(b,'updated')||tag(b,'dc:date'));
  return{source:name,title:txt(tag(b,'title')).slice(0,300),link:link.slice(0,500),date:d,ts:Date.parse(d)||0,summary:txt(tag(b,'description')||tag(b,'summary')||tag(b,'content')).slice(0,500)}
 }).filter(x=>x.title&&/^https:\/\//.test(x.link));
}
export async function onRequestGet({request,env}){
 const auth=request.headers.get('authorization')||'',sb=env.SUPABASE_URL||SB_URL,key=env.SUPABASE_ANON_KEY||SB_KEY;
 if(!auth.startsWith('Bearer '))return J({error:'Not logged in'},401);
 const who=await fetch(sb+'/rest/v1/rpc/dashboard_stats',{method:'POST',headers:{apikey:key,authorization:auth,'content-type':'application/json'},body:'{}'});
 if(!who.ok)return J({error:'Staff only'},403);
 const s=await fetch(sb+'/rest/v1/site_settings?select=value&key=eq.news_sources&limit=1',{headers:{apikey:key}});
 const v=s.ok?((await s.json())[0]||{}).value:null;const srcs=((v&&v.items)||[]).filter(x=>x&&/^https:\/\//.test(x.url||'')).slice(0,10);
 if(!srcs.length)return J({items:[],note:'No sources saved yet'});
 const out=await Promise.all(srcs.map(async x=>{try{const r=await fetch(x.url,{headers:{'user-agent':'BAAM360-FeedReader/1.0 (+https://baam360.online)'},signal:AbortSignal.timeout(6000),cf:{cacheTtl:600,cacheEverything:true}});return r.ok?parseFeed(await r.text(),String(x.name||x.url).slice(0,60)):[]}catch(e){return[]}}));
 const items=out.flat().sort((a,b)=>b.ts-a.ts).slice(0,60);return J({items});
}
