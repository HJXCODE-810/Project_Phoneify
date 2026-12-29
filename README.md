# 📱 Phoneify - Phone Trading Marketplace

> A full-stack web application for buying, selling, and trading pre-owned iPhones with seamless delivery and pickup services.

## 🌟 Overview

Phoneify is a comprehensive phone marketplace platform that connects buyers, sellers, and executives for smooth trading of pre-owned iPhones. Built with React, Node.js, and MongoDB, it features secure authentication, order management, and automated email notifications.

Explore the [synthetic project demo](https://phoneify.vercel.app/project-demo).

**Project URL noted in deployment documentation:**
- Frontend: https://phoneify.vercel.app
- Backend API: Set `VITE_API_BASE` in frontend Vercel and `BACKEND_URL` in email-service Vercel to the backend URL shown by Render.

---

## 🚀 Features

For the optional customer voice desk and synthetic tool evaluations, see [ARIA local development](aria-worker/README.md).
The [recorded model samples](aria-worker/customer-care-evaluation.md) document response quality and known limitations.

### 👥 User Roles

**Customer:**
- Browse available iPhones
- Purchase phones with delivery
- Trade-in old devices for instant quotes
- Track order status in real-time
- OTP-based secure login by email

**Executive:**
- View assigned tasks (pickups/deliveries)
- Update task status
- Access customer contact details
- Manage pickup and delivery schedules

**Admin:**
- Manage phone inventory
- Link completed, QC-passed trade-ins to matching resale units
- Assign executives to orders
- Monitor all orders and tasks
- View business analytics
- Enable/disable daily email summaries

### 🔑 Core Functionality

- **OTP Authentication**: Email login with a 6-digit OTP (5-minute expiry). Phone OTP is disabled until an SMS provider is configured.
- **Buy Phones**: Browse and purchase pre-owned iPhones, search by model and price range, and see stock availability without exact unit counts.
- **Trade-In**: Get instant quotes based on device condition
- **Order Tracking**: Real-time status updates
- **Executive Assignment**: Automated task allocation
- **Email Notifications**: Order confirmations, status updates, daily summaries
- **Session Management**: A 30-minute client-side idle timeout with cross-tab activity tracking and a warning at 28 minutes. JWTs have a separate configurable lifetime.
- **ARIA**: Optional customer-only voice and text support for read-only order status and recorded trade-in valuations. Voice requires LiveKit and Groq configuration and is subject to usage limits.
- **Responsive Design**: Mobile-first UI with Tailwind CSS

---

## 🛠️ Tech Stack

### Frontend
- **Framework**: React 18.3.1 + Vite 7.3.0
- **Styling**: Tailwind CSS 3.4.17
- **HTTP Client**: Axios 1.7.9
- **Routing**: React Router DOM 7.1.1
- **State Management**: React Hooks
- **Deployment**: Vercel

### Backend
- **Runtime**: Node.js
- **Framework**: Express.js 5.2.1
- **Database**: MongoDB Atlas (Cloud)
- **Authentication**: JWT (JSON Web Tokens)
- **Email Service**: Dual-layer (Vercel microservice + SMTP)
- **Scheduling**: Vercel Cron triggers the Render daily-summary job
- **Deployment**: Render (free tier)

### Database Schema
- **Users**: Customer, Executive, Admin roles
- **Phones**: Model, storage, condition, price, availability
- **Orders**: Purchase & trade-in orders
- **Tasks**: Pickup & delivery assignments
- **OTPs**: Temporary login codes

### File Storage

- Customer ID documents use private Supabase Storage; metadata is stored through Prisma/Postgres and linked to MongoDB users.
- Admin images for both the customer Buy inventory and Sell device catalog upload to Cloudinary through authenticated backend routes. The Buy page reads the image URL from the MongoDB phone record. Keep Cloudinary credentials in Render's backend settings; never expose them through Vite variables or commit populated environment files. Customer ID documents remain in private Supabase Storage.

---

## 📂 Project Structure

```
Project_Phoneify/
├── frontend/                 # React frontend
│   ├── src/
│   │   ├── api/             # API client & endpoints
│   │   ├── components/      # Reusable components
│   │   ├── pages/           # Route pages
│   │   ├── hooks/           # Custom hooks (idle timeout)
│   │   └── App.jsx          # Main app component
│   ├── index.html
│   └── package.json
│
├── backend/                 # Express backend
│   ├── src/
│   │   ├── config/          # Database configuration
│   │   ├── controllers/     # Route controllers
│   │   ├── middlewares/     # Auth & error handling
│   │   ├── models/          # MongoDB schemas
│   │   ├── routes/          # API routes
│   │   ├── services/        # Email & business logic
│   │   └── server.js        # Entry point
│   ├── scripts/             # Utility scripts
│   └── postman/             # API collection
│
├── email-service/           # Vercel email microservice
│   └── api/
│       └── send-email.js    # Serverless email function
│
├── render.yaml              # Render deployment config
└── README.md                # This file
```

---

## ⚙️ Installation & Setup

### Prerequisites
- Node.js satisfying Vite's `^20.19.0 || >=22.12.0` engine range, and npm
- MongoDB Atlas account
- Gmail account (for SMTP)

### 1. Clone Repository
```bash
git clone <repository-url>
cd <repository-name>
```

### 2. Backend Setup
```bash
npm install
```

For local backend development, create the repository-root `.env` using the names in `backend/.env.example`. Keep the populated file untracked:
```env
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/phoneify
JWT_SECRET=your-secret-key
JWT_EXPIRES_IN=1d
PORT=4000

# Email Service (Primary)
EMAIL_SERVICE_URL=<URL>
EMAIL_SERVICE_SECRET=<set-in-render-and-email-service-vercel>

# SMTP (Fallback)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
EMAIL_FROM=no-reply@phoneify.com

# Admin
ADMIN_NOTIFICATION_EMAIL=admin@example.com

# Supabase private storage + Postgres metadata for ID documents
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<set-in-render>
SUPABASE_STORAGE_BUCKET=ids
DATABASE_URL=<set-in-render>
CLOUDINARY_URL=<set-in-render>

# Must match the email-service Vercel project setting
BACKEND_CRON_SECRET=<set-in-render-and-email-service-vercel>
```

**Start backend:**
```bash
node backend/src/server.js
# Backend runs on http://localhost:4000
```

### 3. Frontend Setup
```bash
cd frontend
npm install
```

Create `frontend/.env`:
```env
# Used by production builds (and Vercel)
VITE_API_BASE=https://your-phoneify-service.onrender.com

# Local override that Vite will automatically prefer while `npm run dev` is running
VITE_API_LOCAL_URL=http://localhost:4000

# Optional alias if you prefer the newer name
# VITE_API_URL=https://your-phoneify-service.onrender.com
```

**Start frontend:**
```bash
npm run dev
# Frontend runs on http://localhost:5173
```

### 4. Email Service Setup (Optional)
From the repository root, deploy the email microservice to Vercel for production:
```bash
cd email-service
vercel --prod
```

Set the email-service variables in Vercel project settings and backend variables in Render. Do not commit populated `.env` files. See [email-service/README.md](email-service/README.md) for the variable names and secret boundaries.
See [DEPLOYMENT_ENVIRONMENT.md](DEPLOYMENT_ENVIRONMENT.md) for the full service-by-service environment map and main-branch deployment policy.

---

## 🔐 Environment Variables

### Backend (Render)
```env
MONGODB_URI=<your-mongodb-uri>
JWT_SECRET=<random-secret>
JWT_EXPIRES_IN=1d
PORT=4000
EMAIL_SERVICE_URL=https://gsdelhi-es.vercel.app/api/send-email
EMAIL_SERVICE_SECRET=***
ADMIN_NOTIFICATION_EMAIL=admin@example.com
```

### Frontend (Vercel)
```env
VITE_API_BASE=https://your-phoneify-service.onrender.com
VITE_SUPPORT_EMAIL=<optional-public-contact>
VITE_SUPPORT_PHONE=<optional-public-contact>
# Optional alias
# VITE_API_URL=https://your-phoneify-service.onrender.com
```

The `VITE_` support values are public website contact details, not secrets. Never put private keys or passwords in frontend environment variables.

---

## Install on a phone

Open **Install Phoneify** in the footer, or visit `/install`. Supported browsers can install the site as a standalone app; the page also provides iPhone/iPad and Android instructions. App icons and a generic offline reconnect page are included. Login, current inventory, and order actions require an internet connection. See [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md#installable-phoneify-app) for production-preview and device verification instructions.

## 📧 Email System

### Dual-Layer Architecture
1. **PRIMARY**: Vercel microservice (works on Render where SMTP is blocked)
2. **FALLBACK**: SMTP via Gmail

### Email Templates
1. **OTP Email**: Login verification code
2. **Order Confirmation**: Purchase confirmation with details
3. **Order Cancellation**: Cancellation notice
4. **Trade-in Invoice**: Trade-in offer confirmation
5. **Executive Assignment**: Executive contact info (to customer & executive)
6. **Daily Summary**: Business analytics for admin

**Test emails:**
```bash
cd backend
node scripts/testEmailServices.js
```

---

## 🚀 Deployment

### Frontend (Vercel)
1. Connect GitHub repository to Vercel
2. Set root directory: `frontend`
3. Build command: `npm run build`
4. Output directory: `dist`
5. Add environment variable: `VITE_API_URL`

### Backend (Render)
1. Connect GitHub repository to Render
2. Build command: `npm install`
3. Start command: `node backend/src/server.js`
4. Add all environment variables from `backend/.env.example` in Render settings, including `CLOUDINARY_URL`. Keep that secret on the backend web service only.
5. Enable auto-deploy on push

### Email Service (Vercel)
1. Deploy `email-service` folder as serverless function
2. Set environment variables for SMTP
3. Copy deployment URL to backend `EMAIL_SERVICE_URL`

---

## 🧪 Testing

### Marketplace workflow checks

For the synthetic buyer/seller browser walkthrough at desktop and mobile sizes, see [frontend/e2e/README.md](frontend/e2e/README.md). Run `npm run test:e2e` from `frontend/` after installing Playwright Chromium. The walkthrough uses mocked APIs and does not send real orders or emails.

From the repository root, run:

```bash
npm test
```

The Node built-in test suite checks marketplace workflows, stock reservation and release, trade-in linking, ARIA tool authorization, and customer-only ID-status access. It uses in-memory mocks and synthetic data. GitHub Actions runs it for pushes and pull requests.

The browser suite also covers catalog filters and session inactivity regressions. On Windows, an installed Edge can be used with `$env:PHONEIFY_E2E_CHANNEL = 'msedge'` before running `npm run test:e2e` from `frontend/`. Browser tests use mocked APIs and do not verify live voice services or production transactions.

### Run Email Tests
```bash
cd backend
node scripts/testEmailServices.js
```

### Test API Endpoints
Import `backend/postman/Phoneify.postman_collection.json` into Postman.

### Manual Testing
1. **Login Flow**: Enter email → Receive OTP → Verify code
2. **Buy Flow**: Browse → Select phone → Place order → Check email
3. **Sell Flow**: Enter device details → Get quote → Submit → Check email
4. **Admin Flow**: Assign executive → Both parties receive emails

---

## 🔧 Key Features Explained

### Session Management
- 30-minute idle timeout
- Activity tracking (mouse, keyboard, scroll)
- Auto-logout with warning
- Implemented in `frontend/src/hooks/useIdleTimeout.js`

### Cold Start Handling
- Render free tier sleeps after 15 min idle
- Health check ping on app mount wakes server
- 60-second timeout with auto-retry
- Connection status indicator
- Enhanced loading states

### Trade-in Pricing and Approval

Admins configure starting prices per enabled model/storage variant and set flat-rupee or percentage deductions for questionnaire answers. Each request saves the rules used for its quote. At pickup, an executive records the inspected IMEI and answers; the backend calculates only the difference from the member's quote. Admin sends the offer, the member accepts or counters, and the deal is completed only after both sides agree and an admin gives final approval. See [ADMIN_DEVICE_MANAGEMENT.md](ADMIN_DEVICE_MANAGEMENT.md) for the workflow.

### Role-Based Access
- **Public**: Home page and phone catalog/details; login is required to place an order
- **Customer**: Buy, Sell, Dashboard
- **Executive**: Task management
- **Admin**: Full system access

---

## 📊 API Endpoints

### Authentication
- `POST /auth/request-otp` - Request OTP
- `POST /auth/verify-otp` - Verify OTP & login
- `POST /auth/refresh` - Refresh JWT token
- `GET /auth/me` - Get current user

### Phones
- `GET /phones` - List available phones
- `GET /phones/:id` - Get phone details

### Orders
- `POST /orders` - Create purchase order
- `GET /orders/my-orders` - Get customer orders
- `POST /orders/trade-in/quote` - Get trade-in quote
- `POST /orders/trade-in/accept` - Accept trade-in offer
- `POST /orders/cancel` - Cancel pending order

### Admin
- `GET /admin/orders` - Get all orders
- `GET /admin/executives` - Get all executives
- `POST /admin/phone` - Add phone to inventory
- `DELETE /admin/phone` - Remove phone
- `POST /admin/task/assign` - Assign executive
- `PUT /admin/order/status` - Update order status
- `POST /admin/settings/daily-summary` - Toggle daily email
- `POST /admin/test-summary` - Send test summary

### Executive
- `GET /executive/tasks` - Get assigned tasks
- `PUT /executive/task/:id` - Update task status

---

## 🐛 Troubleshooting

### Backend Not Starting
- Check MongoDB connection URI
- Verify all environment variables are set
- Ensure port 4000 is available

### Frontend Build Errors
- Clear node_modules: `rm -rf node_modules && npm install`
- Check Node version: `node -v` (requires 16+)

### Emails Not Sending
- Verify EMAIL_SERVICE_URL is accessible
- Check Gmail App Password is correct
- Run test script: `node scripts/testEmailServices.js`
- Check spam folder

### Render Cold Start Issues
- Normal behavior for free tier (30-60s wake time)
- App includes automatic retry and status indicator
- Consider upgrading to paid tier for instant response

### HTTP 429 (request limits)
- API limits use a 15-minute window. Public catalog and availability share 120/IP. Signup has 10/IP, OTP send has 10/IP, OTP verify has 20/IP, and rejected bearer credentials have 100/IP. Existing OTP validation and per-code attempt checks remain in effect.
- Authenticated API requests have a separate 1,200/IP pre-authentication ceiling per 15 minutes, followed by account-keyed limits after authentication. Writes share 120 requests per verified account and role across orders, trade-in submission, support, admin, executive and ARIA session creation. Normal authenticated reads, trade-in quotes and ARIA text queries do not consume the write budget. Support messages use the shared write budget. ARIA business quotas, signed worker checks, and the four secret-protected cron endpoints retain their existing safeguards.
- Other broad IP and role-wide API caps are removed. A valid session remains usable even when rejected credentials from its network have exhausted their separate IP budget. These thresholds are initial abuse controls and should be tuned from observed traffic.
- The frontend respects `Retry-After`, avoids automatic retries of throttled requests, and retains previously loaded dashboard data. Admin and executive polling runs at 30s and 60s respectively, and public Buy inventory refreshes at most once per minute in the foreground (manual or post-purchase refresh remains available).
- Counters are process-local; a restart resets them. Deploy with a shared rate-limit store if multiple API instances or durable quota enforcement are needed. The existing Render proxy configuration is retained; direct local requests do not trust forwarded IP headers. Verify the effective client IP and spoof resistance in staging, especially after introducing an additional proxy. IP limits alone cannot stop distributed OTP abuse against one account; add a shared atomic account-level resend cooldown before a broad public launch.
- Never cache authenticated API responses in a shared CDN. Render already includes DDoS protection and Vercel serves frontend assets through its CDN. See [Optional Cloudflare configuration](VERCEL_DEPLOYMENT.md#optional-cloudflare-for-the-api).

#### Production rate-limit monitoring (Render)
- Open the backend service in Render → Logs and search for `rate_limit_summary`. While requests are flowing, one JSON event per process is emitted every 60 seconds, with total completed API requests, 429 count, rejection percentage, request groups, and rejecting policy counts. Health checks and CORS preflights are excluded. A final partial window is emitted on graceful shutdown.
- Example: `{"event":"rate_limit_summary","requests":100,"rejected429":3,"rejectionRatePercent":3,"groups":{"admin":{"requests":100,"rejected429":3}},"rejectedByPolicy":{"write":3}}` (synthetic; timestamps omitted here).
- Policy labels include `write`, `read`, `query`, `authenticated-ip`, `public`, `auth-signup`, `auth-send`, `auth-verify`, `auth-fail`, `support-stream` (live support connection cap) and `aria-quota` (existing voice/usage limit). Compare the per-group request count and rejection count before tuning any limit. An initial investigation trigger is sustained unexpected 429s across three active one-minute windows; expected voice or OTP restrictions are not automatically incidents.
- Logs contain aggregate counts only (no IPs, raw paths, user/order identifiers, tokens, body, or conversation content). Not a durable audit trail; instance restarts reset counters and retention follows Render's plan. Multiple instances emit separate windows. No external service or new credentials are needed.
- Vercel Observability is useful for the frontend/CDN and email-service functions; direct browser-to-Render API throttles should be investigated on Render. This monitoring does not cover CDN/provider responses that never reach Express. If you later need automatic alerts, cross-service dashboards or longer retention, consider a log drain/observability provider rather than adding a public metrics endpoint or storing all request logs in the application database.

---

## 📝 Scripts

### Backend
```bash
node backend/src/server.js      # Start server from the repository root
node scripts/seed.js            # Seed sample data
node scripts/addPhones.js       # Add phones to inventory
node scripts/testEmailServices.js  # Test email system
node scripts/updateAdminPhone.js   # Update admin phone
```

### Frontend
```bash
npm run dev        # Start dev server
npm run build      # Build for production
npm run preview    # Preview production build
```

---

## 🤝 Contributing

1. Fork the repository
2. Create feature branch: `git checkout -b feature/YourFeature`
3. Commit changes: `git commit -m 'Add YourFeature'`
4. Push to branch: `git push origin feature/YourFeature`
5. Open Pull Request

---

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

---

## 👨‍💻 Contact

Maintained by the Phoneify project contributors. Add a support channel here only if you intend it to be public.

---

## 🎯 Future Enhancements

- [ ] Payment gateway integration
- [x] Order support chat with customer/admin messaging and live updates (see [support chat](backend/SUPPORT_CHAT.md))
- [ ] Push notifications
- [ ] Multi-language support
- [ ] Android phone support
- [ ] Advanced analytics dashboard
- [ ] Image upload for trade-ins
- [ ] Review & rating system

---

**Made with ❤️ for sustainable tech trading** 
