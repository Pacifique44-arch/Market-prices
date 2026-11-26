# AgriPrice Rwanda

AgriPrice Rwanda is an AI-assisted agricultural market price information and comparison system for Rwandan farmers. It helps farmers decide where to sell their crops by ranking markets by latest price, comparing markets side by side, charting 12-week price trends, answering plain-English questions through a tool-grounded AI price assistant, and supporting price submissions with role-based admin review and CSV import.

## Tech Stack

- React with Vite
- Tailwind CSS
- Recharts
- react-router-dom
- Supabase (PostgreSQL, Auth, Edge Functions)
- Google Gemini (main provider) with an OpenRouter LiquidAI LFM3-1.7B backup for the AI price assistant

## How to Run Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Open the local address printed by Vite in your browser (usually `http://localhost:5173`).

The `.env` file is included in this repository and already points to the project's Supabase database (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`), so the app works immediately after cloning.

## Database

The SQL migration files in `supabase/migrations/` (`001_schema.sql`, `002_seed.sql`, `003_ranking.sql`, `004_accounts.sql`) have already been run on the connected Supabase project.

To rebuild the database on a new Supabase project, open the Supabase SQL Editor and run the four files in order:

1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_seed.sql`
3. `supabase/migrations/003_ranking.sql`
4. `supabase/migrations/004_accounts.sql`

Then replace `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` with the new project URL and anon public key.

## AI Price Assistant

The assistant backend is a self-contained Supabase Edge Function in `supabase/functions/chat/index.ts`. It reads these Supabase secrets from the Edge Function environment:

- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`
- `AI_PROVIDER` (`gemini` by default)

These AI secrets live only in Supabase Edge Function secrets, never in this repository or the frontend code. See `supabase/functions/README.md` for deployment instructions using either the Supabase CLI or the Supabase Dashboard editor.

## Accounts and Roles

Every new account created on `/login` starts with the `farmer` role. To promote a user to `admin` or `agent`, run this query in the Supabase SQL Editor:

```sql
update profiles set role = 'admin' where id = (select id from auth.users where email = 'EMAIL');
```

Use `'agent'` instead of `'admin'` to assign the agent role.

Farmer price submissions are saved with status `pending` and do not appear in public pages or the assistant until an admin approves them on `/admin`.
Agent and admin price submissions are approved immediately (`agent, verified`), and admins can also bulk-import approved prices from CSV files (`imported`).

## Sample Data Note

The seeded 12-week market prices are made-up values for demonstration purposes and are labelled `sample` in the interface.

## Project Structure

- `src/pages/` — Page views (`HomePage`, `ComparePage`, `TrendsPage`, `AssistantPage`, `SubmitPage`, `AdminPage`, `LoginPage`, `PricesPage`)
- `src/components/` — Shared layout and UI components (`Layout`, `PageHeader`, `Card`, `Alert`, `CropSelect`, `ChangeBadge`, `SourceChip`, `EnvErrorAlert`)
- `src/lib/` — Supabase client, auth context, price queries, chat helper, and formatters (`supabase.js`, `auth.jsx`, `prices.js`, `chat.js`, `format.js`)
- `supabase/migrations/` — Ordered PostgreSQL schema, seed data, ranking view, and account/trigger migrations
- `supabase/functions/` — `chat` Edge Function (`chat/index.ts`) and deployment guide (`README.md`)
- `atomicdust.com-design.md` — Design system tokens and component guidelines

