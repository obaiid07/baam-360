// GET /api/live — what to show in the "Live" section of the home page.
//  1) manual: the YouTube live link saved in Admin > Live (when switched on)
//  2) automatic (optional): channels listed in Admin > Live are checked with the YouTube Data API (needs Cloudflare secret YT_API_KEY).
//     Each check costs 100 quota units; results are cached 30 minutes, so 2 channels use about 9,600 of the free 10,000 daily units.
const SB_URL='https://mqpfsqokaydsztanpkhj.supabase.co',SB_KEY='sb_publishable_-vfCDMw3va6C-NOeXYZc5w_pidx_JiR';
const vid=u=>{const m=String(u||'').match(/(?:v=|youtu\.be\/|\/live\/|\/embed\/|\/shorts\/)([\w-]{11})/);return m?m[1]:(/^[\w-]{11}$/.test(String(u||''))?String(u):null)};
const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{'content-type':'application/json; charset=utf-8','cache-control':'public, max-age=120'}});
export async function onRequestGet({env}){
 const sb=env.SUPABASE_URL||SB_URL,key=env.SUPABASE_ANON_KEY||SB_KEY;let v={};
 try{const r=await fetch(sb+'/rest/v1/site_settings?select=value&key=eq.live&limit=1',{headers:{apikey:key},cf:{cacheTtl:60,cacheEverything:true}});if(r.ok)v=((await r.json())[0]||{}).value||{}}catch(e){}
 const out=[];
 if(v.on&&vid(v.url))out.push({videoId:vid(v.url),title:String(v.title||'').slice(0,120),source:'Live'});
 if(env.YT_API_KEY&&Array.isArray(v.channels)){
  await Promise.all(v.channels.filter(c=>c&&/^UC[\w-]{20,}$/.test(c.id||'')).slice(0,2).map(async c=>{try{
   const x=await fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&eventType=live&maxResults=1&channelId='+c.id+'&key='+encodeURIComponent(env.YT_API_KEY),{signal:AbortSignal.timeout(6000),cf:{cacheTtlByStatus:{'200-299':1800,'300-599':0},cacheEverything:true}});
   if(!x.ok)return;const it=((await x.json()).items||[])[0];if(it&&it.id&&it.id.videoId&&!out.some(o=>o.videoId===it.id.videoId))out.push({videoId:it.id.videoId,title:String(it.snippet&&it.snippet.title||'').slice(0,120),source:String(c.name||'Live').slice(0,40)})}catch(e){}}));
 }
 return J({live:out});
}
