# ARIA local development

ARIA is a customer-only, read-only voice assistant. Dial **1800** from the customer navigation. It uses a local LiveKit Agents worker, Groq speech and language models, and a LangGraph workflow for authorized order tools. The text options work without voice credentials. The admin **ARIA Evaluation** tab runs 34 synthetic tool-policy scenarios without calling a model or reading customer records.

Customer care instructions and short response examples load from [instructions.py](instructions.py) for every agent session. They cover verified facts, rupee amounts, order selection, privacy and unavailable actions. The [conversation scenarios](customer-care-scenarios.md) contain 16 synthetic conversations. See the [live evaluation](customer-care-evaluation.md) for model results and remaining issues. Prompt instructions guide speech. Backend authorization and usage limits remain enforced in code.

To repeat the live evaluation, confirm the Groq account is on Free and set
`ARIA_FREE_TIER_CONFIRMED=true` in the terminal. Run
`python aria-worker/evaluate_customer_care.py --run` with the worker environment.
The evaluation uses provider requests and replaces its results file. Check
remaining daily quota before repeating it.

## Before starting

### Temporary dependency security exception

Reviewed 2026-12-23: Pillow 13.0.0 is a transitive dependency of the LiveKit Groq/OpenAI plugins. [CVE-2026-137940](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) involves ImageMath integer arithmetic on images; ARIA does not use ImageMath or accept images. Customer room tokens allow microphone publication only, the worker subscribes to audio only, and session video input is explicitly disabled. No patched PyPI release was available at review time. CI temporarily waives only this CVE when Pillow 13.0.0 is installed, through 2027-01-14 UTC; all other findings still fail the audit. This is a mitigation, not a package fix. When Pillow 13.1.0 or a later verified patched release is published, require that version or newer and remove the exception. Do not add image/video processing while this exception remains active.

Confirm the LiveKit project is on **Build (Free)** and the Groq organization is on **Free**. Check their current limits and billing settings in each console. These are account settings that an API key cannot verify. Enabling ARIA is an explicit operator acknowledgement. Other applications using the same accounts can consume quota. The application cannot guarantee provider billing or enforce a provider-wide dollar cap.

Keep `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` and `GROQ_API_KEY` in the root local `.env` or server environment. Never put these in `VITE_` variables. The API also needs a separate random `ARIA_TOOL_TOKEN_SECRET` of at least 32 characters. The commands below generate it only for the backend terminal without printing it. Use a development database for testing. Do not paste secrets into chat.

## Start on Windows

Open three PowerShell terminals at the repository root. If dependencies are missing, run `npm install` at the root and `npm --prefix frontend install` first.

### 1. Backend

Confirm both free tiers before setting the two flags. Set `MONGODB_URI` in this terminal to your isolated development database if the root `.env` points elsewhere. The API writes only ARIA usage counters when starting a call.

```powershell
$env:NODE_ENV = 'development'
$env:PORT = '4000'
$env:ARIA_ENABLED = 'true'
$env:ARIA_FREE_TIER_CONFIRMED = 'true'
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$env:ARIA_TOOL_TOKEN_SECRET = [Convert]::ToBase64String($bytes)
$rng.Dispose()
node backend/src/server.js
```

### 2. Voice worker

Use Python 3.11 or 3.12. The first launch downloads the o200k_base tokenizer vocabulary for local token counting. The environment lives outside the repository.

```powershell
python -m venv "$env:LOCALAPPDATA\Phoneify\aria-venv"
$python = "$env:LOCALAPPDATA\Phoneify\aria-venv\Scripts\python.exe"
& $python -m pip install --upgrade pip
& $python -m pip install -r aria-worker/requirements.txt
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:ARIA_ENABLED = 'true'
$env:ARIA_FREE_TIER_CONFIRMED = 'true'
$env:ARIA_BACKEND_URL = 'http://localhost:4000'
& $python aria-worker/agent.py download-files
& $python aria-worker/agent.py dev
```

The worker reads the root `.env` without overriding terminal variables. `ARIA_BACKEND_URL` must be the backend origin. HTTP is allowed only for loopback addresses.

### 3. Frontend

```powershell
$env:VITE_API_LOCAL_URL = 'http://localhost:4000'
npm --prefix frontend run dev
```

Open the local Vite URL, sign in as a customer, select **ARIA 1800**, and call. Allow microphone access. Ask for your latest order, then ask about a trade-in valuation. Try the text options if voice is unavailable. Calls stop no later than 120 seconds after reservation. Ending a call releases the room. If the worker is unreachable, the pending reservation expires after 80 seconds.

To test the device link, open **Admin → Phone Lifecycle** after completing a trade-in and recording its QC pass. Choose **Add linked resale unit** and submit the inventory form. Refresh the lifecycle to see the linked unit.

## Limits and privacy

- LiveKit uses the local `v1-mini` turn detector. Groq uses Whisper Large V3 Turbo, GPT-OSS 20B with low reasoning, and Orpheus English. No paid fallback is configured.
- Phoneify permits one active call and ten starts per UTC day across all customers. Daily credit is charged when the worker connects and starts the session. The two-minute call window includes connection time. Per-call gates cap transcribed audio at 60 seconds and five requests, language requests at five and 6,800 estimated tokens including output and formatting reserves with 128 output tokens each, and speech at four requests and 300 UTF-8 bytes total. Across calls, a rolling minute permits ten requests per model, 7,600 estimated language tokens and 1,100 speech input bytes. A limit or provider error can end the session early. Provider quotas can differ and are shared with other clients.
- Voice audio and conversation content are processed by LiveKit and Groq. Recording is disabled in the agent. Avoid sharing OTPs, passwords, identity numbers or addresses. The agent cannot modify orders. Inspection details remain hidden until the admin shares an offer.
- The evaluation checks deterministic tool behavior, including ownership and valuation rules. It does not measure speech recognition or model answer quality and does not automatically generate or deploy code.

## Verification

```powershell
npm test
npm --prefix frontend run build
& $python -B -m unittest discover -s aria-worker/tests -v
```

No Render settings or deployments are changed by this setup. A production rollout needs a separately hosted, always-running voice worker and a review of quotas, privacy and operational limits.

## Optional Render Free web service for testing

Create a separate **Web Service** for ARIA with the **Free** compute plan. Render can spin it down after 15 minutes without inbound traffic, and waking it can take about a minute. Free instances share the workspace's monthly hours and can be suspended. Use an always-running service for reliable production voice. See [Render's free instance limits](https://render.com/docs/free).

Use the repository root and Python runtime. Set `PYTHON_VERSION` to a supported Python 3.11 or 3.12 patch version. Use these commands.

```text
Build: pip install -r aria-worker/requirements.txt && python aria-worker/agent.py download-files
Start: python aria-worker/agent.py start
Health check path: /
```

Set `ARIA_ENABLED=true`, `ARIA_FREE_TIER_CONFIRMED=true`, `PYTHONDONTWRITEBYTECODE=1`, `TIKTOKEN_CACHE_DIR=.cache/tiktoken`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `GROQ_API_KEY` and `ARIA_BACKEND_URL` on the ARIA service. `ARIA_BACKEND_URL` must be the HTTPS origin of the Phoneify API. The worker binds to Render's `PORT` automatically. The tokenizer cache is built in the repository directory so it is available at startup.

On the **Phoneify API** service, keep the existing ARIA variables and add `ARIA_WORKER_HEALTH_URL` with the ARIA service's exact HTTPS `onrender.com` root URL, such as `https://phoneify-aria.onrender.com/`. Keep `ARIA_TOOL_TOKEN_SECRET` on the API. Do not put provider keys in frontend variables.

When a customer dials, the API requests the health endpoint and waits up to 80 seconds for LiveKit registration before reserving a call. Concurrent requests share the wake-up check within each API instance. If readiness fails, the customer can retry or use text options. Leave `ARIA_WORKER_HEALTH_URL` unset for an always-running background worker. The LiveKit SDK also exposes `/worker` metadata such as agent name, SDK version and active job count on this public web service. Review that exposure before using this setup beyond testing.

The worker targets one prewarmed job process to reduce call startup delays. This increases memory use. If Render reports an out-of-memory restart, check the instance's memory usage before retrying. The two-minute call limit still includes startup time.
