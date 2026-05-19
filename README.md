# DebtFlow — Smart Debt Tracker

A premium fintech web application for tracking personal debts, loans, and financial relationships with a neo-banking glassmorphism UI.

## 🏗️ Architecture

```
Debtflow1474/
├── frontend/              # Static frontend (HTML/CSS/JS)
│   ├── index.html         # Login/Signup page
│   ├── dashboard.html     # Main app dashboard
│   ├── styles.css         # Glassmorphism design system
│   ├── auth.css           # Auth page styles
│   ├── api.js             # API client with auto token refresh
│   ├── data.js            # Utilities & AI templates
│   ├── app-ui.js          # UI rendering functions
│   └── app.js             # Main app controller (API-integrated)
├── backend/
│   ├── server.js          # Express entry point
│   ├── config/database.js # PostgreSQL connection pool
│   ├── middleware/
│   │   ├── auth.js        # JWT verification
│   │   ├── rateLimiter.js # Rate limiting (3 tiers)
│   │   ├── validate.js    # Input validation & sanitization
│   │   └── errorHandler.js# Global error handling
│   ├── controllers/       # Business logic
│   ├── routes/            # API route definitions
│   └── utils/             # Logger, helpers
├── database/schema.sql    # PostgreSQL schema (6 tables)
├── vercel.json            # Deployment config
└── .gitignore
```

## 🚀 Quick Start

### 1. Set Up Supabase Database

1. Create a free account at [supabase.com](https://supabase.com)
2. Create a new project
3. Go to **SQL Editor** → paste contents of `database/schema.sql` → Run
4. Go to **Settings → Database** → copy the connection string

### 2. Configure Environment

```bash
cd backend
cp .env.example .env
```

Edit `.env` with your values:
- `DATABASE_URL` — Supabase connection string
- `JWT_SECRET` — Generate: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`
- `JWT_REFRESH_SECRET` — Generate another random string
- `FRONTEND_URL` — `http://localhost:3000` for local dev

### 3. Install & Run

```bash
cd backend
npm install
npm run dev
```

Visit `http://localhost:3000` — you'll see the login page!

## 📡 API Documentation

### Auth Endpoints

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/auth/signup` | Create account | No |
| POST | `/api/auth/login` | Login | No |
| POST | `/api/auth/refresh` | Refresh JWT token | No |
| POST | `/api/auth/logout` | Logout | Yes |
| POST | `/api/auth/forgot-password` | Request password reset | No |
| POST | `/api/auth/reset-password` | Reset password with token | No |
| GET | `/api/auth/me` | Get profile | Yes |
| PUT | `/api/auth/profile` | Update profile | Yes |
| DELETE | `/api/auth/account` | Delete account | Yes |

### Debt Endpoints

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/debts` | List debts (filters, search, sort, pagination) | Yes |
| GET | `/api/debts/:id` | Get single debt with payments | Yes |
| POST | `/api/debts` | Create new debt | Yes |
| PUT | `/api/debts/:id` | Update debt | Yes |
| DELETE | `/api/debts/:id` | Soft-delete debt | Yes |

### Payment & Transaction Endpoints

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/debts/:id/payments` | Record payment | Yes |
| GET | `/api/debts/:id/payments` | Get payments for debt | Yes |
| GET | `/api/transactions` | Unified transaction feed | Yes |

### Other Endpoints

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/debtors` | List all people with stats | Yes |
| PUT | `/api/debtors/:id` | Update person profile | Yes |
| GET | `/api/dashboard` | Dashboard aggregated stats | Yes |
| GET | `/api/export/json` | Export data as JSON | Yes |
| GET | `/api/export/csv` | Export data as CSV | Yes |
| DELETE | `/api/export/clear` | Clear all user data | Yes |
| GET | `/api/health` | Health check | No |

### Query Parameters for GET /api/debts

- `type` — `lent` or `borrowed`
- `status` — `pending`, `partial`, `overdue`, `paid`
- `category` — `Personal`, `Business`, etc.
- `search` — Search by person name or description
- `sortBy` — `created_at`, `amount`, `due_date`, `status`
- `sortOrder` — `ASC` or `DESC`
- `page` — Page number (default: 1)
- `limit` — Items per page (default: 20, max: 100)

## 🔒 Security Features

- JWT access + refresh tokens with rotation
- bcrypt password hashing (12 rounds)
- Account lockout after 5 failed login attempts
- 3-tier rate limiting (API / Auth / Password Reset)
- Input validation & sanitization on all endpoints
- SQL injection protection (parameterized queries)
- XSS protection (Helmet headers + input sanitization)
- CORS configuration
- User data isolation (every query checks user_id)
- Soft deletes (data recovery possible)
- Audit trail on all mutations

## 🚀 Deploy to Vercel

1. Push code to GitHub
2. Import project in [Vercel](https://vercel.com)
3. Set environment variables in Vercel dashboard
4. Deploy!

Or use CLI:
```bash
npm i -g vercel
vercel --prod
```
