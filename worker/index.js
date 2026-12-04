/**
 * MusicSync AI Own API — Cloudflare Workers free-tier friendly.
 * No Kling endpoints, SDKs, credentials or provider dependency.
 * Optional bindings: ASSETS_BUCKET (R2).
 * Optional secrets/vars: ALLOWED_ORIGIN, OPEN_MODEL_API_URL, OPEN_MODEL_API_TOKEN.
 * OPEN_MODEL_API_URL must point to a separately hosted open-source inference adapter
 * implementing POST /generate and GET /tasks/:id. Workers do not include a GPU.
 */
const headers = (env) => ({
  "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "https://localhost",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
});
const reply = (data, status, cors) => new Response(JSON.stringify(data), {
  status: status || 200,
  headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
const err = (message, status, cors) => reply({ error: message }, status || 400, cors);
const id = () => crypto.randomUUID();
const clean = (v, n=2000) => String(v ?? "").trim().slice(0,n);

function buildScenes(body) {
  const title = clean(body.title,100) || "Untitled story";
  const plot = clean(body.plot,4000);
  const genre = clean(body.genre,80) || "Drama";
  const mood = clean(body.mood,80) || "Let the music guide the mood";
  const ending = clean(body.ending,100) || "Emotional twist";
  const lyrics = clean(body.lyrics,4000);
  const duration = Math.max(20, Math.min(900, Number(body.duration) || 180));
  const beats = ["Opening image","Meet the protagonist","Inciting incident","First turning point","Emotional development","Conflict rises","Midpoint revelation","Difficult choice","Lowest point","Reveal / twist","Climax","Resolution","Final image"];
  const actions = [
    `Establish the world and emotional tone. Story foundation: ${plot.slice(0,240)}`,
    "Introduce the protagonist through a revealing everyday action and a clear visual detail.",
    "An event interrupts normal life and starts the central journey.",
    "The protagonist makes a choice that changes the direction of the story.",
    "Build an emotional connection through looks, gestures, objects and visual motifs.",
    "Increase tension and show the consequences of earlier choices.",
    "Reveal information that changes the audience's understanding.",
    "The protagonist faces a meaningful choice with visible consequences.",
    "Create a quiet, emotionally intense moment before the final movement.",
    `Prepare the selected ending: ${ending}. Respect the user's original plot.`,
    "Deliver the central dramatic or emotional payoff through visual storytelling.",
    "Resolve the main conflict without contradicting the supplied story.",
    "End on a memorable image that echoes the opening."
  ];
  const lyricLines = lyrics.split(/(?<=[.!?।])\s+/).filter(Boolean);
  const count = Math.max(3, Math.min(24, Math.ceil(duration / 18)));
  return Array.from({length:count}, (_,i) => ({
    id:id(), title:`${title} — ${beats[i % beats.length]}`,
    duration:Math.max(1,Math.round(duration/count)), time:Math.round(i*duration/count),
    location:i===0?"Establishing location":"Story location", action:actions[i%actions.length],
    dialogue:"", camera:["Wide establishing shot, slow push-in","Medium shot, subtle tracking movement","Close-up, shallow depth of field","Over-the-shoulder cinematic composition"][i%4],
    visual:`${genre} music video. Mood: ${mood}. Coherent production design, expressive lighting, natural movement.`,
    characters:[], musicCue:i===0?"Intro":i===count-1?"Outro / final note":`Song progression · ${Math.round(i*duration/count)}s`,
    lyricCue:lyricLines.length?lyricLines[i%lyricLines.length]:""
  }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), cors = headers(env);
    if (request.method === "OPTIONS") return new Response(null,{headers:cors});
    const origin = request.headers.get("Origin");
    if (request.method !== "GET" && env.ALLOWED_ORIGIN && origin !== env.ALLOWED_ORIGIN) return err("Origin is not allowed.",403,cors);

    if (url.pathname === "/api/health" && request.method === "GET") return reply({
      ok:true, app:"MusicSync AI Own API", version:"0.5.0", storyEngine:"built-in", videoEngineConfigured:Boolean(env.OPEN_MODEL_API_URL),
      referenceStorageConfigured:Boolean(env.ASSETS_BUCKET), provider:"open-source adapter (optional)", appQuota:"no app-imposed generation credits"
    },200,cors);

    if (url.pathname.startsWith("/api/") && url.pathname !== "/api/health" && env.APP_API_TOKEN) {
      const supplied = request.headers.get("Authorization") || "";
      if (supplied !== `Bearer ${env.APP_API_TOKEN}`) return err("Unauthorized. Check the private API access token.",401,cors);
    }

    if (url.pathname === "/api/story" && request.method === "POST") {
      const body = await request.json().catch(()=>null);
      if (!body || !clean(body.plot,4000)) return err("Write a story plot first.",400,cors);
      return reply({ok:true,engine:"MusicSync built-in story engine",scenes:buildScenes(body)},200,cors);
    }

    if (url.pathname === "/api/assets" && request.method === "POST") {
      if (!env.ASSETS_BUCKET) return err("R2 is optional and is not configured. Character photos remain local; the video adapter can use text prompts only.",503,cors);
      const form=await request.formData().catch(()=>null), file=form?.get("file");
      if (!(file instanceof File) || !file.type.startsWith("image/")) return err("Upload one image file.",400,cors);
      if (file.size>8*1024*1024) return err("Reference image must be 8 MB or smaller.",413,cors);
      const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[file.type];
      if(!ext)return err("Use JPG, PNG or WebP.",415,cors);
      const key=`${id()}.${ext}`;
      await env.ASSETS_BUCKET.put(key,file.stream(),{httpMetadata:{contentType:file.type,cacheControl:"public, max-age=86400"}});
      return reply({key,url:`${url.origin}/assets/${key}`},201,cors);
    }

    if (url.pathname.startsWith("/assets/") && request.method === "GET") {
      if(!env.ASSETS_BUCKET)return new Response("Not found",{status:404,headers:cors});
      const key=url.pathname.slice(8);
      if(!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(key))return new Response("Not found",{status:404,headers:cors});
      const obj=await env.ASSETS_BUCKET.get(key);if(!obj)return new Response("Not found",{status:404,headers:cors});
      const h=new Headers(cors);obj.writeHttpMetadata(h);h.set("X-Content-Type-Options","nosniff");h.set("Cache-Control","public,max-age=86400");return new Response(obj.body,{headers:h});
    }

    if (url.pathname === "/api/generate" && request.method === "POST") {
      if(!env.OPEN_MODEL_API_URL)return err("Your own API is online, but no open-source video model server is connected. Free mode still supports story generation and local WebM rendering. Configure OPEN_MODEL_API_URL on the Worker to enable AI footage.",503,cors);
      const body=await request.json().catch(()=>null);
      if(!body || !clean(body.prompt,6000))return err("A scene prompt is required.",400,cors);
      const base=String(env.OPEN_MODEL_API_URL).replace(/\/$/,"");
      let upstream;
      try { upstream=await fetch(`${base}/generate`,{method:"POST",headers:{"Content-Type":"application/json",...(env.OPEN_MODEL_API_TOKEN?{Authorization:`Bearer ${env.OPEN_MODEL_API_TOKEN}`}:{})},body:JSON.stringify({prompt:clean(body.prompt,6000),duration:Math.max(2,Math.min(20,Number(body.duration)||5)),aspect_ratio:["16:9","9:16","1:1"].includes(body.aspect_ratio)?body.aspect_ratio:"16:9",resolution:["720p","1080p","2K","4K"].includes(body.resolution)?body.resolution:"720p",references:Array.isArray(body.references)?body.references.slice(0,6):[],scene:body.scene||{}})}); }
      catch(e){return err("Could not reach the configured open-source model server.",502,cors);}
      const data=await upstream.json().catch(()=>({}));
      if(!upstream.ok || !data.taskId)return err(clean(data.error||data.message,500)||"Model adapter did not return taskId.",502,cors);
      return reply({ok:true,provider:"self-hosted-open-model",taskId:String(data.taskId),status:data.status||"queued"},202,cors);
    }

    const task=url.pathname.match(/^\/api\/tasks\/([a-zA-Z0-9_-]+)$/);
    if(task && request.method==="GET"){
      if(!env.OPEN_MODEL_API_URL)return err("No open-source video model server is configured.",503,cors);
      const base=String(env.OPEN_MODEL_API_URL).replace(/\/$/,"");
      let upstream;try{upstream=await fetch(`${base}/tasks/${encodeURIComponent(task[1])}`,{headers:env.OPEN_MODEL_API_TOKEN?{Authorization:`Bearer ${env.OPEN_MODEL_API_TOKEN}`}:{}});}catch(e){return err("Could not reach the model server.",502,cors);}
      const data=await upstream.json().catch(()=>({}));if(!upstream.ok)return err(clean(data.error||data.message,500)||"Task lookup failed.",502,cors);
      return reply({taskId:task[1],status:data.status||"processing",videoUrl:data.videoUrl||null,error:data.error||data.message||null},200,cors);
    }
    return err("Not found",404,cors);
  }
};
