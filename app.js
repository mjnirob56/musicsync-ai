const $ = id => document.getElementById(id);
const apiHeaders = extra => ({...(extra||{}), ...((localStorage.getItem("musicsync-api-token")||$("appToken")?.value||"").trim()?{Authorization:`Bearer ${(localStorage.getItem("musicsync-api-token")||$("appToken").value).trim()}`}:{})});
const state = {audioName:"", audioData:null, duration:0, bpm:null, energy:null, peaks:[], characters:[], scenes:[], story:{}};
const DB_NAME = "musicsync-ai-db", DB_STORE = "project";
let dbPromise = new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(DB_STORE))req.result.createObjectStore(DB_STORE);};
  req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
});
async function dbSet(key,value){try{const db=await dbPromise;return await new Promise((res,rej)=>{const tx=db.transaction(DB_STORE,"readwrite");tx.objectStore(DB_STORE).put(value,key);tx.oncomplete=()=>res(true);tx.onerror=()=>rej(tx.error);});}catch(e){return false;}}
async function dbGet(key){try{const db=await dbPromise;return await new Promise((res,rej)=>{const tx=db.transaction(DB_STORE,"readonly");const r=tx.objectStore(DB_STORE).get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}catch(e){return null;}}
async function dbDelete(key){try{const db=await dbPromise;const tx=db.transaction(DB_STORE,"readwrite");tx.objectStore(DB_STORE).delete(key);}catch(e){}}
let audioUrl = null;

let saveTimer;
function save(){
 clearTimeout(saveTimer);
 saveTimer=setTimeout(async()=>{
   try{
     const safe={audioName:state.audioName,audioBlob:state.audioBlob||null,duration:state.duration,bpm:state.bpm,energy:state.energy,peaks:state.peaks,story:storyValues(),characters:state.characters.map(c=>({id:c.id,name:c.name,role:c.role,notes:c.notes,images:(c.images||[]).map(im=>({name:im.name,blob:im.blob||null}))})),scenes:state.scenes};
     const ok=await dbSet("project",safe);
     localStorage.setItem("musicsync-project-meta",JSON.stringify({savedAt:Date.now(),audioName:state.audioName}));
     $("saveStatus").textContent=ok?"Saved locally · images included":"Saved text draft";
   }catch(e){$("saveStatus").textContent="Storage full or unavailable";}
 },250);
}
function fmtTime(s){if(!Number.isFinite(s))return "—";return `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,"0")}`;}
function switchTab(name){document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));document.querySelectorAll(".panel").forEach(p=>p.classList.toggle("active",p.id==="panel-"+name));}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));

$("audioFile").addEventListener("change", async e=>{
 const file=e.target.files[0]; if(!file)return;
 state.audioName=file.name; state.audioBlob=file; if(audioUrl)URL.revokeObjectURL(audioUrl); audioUrl=URL.createObjectURL(file);
 $("audioPlayer").src=audioUrl; $("audioName").textContent=file.name; $("audioInfo").textContent=`${(file.size/1048576).toFixed(1)} MB`; $("audioCard").classList.remove("hidden");
 $("durationMetric").textContent="Analyzing…"; $("bpmMetric").textContent="…"; $("energyMetric").textContent="…"; $("peaksMetric").textContent="…";
 try{const buf=await file.arrayBuffer();const ctx=new (window.AudioContext||window.webkitAudioContext)();const decoded=await ctx.decodeAudioData(buf.slice(0));state.duration=decoded.duration;const result=analyzeAudio(decoded);state.bpm=result.bpm;state.energy=result.energy;state.peaks=result.peaks;$("durationMetric").textContent=fmtTime(state.duration);$("bpmMetric").textContent=result.bpm?`${result.bpm} BPM`:"Unknown";$("energyMetric").textContent=result.energy;$("peaksMetric").textContent=result.peaks.length;await ctx.close();}catch(err){$("durationMetric").textContent="—";$("bpmMetric").textContent="—";$("energyMetric").textContent="—";$("peaksMetric").textContent="—";alert("This audio format could not be decoded by this browser. Try MP3 or WAV.");}
 save();
});
function analyzeAudio(buffer){
 const ch=buffer.getChannelData(0), sr=buffer.sampleRate, hop=Math.max(256,Math.floor(sr*.05)), rms=[];
 for(let i=0;i<ch.length;i+=hop){let sum=0,n=Math.min(hop,ch.length-i);for(let j=0;j<n;j++)sum+=ch[i+j]*ch[i+j];rms.push(Math.sqrt(sum/n));}
 const avg=rms.reduce((a,b)=>a+b,0)/Math.max(1,rms.length), variance=rms.reduce((a,b)=>a+(b-avg)**2,0)/Math.max(1,rms.length), energy=avg<.04?"Low":avg<.13?"Medium":"High";
 const peaks=[];for(let i=2;i<rms.length-2;i++){if(rms[i]>avg+Math.sqrt(variance)*.9&&rms[i]>rms[i-1]&&rms[i]>=rms[i+1])peaks.push(i*hop/sr);}
 const intervals=[];for(let i=1;i<Math.min(peaks.length,100);i++){const d=peaks[i]-peaks[i-1];if(d>.25&&d<1.2)intervals.push(d);}
 let bpm=null;if(intervals.length){const med=intervals.sort((a,b)=>a-b)[Math.floor(intervals.length/2)];bpm=Math.round(60/med);while(bpm<60)bpm*=2;while(bpm>180)bpm=Math.round(bpm/2);}
 return {bpm,energy,peaks:peaks.slice(0,300)};
}
$("removeAudioBtn").onclick=()=>{if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;$("audioPlayer").removeAttribute("src");$("audioCard").classList.add("hidden");$("audioFile").value="";state.audioName="";state.audioBlob=null;state.duration=0;state.bpm=null;state.peaks=[];["durationMetric","bpmMetric","energyMetric","peaksMetric"].forEach(id=>$(id).textContent="—");save();};

function storyValues(){return {title:$("storyTitle").value,genre:$("genre").value,plot:$("storyText").value,lyrics:$("lyricsText").value,mood:$("mood").value,ending:$("ending").value};}
["storyTitle","genre","storyText","lyricsText","mood","ending"].forEach(id=>$(id).addEventListener("input",()=>{state.story=storyValues();save();}));
$("sampleStoryBtn").onclick=()=>{$("storyTitle").value="The Last Train Home";$("genre").value="Emotional drama";$("storyText").value="A young man leaves his village for Dhaka to build a better life. Years later, a message from home forces him to confront the promise he left unfinished. On the last train home, he discovers that the person waiting for him has kept a secret that changes how he understands his past."; $("lyricsText").value="Add your own song lyrics or selected lines here."; $("mood").value="Sad / emotional";$("ending").value="Emotional twist";state.story=storyValues();save();};
$("buildStoryBtn").onclick=async()=>{
 state.story=storyValues();const plot=state.story.plot.trim();if(!plot){alert("Write a short story first, or load the sample story.");return;}
 const base=workerBase();if(base){try{const r=await fetch(`${base}/api/story`,{method:"POST",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({...state.story,duration:state.duration||180})});const d=await r.json();if(r.ok&&Array.isArray(d.scenes)&&d.scenes.length){state.scenes=d.scenes;renderScenes();save();switchTab("scenes");return;}}catch(e){console.warn("Own story API unavailable; using local outline",e);}}
 const title=state.story.title||"Untitled story", duration=state.duration||180, count=Math.max(3,Math.min(24,Math.ceil(duration/18)));
 const beats=["Opening image","Meet the protagonist","Inciting incident","First turning point","Emotional development","Conflict rises","Midpoint revelation","Difficult choice","Lowest point","Reveal / twist","Climax","Resolution","Final image"];
 const actions=[
   `Establish the world and the central feeling. Story foundation: ${plot.slice(0,240)}`,
   "Introduce the protagonist through a meaningful visual action. Show the character's everyday world.",
   "A new event interrupts the protagonist's routine and starts the central journey.",
   "The protagonist makes a choice that changes the direction of the story.",
   "Build emotional connection through looks, gestures, setting and visual motifs.",
   "Increase tension and show the consequences of the protagonist's choices.",
   "Reveal new information that changes the audience's understanding.",
   "The protagonist must choose between two meaningful possibilities.",
   "Create a quiet, emotionally intense moment before the final movement.",
   `Prepare the selected ending: ${state.story.ending}. Avoid contradicting the user's plot.`,
   "Deliver the central emotional or dramatic payoff with clear visual storytelling.",
   "Resolve the main conflict while respecting the user's original story.",
   "End on a memorable image that echoes the opening."
 ];
 const lyrics=state.story.lyrics.trim();
 state.scenes=Array.from({length:count},(_,i)=>({id:crypto.randomUUID(),title:`${title} — ${beats[i%beats.length]}`,duration:Math.max(1,Math.round(duration/count)),time:Math.round(i*duration/count),location:i===0?"Establishing location":"Story location",action:actions[i%actions.length],dialogue:"",camera:["Wide establishing shot, slow push-in","Medium shot, subtle tracking movement","Close-up, controlled shallow depth of field","Over-the-shoulder shot, cinematic composition"][i%4],visual:`${state.story.genre} music video. Mood: ${state.story.mood}. Filmic lighting, coherent production design, natural human movement.`,characters:[],musicCue:i===0?"Intro":i===count-1?"Outro / final note":`Song progression · ${fmtTime(i*duration/count)}`,lyricCue:lyrics?lyrics.split(/(?<=[.!?।])\s+/).filter(Boolean)[i%Math.max(1,lyrics.split(/(?<=[.!?।])\s+/).filter(Boolean).length)]||"":""}));
 renderScenes();save();switchTab("scenes");
};
$("characterForm").addEventListener("submit",e=>{e.preventDefault();const name=$("characterName").value.trim();if(!name)return;const files=[...$("characterImages").files];const images=files.map(f=>({name:f.name,blob:f,url:URL.createObjectURL(f)}));state.characters.push({id:crypto.randomUUID(),name,role:$("characterRole").value,notes:$("characterNotes").value,images});e.target.reset();renderCharacters();renderScenes();save();});
function renderCharacters(){const root=$("characterList");root.innerHTML="";root.classList.toggle("empty-state",!state.characters.length);if(!state.characters.length){root.textContent="No characters yet. Add your first reference above.";return;}state.characters.forEach(c=>{const el=document.createElement("article");el.className="character-card";el.innerHTML=`<h3>${esc(c.name)}</h3><span class="tag">${esc(c.role||"Character")}</span><p>${esc(c.notes||"No continuity notes added.")}</p><div class="thumbs">${c.images.map(im=>`<img src="${im.url}" alt="Reference for ${esc(c.name)}">`).join("")}</div><button class="btn btn-ghost remove" data-remove-char="${c.id}">Remove character</button>`;root.append(el);});root.querySelectorAll("[data-remove-char]").forEach(b=>b.onclick=()=>{state.characters=state.characters.filter(c=>c.id!==b.dataset.removeChar);state.scenes.forEach(s=>s.characters=s.characters.filter(id=>id!==b.dataset.removeChar));renderCharacters();renderScenes();save();});}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
$("addSceneBtn").onclick=()=>{state.scenes.push({id:crypto.randomUUID(),title:`Scene ${state.scenes.length+1}`,duration:8,time:0,location:"",action:"",dialogue:"",camera:"Cinematic medium shot",visual:"",characters:[],musicCue:""});renderScenes();save();};
function renderScenes(){const root=$("sceneList");root.innerHTML="";root.classList.toggle("empty-state",!state.scenes.length);if(!state.scenes.length){root.textContent="Build a story outline or add a scene to begin.";return;}
 state.scenes.forEach((s,i)=>{const el=document.createElement("article");el.className="scene-card";el.draggable=true;el.dataset.sceneId=s.id;const checks=state.characters.map(c=>`<label><input type="checkbox" data-char="${c.id}" ${s.characters.includes(c.id)?"checked":""}>${esc(c.name)}</label>`).join("");el.innerHTML=`<div class="scene-top"><div><h3>${i+1}. ${esc(s.title)}</h3><span class="muted small">Scene ID: ${s.id.slice(0,8)}</span></div><button class="btn btn-ghost remove" data-delete="${s.id}">Delete</button></div><div class="character-checks">${checks||'<span class="muted small">Add characters in Character Studio to assign them here.</span>'}</div><div class="scene-fields"><label>Scene title<input data-field="title" value="${esc(s.title)}"></label><label>Duration (seconds)<input type="number" min="1" data-field="duration" value="${Number(s.duration)||8}"></label><label>Location<input data-field="location" value="${esc(s.location)}"></label><label>Music cue / song section<input data-field="musicCue" value="${esc(s.musicCue)}"></label><label class="wide">Action / what happens<textarea data-field="action" rows="3">${esc(s.action)}</textarea></label><label class="wide">Dialogue<textarea data-field="dialogue" rows="2">${esc(s.dialogue)}</textarea></label><label class="wide">Lyrics cue<input data-field="lyricCue" value="${esc(s.lyricCue||"")}"></label><label class="wide">Camera direction<input data-field="camera" value="${esc(s.camera)}"></label><label class="wide">Visual prompt<textarea data-field="visual" rows="3" placeholder="Describe lighting, composition, mood, environment, character blocking...">${esc(s.visual)}</textarea></label></div><div class="scene-actions"><button class="btn btn-ghost" data-prompt="${s.id}">Build video prompt</button><button class="btn btn-primary" data-generate="${s.id}">Generate with own AI engine</button><button class="btn btn-ghost" data-up="${s.id}">Move ↑</button><button class="btn btn-ghost" data-down="${s.id}">Move ↓</button></div><p class="note" data-prompt-preview="${s.id}">${s.generatedPrompt?esc(s.generatedPrompt):"Prompt preview appears here."}</p><div class="generated-result" data-gen-result="${s.id}">${s.ownVideoUrl?`<video controls playsinline src="${esc(s.ownVideoUrl)}"></video><a href="${esc(s.ownVideoUrl)}" target="_blank" rel="noopener">Open generated clip</a>`:""}</div>`;root.append(el);
 el.querySelectorAll("[data-field]").forEach(inp=>inp.addEventListener("input",()=>{const key=inp.dataset.field;s[key]=key==="duration"?Math.max(1,Number(inp.value)||1):inp.value;save();}));
 el.querySelectorAll("[data-char]").forEach(inp=>inp.onchange=()=>{if(inp.checked&&!s.characters.includes(inp.dataset.char))s.characters.push(inp.dataset.char);if(!inp.checked)s.characters=s.characters.filter(id=>id!==inp.dataset.char);save();});
 el.querySelector("[data-delete]").onclick=()=>{state.scenes=state.scenes.filter(x=>x.id!==s.id);renderScenes();save();};
 el.querySelector("[data-prompt]").onclick=()=>{const prompt=makeScenePrompt(s);const preview=el.querySelector("[data-prompt-preview]");preview.textContent=prompt;s.generatedPrompt=prompt;save();};
 el.querySelector("[data-generate]").onclick=()=>generateOwnScene(s,el);
 el.querySelector("[data-up]").onclick=()=>moveScene(i,-1);el.querySelector("[data-down]").onclick=()=>moveScene(i,1);
 });
}
function makeScenePrompt(s){
 const names=s.characters.map(id=>state.characters.find(c=>c.id===id)).filter(Boolean).map(c=>`${c.name} (${c.role||"character"}): ${c.notes}`).join("; ");
 return `Cinematic music-video shot. Scene: ${s.title}. Location: ${s.location}. Characters and continuity: ${names||"No assigned character"}. Action: ${s.action}. Dialogue/lyric cue: ${s.dialogue}. Camera: ${s.camera}. Visual direction: ${s.visual}. Music cue: ${s.musicCue}. Lyrics cue: ${s.lyricCue||""}. Preserve each referenced character's identity, facial features, hairstyle and costume. Keep all assigned characters visible and correctly positioned. Consistent cinematic lighting, realistic human movement, coherent screen direction, polished cinematic color grading.`;
}
function workerBase(){return ($("workerUrl").value||"").trim().replace(/\/$/,"");}
async function uploadOwnReferences(base, scene){
 const refs=[];const assigned=(scene.characters||[]).map(id=>state.characters.find(c=>c.id===id)).filter(Boolean);
 for(let i=0;i<assigned.length&&refs.length<6;i++){
  const ch=assigned[i], image=(ch.images||[]).find(x=>x.blob);if(!image)continue;
  const form=new FormData();form.append("file",image.blob,image.name||`${ch.name}.jpg`);
  const response=await fetch(`${base}/api/assets`,{method:"POST",headers:apiHeaders(),body:form});const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||`Could not upload ${ch.name}'s reference photo.`);
  refs.push({id:ch.id,name:ch.name,role:ch.role,notes:ch.notes,url:data.url});
 }
 return refs;
}
async function generateOwnScene(scene, card){
 const base=workerBase(),status=card.querySelector(`[data-gen-result="${scene.id}"]`),button=card.querySelector(`[data-generate="${scene.id}"]`);
 if(!base){alert("Enter your MusicSync API Worker URL in Export first.");return;}
 const prompt=scene.generatedPrompt||makeScenePrompt(scene);scene.generatedPrompt=prompt;button.disabled=true;status.innerHTML='<p class="note">Preparing your scene…</p>';
 try{
  const references=await uploadOwnReferences(base,scene);
  const response=await fetch(`${base}/api/generate`,{method:"POST",headers:apiHeaders({"Content-Type":"application/json"}),body:JSON.stringify({prompt,duration:Math.max(2,Math.min(20,Math.round(Number(scene.duration)||5))),aspect_ratio:$("aspect").value||"16:9",resolution:$("resolution").value||"1080p",references,scene:{title:scene.title,location:scene.location,action:scene.action,musicCue:scene.musicCue}})});
  const created=await response.json().catch(()=>({}));if(!response.ok)throw new Error(created.error||"Open-model video service is not configured yet.");
  scene.ownTaskId=created.taskId;save();status.innerHTML=`<p class="note">Open-source model job submitted: ${esc(created.taskId)}. Checking status…</p>`;
  for(let i=0;i<40;i++){
   await new Promise(r=>setTimeout(r,8000));const check=await fetch(`${base}/api/tasks/${encodeURIComponent(created.taskId)}`);const task=await check.json().catch(()=>({}));
   if(!check.ok)throw new Error(task.error||"Could not check model task.");
   if((task.status==="succeeded"||task.status==="completed")&&task.videoUrl){scene.ownVideoUrl=task.videoUrl;save();status.innerHTML=`<video controls playsinline src="${esc(task.videoUrl)}"></video><a href="${esc(task.videoUrl)}" target="_blank" rel="noopener">Open / save generated clip</a><p class="note">Open-source video ready.</p>`;return;}
   if(task.status==="failed"||task.status==="error")throw new Error(task.error||task.message||"Model generation failed.");
   status.innerHTML=`<p class="note">Model status: ${esc(task.status||"processing")}…</p>`;
  }
  status.innerHTML=`<p class="note">Still processing. Task ID: ${esc(created.taskId)}. You can check it again later.</p>`;
 }catch(error){status.innerHTML=`<p class="note warning">${esc(error.message||"Generation failed")}</p>`;}
 finally{button.disabled=false;save();}
}

function moveScene(i,dir){const j=i+dir;if(j<0||j>=state.scenes.length)return;[state.scenes[i],state.scenes[j]]=[state.scenes[j],state.scenes[i]];renderScenes();save();}
function project(){state.story=storyValues();return {app:"MusicSync AI",version:"0.5.0",createdAt:new Date().toISOString(),music:{fileName:state.audioName,durationSeconds:state.duration,estimatedBpm:state.bpm,energy:state.energy,beatPeaks:state.peaks},story:state.story,characters:state.characters.map(c=>({id:c.id,name:c.name,role:c.role,notes:c.notes,referenceFiles:c.images.map(i=>i.name)})),scenes:state.scenes,export:{aspect:$("aspect").value,resolution:$("resolution").value,fps:Number($("fps").value),container:$("container").value}};}
function download(name,data,type="application/json"){const blob=new Blob([data],{type});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
$("exportProjectBtn").onclick=()=>download("musicsync-project.json",JSON.stringify(project(),null,2));
$("downloadStoryboardBtn").onclick=()=>download("musicsync-storyboard.json",JSON.stringify(project(),null,2));

// Real-time local renderer: scene cards + song audio, exported as WebM when supported.
let renderRAF=null, renderRecorder=null, renderChunks=[], renderStopRequested=false;
const canvas=$("renderCanvas"), ctx=canvas.getContext("2d");
function fitRenderCanvas(){const ratio=$("aspect").value;canvas.width=ratio==="9:16"?1080:ratio==="1:1"?1080:1920;canvas.height=ratio==="9:16"?1920:ratio==="1:1"?1080:1080;}
function drawFrame(time, scene, audioLevel=0){
 const w=canvas.width,h=canvas.height;const grad=ctx.createLinearGradient(0,0,w,h);grad.addColorStop(0,`hsl(${225+audioLevel*35}, 42%, ${10+audioLevel*10}%)`);grad.addColorStop(1,`hsl(${275+audioLevel*20}, 48%, ${18+audioLevel*12}%)`);ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
 // Soft moving light forms
 for(let k=0;k<4;k++){const x=(w*(.18+k*.23)+Math.sin(time*.00035+k)*w*.08);const y=h*(.25+k*.13);const r=Math.min(w,h)*(.12+audioLevel*.07);const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(160,180,255,${.12+audioLevel*.12})`);g.addColorStop(1,"rgba(80,90,180,0)");ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
 ctx.fillStyle="rgba(0,0,0,.25)";ctx.fillRect(0,h*.66,w,h*.34);
 const assigned=(scene?.characters||[]).map(id=>state.characters.find(c=>c.id===id)).filter(Boolean);const pics=assigned.flatMap(c=>c.images||[]).filter(im=>im.url);
 if(pics.length){const im=new Image();im.src=pics[0].url;if(im.complete&&im.naturalWidth){const boxH=h*.48,boxW=Math.min(w*.34,boxH*.8),scale=Math.min(boxW/im.width,boxH/im.height),dw=im.width*scale,dh=im.height*scale;ctx.globalAlpha=.92;ctx.drawImage(im,w*.5-dw/2,h*.16,dw,dh);ctx.globalAlpha=1;}}
 ctx.textAlign="center";ctx.fillStyle="rgba(255,255,255,.72)";ctx.font=`600 ${Math.max(18,Math.round(w*.018))}px system-ui`;ctx.fillText(`MUSICSYNC  •  ${scene?.musicCue||"MUSIC VIDEO"}`,w/2,h*.76);
 ctx.fillStyle="#fff";ctx.font=`700 ${Math.max(32,Math.round(w*.045))}px system-ui`;wrapText(scene?.title||"Your Music Video",w/2,h*.83,w*.82,Math.max(40,Math.round(w*.055)));
 ctx.fillStyle="rgba(255,255,255,.82)";ctx.font=`${Math.max(18,Math.round(w*.022))}px system-ui`;wrapText(scene?.lyricCue||scene?.action||"",w/2,h*.91,w*.8,Math.max(28,Math.round(w*.03)));
 ctx.fillStyle="rgba(255,255,255,.35)";ctx.fillRect(w*.08,h*.965,w*.84,Math.max(3,h*.004));ctx.fillStyle="#fff";ctx.fillRect(w*.08,h*.965,w*.84*Math.min(1,time/Math.max(1,(state.duration||1)*1000)),Math.max(3,h*.004));
}
function wrapText(text,x,y,maxWidth,lineHeight){const words=String(text||"").split(/\s+/);let line="",lines=[];for(const word of words){const test=line?line+" "+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;}if(line)lines.push(line);lines.slice(0,3).forEach((l,i)=>ctx.fillText(l,x,y+i*lineHeight));}
function sceneAt(seconds){if(!state.scenes.length)return null;let cursor=0;for(const s of state.scenes){const d=Math.max(1,Number(s.duration)||8);if(seconds<cursor+d)return s;cursor+=d;}return state.scenes[state.scenes.length-1];}
function audioEnergyAt(seconds){const p=state.peaks||[];return p.some(t=>Math.abs(t-seconds)<.12)?1:.12;}
function renderPreview(){const s=sceneAt(0);drawFrame(0,s,0);}
$("renderVideoBtn").onclick=async()=>{
 if(!state.audioBlob||!state.scenes.length){alert("Upload a song and create at least one scene first.");return;}
 if(!window.MediaRecorder||!canvas.captureStream){alert("This browser does not support local video recording. Try Chrome on Android.");return;}
 const audio=$("audioPlayer");if(!audio.src){audio.src=URL.createObjectURL(state.audioBlob);}
 fitRenderCanvas();audio.pause();audio.currentTime=0;
 const canvasStream=canvas.captureStream(Number($("fps").value)||24);let combined=new MediaStream([...canvasStream.getVideoTracks()]);let audioStream=null;
 try{audioStream=audio.captureStream?audio.captureStream():audio.mozCaptureStream();audioStream.getAudioTracks().forEach(t=>combined.addTrack(t));}catch(e){alert("Audio capture is not supported in this browser. Try Chrome.");return;}
 const mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));if(!mime){alert("WebM encoding is unavailable in this browser.");return;}
 renderChunks=[];renderStopRequested=false;renderRecorder=new MediaRecorder(combined,{mimeType:mime,videoBitsPerSecond:6000000});renderRecorder.ondataavailable=e=>{if(e.data.size)renderChunks.push(e.data);};renderRecorder.onstop=()=>{const blob=new Blob(renderChunks,{type:mime});const url=URL.createObjectURL(blob);const link=$("renderDownload");if(link.dataset.url)URL.revokeObjectURL(link.dataset.url);link.href=url;link.dataset.url=url;link.classList.remove("hidden");link.textContent=`Download video (${(blob.size/1048576).toFixed(1)} MB)`;$("videoRenderStatus").textContent="Render finished. Download your WebM video below.";$("renderVideoBtn").disabled=false;$("stopRenderBtn").disabled=true;combined.getTracks().forEach(t=>t.stop());};
 $("renderVideoBtn").disabled=true;$("stopRenderBtn").disabled=false;$("renderDownload").classList.add("hidden");$("videoRenderStatus").textContent="Rendering in real time… keep this tab open.";
 let start=performance.now();const draw=now=>{const elapsed=(now-start)/1000;const scene=sceneAt(elapsed);drawFrame(elapsed*1000,scene,audioEnergyAt(elapsed));if(!audio.paused&&!audio.ended&&!renderStopRequested)renderRAF=requestAnimationFrame(draw);else if(audio.ended||renderStopRequested){cancelAnimationFrame(renderRAF);if(renderRecorder?.state!=="inactive")renderRecorder.stop();}};
 renderRecorder.start(1000);audio.onended=()=>{if(renderRecorder?.state!=="inactive")renderRecorder.stop();};audio.play().then(()=>{renderRAF=requestAnimationFrame(draw);}).catch(()=>{renderRecorder.stop();alert("Tap play permission and try again.");});
};
$("stopRenderBtn").onclick=()=>{renderStopRequested=true;$("audioPlayer").pause();if(renderRecorder?.state!=="inactive")renderRecorder.stop();};

const savedWorkerUrl=localStorage.getItem("musicsync-worker-url")||"";
$("workerUrl").value=savedWorkerUrl;
$("appToken").value=localStorage.getItem("musicsync-api-token")||"";
$("appToken").addEventListener("change",()=>localStorage.setItem("musicsync-api-token",$("appToken").value.trim()));
$("workerUrl").addEventListener("change",()=>localStorage.setItem("musicsync-worker-url",workerBase()));
$("testApiBtn").onclick=async()=>{
 const base=workerBase(),out=$("apiConnectionStatus");if(!base){out.textContent="Enter your Worker URL first.";return;}
 localStorage.setItem("musicsync-worker-url",base);out.textContent="Checking own API…";
 try{const r=await fetch(`${base}/api/health`);const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"API unavailable");out.textContent=`Connected · own API ready · story engine ${d.storyEngine} · open video engine ${d.videoEngineConfigured?"configured":"not configured"} · R2 ${d.referenceStorageConfigured?"ready":"not configured"}`;}
 catch(e){out.textContent=e.message||"Connection failed.";}
};

function updateRenderSummary(){const r=$("resolution").value,a=$("aspect").value,f=$("fps").value;const dims=r==="4K"?(a==="9:16"?"2160 × 3840":a==="1:1"?"2160 × 2160":"3840 × 2160"):r==="2K"?(a==="9:16"?"1440 × 2560":a==="1:1"?"1440 × 1440":"2560 × 1440"):(a==="9:16"?"1080 × 1920":a==="1:1"?"1080 × 1080":"1920 × 1080");$("renderSummary").innerHTML=`<strong>${r} target · ${dims}</strong><p class="muted">${a} · ${f} FPS · ${esc($("container").value)}</p>`;}
["aspect","resolution","fps","container"].forEach(id=>$(id).addEventListener("change",updateRenderSummary));
$("prepareBtn").onclick=()=>{const p=project();const missing=[];if(!p.music.fileName)missing.push("No music file uploaded");if(!p.scenes.length)missing.push("No scenes created");const out={status:"PACKAGE_READY_NOT_RENDERED",checks:missing.length?missing:["Storyboard and export settings are ready"],target:p.export,sceneCount:p.scenes.length,provider:"MusicSync Own API / open-source adapter",nextStep:"Deploy the free Worker. Local render and story tools work without a GPU. Configure an optional self-hosted open-source inference adapter for AI footage.",project:p};$("renderOutput").textContent=JSON.stringify(out,null,2);$("renderOutput").classList.remove("hidden");download("musicsync-render-package.json",JSON.stringify(out,null,2));};
updateRenderSummary();renderPreview();
(async()=>{
 try{
  const saved=await dbGet("project") || JSON.parse(localStorage.getItem("musicsync-project")||"null");
  if(saved){
   state.story=saved.story||{};state.audioName=saved.audioName||"";state.audioBlob=saved.audioBlob||null;state.duration=saved.duration||0;state.bpm=saved.bpm||null;state.energy=saved.energy||null;state.peaks=saved.peaks||[];state.scenes=saved.scenes||[];
   state.characters=(saved.characters||[]).map(c=>({...c,images:(c.images||[]).filter(im=>im.blob).map(im=>({name:im.name,blob:im.blob,url:URL.createObjectURL(im.blob)}))}));
   $("storyTitle").value=state.story.title||"";$("genre").value=state.story.genre||"Romance";$("storyText").value=state.story.plot||"";$("lyricsText").value=state.story.lyrics||"";$("mood").value=state.story.mood||"Let the music analysis guide me";$("ending").value=state.story.ending||"Emotional twist";
   if(state.audioBlob){audioUrl=URL.createObjectURL(state.audioBlob);$("audioPlayer").src=audioUrl;$("audioName").textContent=state.audioName;$("audioInfo").textContent="Restored from local project";$("audioCard").classList.remove("hidden");}$("durationMetric").textContent=fmtTime(state.duration);$("bpmMetric").textContent=state.bpm?state.bpm+" BPM":"—";$("energyMetric").textContent=state.energy||"—";$("peaksMetric").textContent=state.peaks.length||"—";
   renderCharacters();renderScenes();$("saveStatus").textContent="Restored project from this browser";
  }
 }catch(e){$("saveStatus").textContent="Could not restore saved project";}
})();