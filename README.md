# AI Driven Inspection of Institutions

Node.js minor project. Admins manage colleges and inspector accounts. Inspectors record 20 checklist answers, calculate a rule-based score, draft and approve an AI summary, and download reports. Both roles may read history and export reports. Archived colleges remain visible for history but cannot receive new inspections.

## Setup (PowerShell)

1. Install Node.js and start a local MongoDB server.
2. From this project folder, run `npm ci`.
3. Copy `.env.example` to `.env`; set MONGODB_URI, a random SESSION_SECRET and an OpenRouter API key/model. Keep `.env` private.
4. Run `npm run seed:admin` once and enter an Admin name, email and password.
5. Run `npm start` and open http://localhost:3000/login.
6. Sign in as Admin, add a college and create an Inspector account. Sign in as Inspector to create an inspection and review the AI summary.

## Score

Yes earns one point; No earns zero; Not applicable is excluded and requires a remark. Score = Yes / applicable answers × 100, rounded to one decimal. All 20 answers are required. A saved report retains the college name and address from inspection time.

## Structure

`src/app.js` contains routes and middleware; `src/models` defines MongoDB documents; `src/config/checklist.js` holds the questions; `src/services/aiSummary.js` calls OpenRouter; `views` contains EJS pages; `public/css/site.css` provides the responsive layout.

## Local demonstration notes

The default express-session MemoryStore is for local development; restarting the server clears login sessions. If deploying, use a persistent session store and HTTPS with secure cookies. AI requests require network access and may be rate limited; a failed request does not remove the saved inspection. The scoring checklist is a project metric, not accreditation.
