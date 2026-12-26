# MAK MART AI assistant (Cloudflare Worker)

A small Cloudflare Worker that answers questions about MAK MART using Cloudflare's hosted open-source AI (Workers AI). It holds **no secret keys**: every database call uses the signed-in person's own login, so your Supabase security rules decide what it can see.

What it does for each question: checks the person is signed in, takes one request from their plan's daily allowance, builds an answer from the help text you edit in the admin dashboard plus the live plan prices, and replies. It can only explain things. It cannot change accounts, listings, orders or payments.

This is separate from the image-upload Worker in the project root (`wrangler.toml`). Deploy this one from inside `worker-ai/`.

## One-time setup

1. **Cloudflare account.** Sign up free at dash.cloudflare.com.
2. **Run the database migrations.** In Supabase, SQL Editor, run `029_ai_assistant.sql` and then `030_ai_model_per_plan.sql` (after 026, 027 and 028).
3. **Fill in `worker-ai/wrangler.toml`:**
   - `SUPABASE_URL` and `SUPABASE_ANON_KEY`: the same values as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (the anon key is public).
   - `ALLOWED_ORIGINS`: your live website address, for example `https://mak-mart.vercel.app`. Add `http://localhost:5173` for local testing. Only these sites can use the Worker.
4. **Log in and deploy**, from a terminal:
   ```
   cd worker-ai
   npx wrangler login
   npx wrangler deploy
   ```
   The first deploy asks you to pick a free `workers.dev` name. It then prints an address like `https://mak-mart-ai.your-name.workers.dev`.
5. **Tell the website about it.** In Vercel, Project, Settings, Environment Variables, add `VITE_AI_WORKER_URL` with that address (no slash at the end) and redeploy. For local testing put it in `.env.local`.
6. **Set the numbers.** In the admin dashboard, Plans & payments:
   - "Plans and prices": set **AI questions a day** for Free, Basic and Pro.
   - "AI assistant": turn it on, set the **daily budget** for all users, the longest reply, and edit what the assistant knows about MAK MART.

Until `VITE_AI_WORKER_URL` is set, the assistant button simply does not appear and the app works as before.

## Checking it works

Sign in, tap the **Ask** button, and ask "What does Pro include?". The answer should quote your real plan prices. Test the Worker alone with:
```
node test.mjs
```
(no network needed; it checks sign-in, limits, origin rules and that injected "system" messages are ignored.)

## Cost control

- Each plan has a daily question allowance (admin dashboard). When it is used up the person sees a friendly message.
- **Daily budget** caps total questions across everyone. When reached, the assistant pauses until the next day (Kampala time).
- **Longest reply** caps the size of every answer.
- The admin AI tab shows today's questions, people, and the average size per question, so you can work out your real cost per question after a week or two.
- Workers AI has a free daily allowance shared by your whole account and a small charge beyond it. Check Cloudflare's current Workers AI pricing before you set generous limits.
- The **Off** switch stops all answers immediately.

## Choosing models

Each plan has its own model, set in the admin dashboard under "Plans and prices" ("AI model for this plan"). Free can use a small cheap model and Pro a bigger one. Bigger models answer better and cost more of your Cloudflare allowance per question. Use any text model name from Cloudflare's Workers AI catalog (names start with `@cf/`).

`AI_MODEL` in the Worker settings is the fallback. It is used when a plan has no model set, or when a plan's model fails (for example because Cloudflare retired it). Cloudflare retires models from time to time, so when you see "deprecated", change the model name in the admin dashboard. No code change or redeploy is needed.

A failed answer is refunded automatically, so it never uses up someone's daily questions.

## Troubleshooting

| Message | Cause |
|---|---|
| "This website is not allowed" | Your site address is missing from `ALLOWED_ORIGINS` (no trailing slash, `https`). |
| "Please sign in" | The login expired. Sign out and in again. |
| "The assistant is unavailable" | Migration 029 not run, or wrong `SUPABASE_URL` / `SUPABASE_ANON_KEY`. |
| "The assistant had a problem" | The `AI_MODEL` name is wrong or Workers AI is out of free allowance. Run `npx wrangler tail` to watch live errors. |
