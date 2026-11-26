# AgriPrice Rwanda — Edge Functions

This folder contains the `chat` Supabase Edge Function ([chat/index.ts](./chat/index.ts)) that powers the `/assistant` page. All AI API keys stay in Supabase Edge Function secrets and are never exposed to the browser.

## Required Secrets

Set at least one provider:

- **Gemini (default)**
  - `AI_PROVIDER=gemini` (optional — defaults to `gemini`)
  - `GEMINI_API_KEY=<your-gemini-api-key>`
  - `GEMINI_MODEL=gemini-2.5-flash` (optional — defaults to `gemini-2.5-flash`)
- **OpenRouter (optional fallback or primary)**
  - `AI_PROVIDER=openrouter` (only if you want OpenRouter as the primary provider)
  - `OPENROUTER_API_KEY=<your-openrouter-api-key>`
  - `OPENROUTER_MODEL=<tool-capable-model-id>` (required if using OpenRouter, e.g. `openai/gpt-4o-mini` or `google/gemini-2.5-flash`)

If both `GEMINI_API_KEY` and `OPENROUTER_API_KEY` + `OPENROUTER_MODEL` are set, the function automatically retries once with the other provider if the primary provider returns a network error, 429, or 5xx.

`SUPABASE_URL` and `SUPABASE_ANON_KEY` are injected automatically by Supabase inside Edge Functions — you do not need to set them manually.

---

## Option A: Deploy with the Supabase CLI

Run these commands from the project root (`Paccy`):

1. **Log in to Supabase**
   ```powershell
   npx supabase login
   ```

2. **Link to your Supabase project** (find your project ref in Supabase Dashboard → Project Settings → General)
   ```powershell
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```

3. **Set your AI secrets**

   Using Gemini (default):
   ```powershell
   npx supabase secrets set AI_PROVIDER=gemini GEMINI_API_KEY=your_gemini_key GEMINI_MODEL=gemini-2.5-flash
   ```

   Optional — also add OpenRouter as a fallback (or set `AI_PROVIDER=openrouter` to make it primary):
   ```powershell
   npx supabase secrets set OPENROUTER_API_KEY=your_openrouter_key OPENROUTER_MODEL=openai/gpt-4o-mini
   ```

4. **Deploy the `chat` function**
   ```powershell
   npx supabase functions deploy chat --no-verify-jwt
   ```
   *(Use `--no-verify-jwt` because farmers use the assistant without logging in yet in Stage 4; the function only reads public approved prices using the anon key.)*

---

## Option B: Paste into the Supabase Dashboard (No CLI Needed)

Because [chat/index.ts](./chat/index.ts) is a single self-contained file with no local imports, you can deploy it directly from the browser:

1. Open your Supabase Dashboard → **Edge Functions**.
2. Click **Deploy a new function** → **Via Editor**.
3. Name the function `chat`.
4. Copy the entire contents of `supabase/functions/chat/index.ts` and paste it into the editor.
5. In the function settings, disable **Verify JWT with legacy secret** (or allow anonymous invocations) so unauthenticated farmers can call `/assistant`.
6. Click **Deploy function**.
7. Go to **Edge Functions → Secrets** and add `GEMINI_API_KEY` (and optionally `AI_PROVIDER`, `GEMINI_MODEL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`).

