# MusicSync AI — Own API Hybrid (v5)

A mobile-first music-video studio with a **MusicSync-owned API** and a hybrid open-source video-engine adapter. This version removes Kling completely. The frontend can be hosted on GitHub Pages and the API can run on Cloudflare Workers' free tier.

## What works now

- Upload music and analyze duration, rough BPM, energy and audio peaks locally in the browser.
- Hybrid story form (your plot + lyrics + mood + genre + ending).
- Built-in `/api/story` endpoint creates an editable scene outline without a paid language-model API.
- Character cards, multiple local reference photos, multi-character scene assignment and editable scenes.
- Local project autosave in IndexedDB, JSON export and storyboard export.
- Own API health check, optional private API token, optional R2 reference-photo storage.
- Optional open-source video inference adapter interface (`/api/generate`, `/api/tasks/:id`). No Kling endpoint or key exists in this version.
- Browser-side beat-reactive WebM render with song audio, scene cards, titles and lyric cues.

## Important truth about free AI video

Cloudflare Workers' free hosting runs the API logic; it does **not** provide a GPU or run large text-to-video models. So the free deployment gives you the working own API, story engine, local audio analysis, local project tools and WebM renderer. Real generative video is deliberately disabled until you connect a separately hosted open-source inference server. That server needs suitable GPU resources; a free Worker alone cannot create cinematic AI footage. There is no app-created credit counter, but hosting/model providers can have usage limits.

The built-in story engine creates a structured scene outline from your story fields. It is not a large language model and does not claim to write a fully original screenplay autonomously.

## Android-only deployment

### A. Publish the website with GitHub Pages

1. Download and extract the ZIP.
2. Create a GitHub repository named `musicsync-ai`.
3. Upload the *contents* of this folder to the repository root. `index.html`, `app.js`, `styles.css`, and `worker/` should be visible at the top level.
4. Open repository **Settings → Pages**.
5. Select **Deploy from a branch**, branch `main`, folder `/(root)`, then Save.
6. Wait for GitHub Pages to show the public site URL.

### B. Deploy the own API on Cloudflare (free Worker)

1. Sign in to Cloudflare and open **Workers & Pages**.
2. Create a Worker named `musicsync-ai-api`.
3. Open **Edit code**. Replace its editor contents with the complete `worker/index.js` file from this ZIP, then Deploy.
4. Open Worker **Settings → Variables and Secrets**.
5. Add a plain-text variable `ALLOWED_ORIGIN` with your GitHub Pages *origin only*, e.g. `https://yourname.github.io` (do not add `/musicsync-ai/`).
6. Optional but recommended: add a Secret named `APP_API_TOKEN` with a long random password. In the website's Export tab, enter the same value in **Private API access token**. Never commit this token to GitHub.
7. Open `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/api/health`. It should return JSON with `ok: true` and `storyEngine: "built-in"`.
8. In the website's Export tab, paste the Worker URL and tap **Test own API**.

If you edit the Worker code in the Cloudflare dashboard, keep the same Worker name and deploy again after each change.

### C. Optional character-reference storage

The website keeps character photos locally by default. To send reference photos to an external model server, create an R2 bucket and bind it to the Worker as `ASSETS_BUCKET`. The bucket name in `wrangler.toml` is only an example; dashboard bindings are sufficient. Add an R2 lifecycle rule to delete temporary images. Without R2, `/api/assets` returns a clear configuration error and local rendering still works.

## Optional open-source video model adapter

To enable real AI video, configure these Worker settings:

- `OPEN_MODEL_API_URL` — HTTPS base URL of your own open-source inference adapter.
- `OPEN_MODEL_API_TOKEN` — optional Secret used as `Authorization: Bearer ...` when calling that adapter.

The adapter must implement this small HTTP contract:

### `POST {OPEN_MODEL_API_URL}/generate`

Request JSON:

```json
{
  "prompt": "cinematic scene prompt",
  "duration": 8,
  "aspect_ratio": "16:9",
  "resolution": "720p",
  "references": [],
  "scene": { "title": "Scene title" }
}
```

Return HTTP 200/202 JSON:

```json
{ "taskId": "job_123", "status": "queued" }
```

### `GET {OPEN_MODEL_API_URL}/tasks/{taskId}`

Return JSON while processing:

```json
{ "status": "processing" }
```

When finished:

```json
{ "status": "succeeded", "videoUrl": "https://your-storage.example/video.mp4" }
```

On failure:

```json
{ "status": "failed", "error": "Readable failure reason" }
```

The adapter may wrap ComfyUI or another open-source model, but it must handle the model-specific workflow, GPU execution, temporary file storage and public HTTPS result URL itself. Do not expose a private ComfyUI server directly to the public internet. Use authentication and restrict access.

## API routes

- `GET /api/health` — own API and optional model/R2 configuration status.
- `POST /api/story` — built-in hybrid story-to-scene outline.
- `POST /api/assets` — optional JPG/PNG/WebP upload to R2 (max 8 MB).
- `GET /assets/:key` — temporary R2 image retrieval.
- `POST /api/generate` — forwards a scene job to the configured open-source adapter; returns 503 until configured.
- `GET /api/tasks/:taskId` — polls the open-source adapter job.

## Known limitations

- AI video requires a separate GPU inference service. No model is secretly bundled or simulated.
- Browser renderer exports WebM, not native 4K MP4. Output quality and length depend on the phone/browser memory and MediaRecorder support.
- Beat/BPM estimates are approximate; they are not professional beat tracking or automatic lyric transcription.
- Character identity consistency depends on the selected open model and its workflow; it is not guaranteed.
- The project is saved in the current browser's IndexedDB. Clearing browser data can erase it; export JSON backups regularly.
- CORS origin checking is not authentication. If you set `APP_API_TOKEN`, keep it private. For a public production service, add proper user authentication, abuse protection and storage cleanup.
