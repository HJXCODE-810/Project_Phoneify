# Vercel Frontend Deployment Guide

After renaming the Render backend, copy its exact URL from the Render dashboard. The examples below use `https://your-phoneify-service.onrender.com` as a placeholder.

Set `VITE_API_BASE` (or `VITE_API_URL`) to the HTTPS Render origin for each Vercel production/preview environment before building. The Vite development server alone honors `VITE_API_LOCAL_URL` and the localhost default; a built application without a valid API origin rejects requests instead of silently calling localhost. Rate-limit classification uses the resolved Axios API URL; no extra proxy or CDN is required.

## Optional Cloudflare for the API

Render already provides [Cloudflare-backed DDoS protection](https://render.com/docs/ddos-protection) automatically. Vercel's CDN serves frontend static assets. A separate Cloudflare account is useful if you want a custom API domain and control over WAF rules, rate limits, or cache rules. Keep the targeted application limits because legitimate-looking abuse of OTP and API operations can reach the backend.

If you decide to add Cloudflare, use a domain you control (the following domain is an example):

1. Add `api.example.com` under **Render > Backend service > Settings > Custom Domains**.
2. In your Cloudflare DNS zone, create a CNAME named `api` pointing to your Render service's assigned `onrender.com` hostname. Start with **DNS only**. Remove conflicting records for that API hostname, not unrelated domain records. Follow [Render's Cloudflare DNS instructions](https://render.com/docs/configure-cloudflare-dns).
3. Verify the domain in Render and wait for its TLS certificate to be issued. Verify HTTPS using the API's `/health` endpoint. Enable the Cloudflare proxy after verification and use Full (strict) TLS once the origin certificate is valid.
4. In Cloudflare, bypass cache for all API and health routes. Keep requests and responses containing authentication, KYC, order information, support messages, live inventory, and OTP uncached. Avoid challenges on authenticated machine-to-machine cron and ARIA requests.
5. Change the frontend Vercel `VITE_API_BASE` (or `VITE_API_URL`) and email-service Vercel `BACKEND_URL` to the new API origin. Review ARIA worker, integrations and any other consumers of the old origin. Preserve existing secrets. If the frontend domain is unchanged, its CORS origin remains unchanged.
6. Verify in staging that OTP, reads, writes, ID upload/preview, support streaming, cron and ARIA function through the new domain. Verify the client IP delivered to Express from different networks and ensure a forged forwarded header cannot bypass throttling. Do not enable additional trust-proxy hops without validating the actual topology.
7. After all clients have migrated, optionally disable the default Render subdomain in the service settings. Render documents that requests to it return 404 afterward. Review other possible direct-origin paths; disabling the hostname alone is not proof of exclusive traversal of your own WAF.
8. Watch Render metrics and `rate_limit_summary` for unexpected 429s, 5xx errors and latency, plus Cloudflare security events. Roll back DNS/proxy and client origins if connectivity or authentication fails (re-enable the Render subdomain first if disabled).

These steps are optional deployment guidance. No changes to hosted settings are needed for the current application rate-limit update. The supplied 429 summaries showed no rejected requests; investigate MongoDB write errors separately using sanitized request IDs, error categories and Atlas metrics in staging.


## Installable Phoneify app

The frontend includes a Web App Manifest (`public/manifest.webmanifest`), 192px/512px app icons, a maskable icon and a 180px Apple touch icon. Installed windows use standalone display with safe-area spacing. The footer links to `/install`, which offers the browser's install prompt when available and manual instructions for Android and iPhone/iPad. Browser and device support determines whether the install option appears.

`src/pwa.js` registers `/sw.js` only for production builds in a secure context (HTTPS, or a browser-trusted local origin). Vite development does not register the worker. To inspect a local production build, run `npm run build` then `npm run preview` from `frontend/`. On a phone accessing a computer's plain-HTTP LAN address, service-worker installation is usually unavailable; use the HTTPS deployment for device testing.

The worker caches only the generic offline page and public app icons. Navigations use the network and fall back to the reconnect page on network failure. It never caches account/order HTML, API responses, identity files, catalog responses or version checks, and never queues or replays mutations. Existing React views can still show their normal connection errors when connectivity drops. Authentication and all workflow actions require the backend connection.

The Vercel rewrite excludes `/sw.js`, `/manifest.webmanifest`, `/offline.html`, `/pwa/*` and `/version.json` so these files are served as files rather than React HTML. Worker and manifest headers require revalidation. Worker updates wait for open tabs to finish naturally; no worker-triggered forced reload was added. Only obsolete caches with the `phoneify-offline-` prefix are removed. If fallback files change, increment the cache version in `public/sw.js`.

Before claiming device installation is verified, check the deployed HTTPS site on Android Chrome and iOS Safari: install from `/install` or the browser menu, relaunch from the home screen, verify the icon and standalone layout, then disconnect and reload to see the reconnect page. Reconnect and verify normal browsing/login/order behavior. Do not submit real orders for this check. Deployment and physical-device installation have not been performed as part of the local implementation.

Now let's deploy your frontend to Vercel!

---

## Quick Deployment Steps

### Option 1: Deploy via Vercel Dashboard (Recommended)

1. **Go to Vercel Dashboard**
   - Visit: https://vercel.com/
   - Sign in with GitHub account

2. **Import Project**
   - Click **"Add New"** → **"Project"**
   - Select **"Import Git Repository"**
   - Choose your repository: `HJXCODE-810/Project_Phoneify`
   - Click **"Import"**

3. **Configure Project Settings**

   Connect the project to the repository's `main` branch. The checked-in `frontend/vercel.json` skips builds for other branches, including pull-request preview branches.
   
   **Framework Preset:** Vite (should auto-detect)
   
   **Root Directory:** `frontend` (Click "Edit" next to Root Directory)
   
   **Build & Development Settings:**
   - Build Command: `npm run build` (auto-filled)
   - Output Directory: `dist` (auto-filled)
   - Install Command: `npm install` (auto-filled)

4. **Add Environment Variable**
   
   Click **"Environment Variables"** section:
   - **Name:** `VITE_API_BASE`
   - **Value:** `https://your-phoneify-service.onrender.com` (replace with the exact Render URL)
   - Click **"Add"**

5. **Deploy**
   - Click **"Deploy"**
   - Wait 2-3 minutes for build to complete
   - Your app will be live at: `https://your-project-name.vercel.app`

---

## Option 2: Deploy via Vercel CLI

```powershell
# Install Vercel CLI globally
npm install -g vercel

# Navigate to frontend folder
cd frontend

# Login to Vercel
vercel login

# Deploy (will prompt for configuration)
vercel

# Follow prompts:
# - Set up and deploy? Yes
# - Which scope? Select your account
# - Link to existing project? No
# - What's your project's name? phoneify-frontend (or any name)
# - In which directory is your code located? ./
# - Want to override settings? Yes
# - Build Command? npm run build
# - Output Directory? dist
# - Development Command? npm run dev

# Deploy to production
vercel --prod
```

---

## Post-Deployment: Update Backend CORS

Once you get your Vercel URL (e.g., `https://phoneify-frontend.vercel.app`), update the backend CORS settings:

### Update backend/src/server.js:

```javascript
app.use(cors({
  origin: [
    'https://phoneify-frontend.vercel.app',  // Your actual Vercel URL
    'http://localhost:5173',
    'http://localhost:5174'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
```

Then commit and push to trigger Render redeployment:

```powershell
git add backend/src/server.js
git commit -m "Update CORS with Vercel frontend URL"
git push
```

---

## Verify Deployment

1. **Test Health Check:**
   - Open: `https://your-phoneify-service.onrender.com/health` (replace with the exact Render URL)
   - Should return: `{"status":"ok"}`

2. **Test Frontend:**
   - Visit your Vercel URL
   - Open browser console (F12)
   - Check for any API connection errors

3. **Test Login:**
   - Try logging in with your credentials
   - Check if OTP emails are being sent
   - Verify all features work

---

## Files Already Configured

✅ `frontend/.env.production` - Created with backend URL
✅ `frontend/vercel.json` - Configured with routing rules
✅ `.gitignore` - Set to exclude .env files

---

## Troubleshooting

### Build Fails
- Check Node version in Vercel settings (should be 18.x or higher)
- Verify all dependencies in `frontend/package.json`

### API Connection Errors
- Verify `VITE_API_BASE` environment variable in Vercel dashboard
- Check browser console for CORS errors
- Update backend CORS with your Vercel URL

### 404 on Page Refresh
- Already fixed with `vercel.json` configuration
- Vercel will redirect all routes to index.html

### Environment Variable Not Working
- Make sure variable name is exactly: `VITE_API_BASE`
- Redeploy after adding/changing environment variables
- Confirm the variable is set for the intended Vercel environment and trigger a fresh build

---

## Automatic Deployments

After initial setup, Vercel deploys commits from `main`. Builds from other branches, including pull requests, are skipped by `frontend/vercel.json`.

---

## Custom Domain (Optional)

1. Go to your project in Vercel
2. Click **"Settings"** → **"Domains"**
3. Add your custom domain
4. Follow DNS configuration instructions
5. Vercel automatically provisions SSL certificate

---

## URLs Summary

- **Backend:** `https://your-phoneify-service.onrender.com` (replace with the exact Render URL)
- **Frontend:** https://[your-project].vercel.app (you'll get this after deployment)
- **MongoDB:** MongoDB Atlas (already configured)

---

## Next Steps

1. ✅ Deploy frontend to Vercel (follow steps above)
2. 🔄 Update backend CORS with your Vercel URL
3. ✅ Test all features on production
4. 📱 Share your app with users!

---

Need help? Check:
- Vercel deployment logs
- Browser console for errors
- Render backend logs for API issues

Good luck! 🚀
