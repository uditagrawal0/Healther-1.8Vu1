# Deploying Healther IPD to Railway

This is the **5-minute path** from this repo to a public HTTPS demo URL on
[Railway](https://railway.app). I picked Railway over Render and Fly.io for
this pilot because:

| | Railway | Render free | Fly.io |
|---|---|---|---|
| Auto HTTPS subdomain | ✅ `*.up.railway.app` | ✅ `*.onrender.com` | ✅ `*.fly.dev` |
| Cold starts | None | 30–60s after 15min idle | None (paid tier) |
| Zero-config Node detection | ✅ | ✅ | ❌ Docker required |
| Time-to-first-deploy | ~2 min | ~5 min | ~10 min |
| Pilot price | $5/mo | $0 (but unworkable cold-starts) | ~$5/mo |

The 30-second cold start on Render free tier is a non-starter for a clinical
demo (a doctor asking "is the system on?" and waiting half a minute for the
login page is the worst possible first impression). $5/month on Railway
removes that risk entirely.

When the pilot is over and we move to a hospital-bound deployment with real
patient data, we re-evaluate against AWS Mumbai for data residency. For now,
Railway is the fastest correct answer.

---

## One-time setup

### 1. Create the Railway account

- Go to [railway.app](https://railway.app)
- Sign up with **GitHub** (it makes the next step trivial)
- Verify your email
- Add a payment method (you only get billed past the $5 trial credit)

### 2. New project from this repo

- Click **New Project** → **Deploy from GitHub repo**
- Authorise Railway on `agrawalbhaskar30-afk/Healther-1`
- Pick branch **`healther-1.8`**
- Railway auto-detects Node 22 from `.nvmrc` and `npm start` from `package.json`

### 3. Set environment variables

Railway → your project → **Variables** → paste the same values that are in your
local `.env`. The required ones are:

```
MEDPLUM_BASE_URL=https://api.medplum.com
MEDPLUM_CLIENT_ID=<from Medplum admin>
MEDPLUM_CLIENT_SECRET=<from Medplum admin>
HEALTHER_DEFAULT_PATIENT_ID=ramesh-kumar-sharma

OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
DEEPGRAM_API_KEY=...
DEEPGRAM_MODEL=nova-3
DEEPGRAM_LANGUAGE=multi
```

DO NOT paste them anywhere else. DO NOT commit `.env` to git (it's already in
`.gitignore`).

### 4. Generate a public domain

Railway → **Settings** → **Networking** → **Generate Domain**.

You'll get something like `healther-ipd-production.up.railway.app`. Open it.

If the bedside shell loads, you're done.

---

## What this gets you

- ✅ HTTPS automatically (the microphone now works on tablets).
- ✅ Auto-redeploy on every `git push` to `healther-1.8`.
- ✅ Logs visible in the Railway dashboard (server `console.log`s).
- ✅ Env vars editable without redeploy (the SDK clients re-read on next request).
- ✅ Health check at `/api/v1/health` (already implemented, no auth needed).

---

## What this does NOT yet give you

- ❌ Persistent file storage. Railway's container filesystem is ephemeral —
  the local session-store mirror at `prototypes/data/sessions/*.json` resets
  every redeploy. **This is fine for a demo** because Medplum is the source of
  truth; drafts in flight just get lost on redeploy. Phase 4.6 of
  [`IPD_1.8_PLAN.md`](./IPD_1.8_PLAN.md) ships an hourly S3 backup so this
  becomes a non-issue during a pilot.
- ❌ Auth wall. Anyone with the URL can see everything. Phase 1 of the 1.8
  plan adds this. Until that lands, **only share the URL with people you'd
  trust to see the demo data**.
- ❌ Custom domain. We can add `app.healther.io` later under Settings →
  Networking → Custom Domain (Cloudflare CNAME, free).
- ❌ India region. Railway's datacenters are US-east / EU. Once we move past
  pilot we either self-host Medplum on AWS Mumbai or migrate the whole
  deployment.

---

## Smoke-test the deployment

```bash
# Replace with your actual Railway URL
URL="https://your-app.up.railway.app"

# Health check (should be 200)
curl -fsS "$URL/api/v1/health" | jq

# Bedside shell (should be 200)
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" \
  "$URL/prototypes/02-bedside-tablet/index.html?patient=ramesh-kumar-sharma"

# Patient context (should be 200 with patient header)
curl -fsS "$URL/healther/v1/patient/ramesh-kumar-sharma/context" | jq '.header'
```

If all three return 200 and JSON, the deployment is healthy.

---

## Rolling back

Railway keeps every deploy. To roll back:

- Project dashboard → **Deployments**
- Find the last good one (each is tagged with the git SHA)
- Click **⋯ → Redeploy**

Takes ~30 seconds. While we're in 1.8 development this is your safety net.

---

## Troubleshooting

**Mic doesn't work on the deployed URL.**
Check that the URL is `https://`, not `http://`. Browsers refuse `getUserMedia`
on plain HTTP except on `localhost`.

**`/api/v1/health` shows OpenAI/Anthropic/Deepgram red.**
The env var is wrong or not set. Double-check the spelling — `OPENAI_API_KEY`,
not `OPEN_AI_KEY` etc.

**Medplum context returns 404 for the demo patient.**
Either Medplum credentials aren't set (you'll see "Local FHIR bundle only" in
the logs at startup) or the patient genuinely doesn't exist on your Medplum
project. The app falls back to local demo data so the bedside still works.

**The build fails with "Module not found".**
Make sure Railway is building from `healther-1.8`, not main. Settings →
Service → Source → Branch.

---

## Cost expectations during pilot

- **Railway:** $5/month base + ~$2-5/month for our usage (this is a small
  Express app, no DB on Railway). Budget $10/month.
- **OpenAI:** ~$20-50/month at pilot volume (a round is ~$0.05 of GPT-4o
  calls). Budget $100/month with the daily $25 alarm from Phase 4.5.
- **Anthropic:** $0 unless `SUMMARY_PROVIDER=anthropic`. Default is OpenAI.
- **Deepgram:** ~$30-60/month (Hindi/multi-language is more expensive than
  English-only). Budget $100/month with the daily $10 alarm.
- **Medplum:** Free up to 10K resources/month on the managed plan. We're
  nowhere near that for pilot.

Ballpark **₹15,000–25,000/month** for the entire stack during pilot.
