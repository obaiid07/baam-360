// POST /api/draft {items:[{source,title,link,summary}], category, note} — asks Claude for an ORIGINAL draft (English + Urdu + SEO).
// The draft is only returned to the editor screen; nothing is saved or published automatically. Needs Cloudflare secret ANTHROPIC_API_KEY.
const SB_URL='https://mqpfsqokaydsztanpkhj.supabase.co',SB_KEY='sb_publishable_-vfCDMw3va6C-NOeXYZc5w_pidx_JiR';
const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const SYSTEM=`You are a careful news editor at BAAM 360, a bilingual (English and Urdu) magazine. You receive 1 to 4 source items (title, link, short summary) taken from other publishers' feeds. Write ONE original article in your own words.
Rules:
- Use ONLY facts stated in the provided items. Do not add facts, numbers, names, quotes or background that the items do not support. Never invent quotes.
- Never copy sentences or distinctive phrasing from the items. Write fresh sentences and your own structure.
- Attribute facts to the source by name (for example "according to Dawn") and finish with a "Sources" section containing <a href> links to the provided items.
- If the items are thin, or disagree, say what is confirmed and what is not. Prefer a short accurate article (250 to 450 words) over padding.
- Neutral, factual tone. Accurate headline, no clickbait or sensational words.
- Write the same article in natural Urdu as well (not word-for-word).
- SEO: seo_title at most 60 characters, meta_description at most 155 characters, slug in lowercase English words joined by hyphens (the Urdu slug is the same slug plus "-ur"), excerpt of 1 to 2 sentences, 3 to 6 tags.
- needs_review: a list of the specific facts or claims the human editor must verify before publishing.
Return ONLY valid JSON in exactly this shape:
{"en":{"title":"","slug":"","excerpt":"","body_html":"","seo_title":"","meta_description":""},"ur":{"title":"","slug":"","excerpt":"","body_html":"","seo_title":"","meta_description":""},"tags":[],"needs_review":[]}
body_html may use only <p>, <h2>, <ul>, <li> and <a href="...">.`;
const str=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const slugOk=s=>/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
function checkDraft(d){
 if(!d||typeof d!=='object')return null;const f=x=>x&&typeof x==='object'?{title:str(x.title,200),slug:str(x.slug,90).toLowerCase(),excerpt:str(x.excerpt,400),body:str(x.body_html,20000).replace(/<\s*(script|style|iframe)[\s\S]*?<\/\s*\1\s*>/gi,''),seo_title:str(x.seo_title,70),meta_description:str(x.meta_description,170)}:null;
 const en=f(d.en),ur=f(d.ur);if(!en||!en.title||!en.body)return null;if(!slugOk(en.slug))en.slug=en.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'article';
 if(ur&&!ur.slug)ur.slug=en.slug+'-ur';return{tr:{en,ur:ur&&ur.title&&ur.body?ur:{}},tags:Array.isArray(d.tags)?d.tags.slice(0,8).map(x=>str(x,40)):[],needs_review:Array.isArray(d.needs_review)?d.needs_review.slice(0,12).map(x=>str(x,300)):[]};
}
// Picks the AI automatically: Gemini (free key) > Workers AI (free daily allowance, binding "AI") > Anthropic (paid). Force one with AI_PROVIDER = gemini | workers | anthropic.
async function callAI(env,system,user){
 const p=String(env.AI_PROVIDER||(env.GEMINI_API_KEY?'gemini':env.AI?'workers':'anthropic')).toLowerCase();
 if(p==='gemini'){
  if(!env.GEMINI_API_KEY)throw new Error('GEMINI_API_KEY is not set');
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+(env.GEMINI_MODEL||'gemini-flash-latest')+':generateContent',{method:'POST',headers:{'x-goog-api-key':env.GEMINI_API_KEY,'content-type':'application/json'},signal:AbortSignal.timeout(50000),
   body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:user}]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens:6000,temperature:0.4}})});
  if(!r.ok)throw new Error('Gemini '+r.status+' '+(await r.text()).slice(0,200));
  const d=await r.json();return((d.candidates&&d.candidates[0]&&d.candidates[0].content&&d.candidates[0].content.parts)||[]).map(x=>x.text||'').join('');
 }
 if(p==='workers'){
  if(!env.AI)throw new Error('Workers AI binding "AI" is not added');
  const d=await env.AI.run(env.WORKERS_AI_MODEL||'@cf/meta/llama-3.3-70b-instruct-fp8-fast',{messages:[{role:'system',content:system},{role:'user',content:user}],max_tokens:3500,temperature:0.4});
  return typeof d==='string'?d:(d&&(d.response||(d.result&&d.result.response)))||'';
 }
 if(!env.ANTHROPIC_API_KEY)throw new Error('ANTHROPIC_API_KEY is not set');
 const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01','content-type':'application/json'},signal:AbortSignal.timeout(50000),
  body:JSON.stringify({model:env.ANTHROPIC_MODEL||'claude-sonnet-5-5',max_tokens:4500,system,messages:[{role:'user',content:user}]})});
 if(!r.ok)throw new Error('Anthropic '+r.status+' '+(await r.text()).slice(0,200));
 const d=await r.json();return(d.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('');
}
export async function onRequestPost({request,env}){
 if(!(env.GEMINI_API_KEY||env.AI||env.ANTHROPIC_API_KEY))return J({error:'No AI is set up yet. Add GEMINI_API_KEY (free), or the Workers AI binding named AI, or ANTHROPIC_API_KEY in Cloudflare.'},500);
 const auth=request.headers.get('authorization')||'',sb=env.SUPABASE_URL||SB_URL,key=env.SUPABASE_ANON_KEY||SB_KEY;
 if(!auth.startsWith('Bearer '))return J({error:'Not logged in'},401);
 const who=await fetch(sb+'/rest/v1/rpc/dashboard_stats',{method:'POST',headers:{apikey:key,authorization:auth,'content-type':'application/json'},body:'{}'});if(!who.ok)return J({error:'Staff only'},403);
 const b=await request.json().catch(()=>null);const items=((b&&b.items)||[]).slice(0,4).map(x=>({source:str(x.source,80),title:str(x.title,300),link:/^https:\/\//.test(x.link||'')?str(x.link,500):'',summary:str(x.summary,800)})).filter(x=>x.title&&x.link);
 if(!items.length)return J({error:'Pick at least one story'},400);
 let text;try{text=await callAI(env,SYSTEM,JSON.stringify({sources:items,editor_note:str(b.note,500)}))}catch(e){return J({error:'AI service error',detail:String(e&&e.message||e).slice(0,300)},502)}
 const i=text.indexOf('{'),j=text.lastIndexOf('}');
 let d=null;try{d=checkDraft(JSON.parse(text.slice(i,j+1)))}catch(e){}
 return d?J({draft:d,sources:items}):J({error:'The AI reply could not be read. Please try again.'},502);
}
