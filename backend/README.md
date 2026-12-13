# Dr. P. Arjun Academic Portfolio — Backend API

Minimal Express + PostgreSQL (`pg`) backend serving public portfolio content and protected `/api/admin` CMS endpoints.
Requires Node.js 22 or newer.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure `.env` (copy from `.env.example`). Keep `NODE_ENV=production` for deployment; set it to `development` for local work:
   ```env
   DATABASE_URL=postgresql://user:pass@ep-example.neon.tech/neondb?sslmode=require
   ADMIN_ID=your_admin_id
   ADMIN_PASSWORD=your_strong_password
   JWT_SECRET=your_long_random_secret
   FRONTEND_URL=https://your-frontend.vercel.app
   PORT=4000
   NODE_ENV=production
   ```

3. Initialize Neon schema and seed all biodata records:
   ```bash
   npm run db:setup
   ```
   Repeated runs of `npm run db:seed` are idempotent (`ON CONFLICT DO NOTHING`) and will not duplicate records or overwrite admin edits.

4. Start server:
   ```bash
   npm start
   ```

Production startup validates required environment variables, a 32-character minimum JWT secret, a 16-character minimum admin password, and HTTPS frontend origins. Configure `FRONTEND_URL` as the exact Vercel site origin(s), and configure the Vercel project variable `VITE_API_BASE_URL` as this backend's HTTPS origin. Do not use localhost URLs in production.

## Render Deployment

- Root Directory: `backend`
- Build Command: `npm ci`
- Start Command: `npm start`
- Health Check Path: `/api/health`
- Add all environment variables from `.env.example` in the Render dashboard.
- On startup, the API checks for its portfolio tables. If the schema is missing, it initializes the tables and inserts the initial seed records once. Existing schemas and administrator-edited values are left unchanged.
