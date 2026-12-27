# MAK MART

**The campus marketplace built for Makerere University students.**

MAK MART puts everything students buy, sell, offer and attend on campus in one place: products, services, and events, with the trust and convenience that WhatsApp groups and notice boards can't give.

---

## The problem

Student commerce at Makerere is vibrant, but it runs on tools that were never designed for it.

**For buyers (students)**
- Finding what you need means scrolling through dozens of WhatsApp groups, status updates and hall notice boards. Posts get buried within minutes.
- It is hard to know who is genuine. There are no reviews, no proof that a seller is real, and no recourse when something goes wrong.
- Prices are inconsistent and hidden in chats. You can't compare sellers or browse by category.
- Arranging delivery or pickup, and agreeing on payment, is a long back-and-forth for every purchase.

**For sellers (student vendors)**
- Small student businesses (food, fashion, gadgets, stationery, thrift) have no storefront. They depend on word of mouth and repeated reposting.
- No catalogue, no order history, no idea which items sell best.
- Customers can't easily discover them outside their own circle or hall.

**For service providers**
- Tutors, designers, photographers, braiders, laundry, repairs and similar services are scattered and unverified.
- There is no way to present packages and prices clearly or to receive structured requests.
- Reputation is invisible, because past happy customers can't leave a review that others can see.

**For event organizers**
- Parties, talks, club activities and fundraisers rely on flyers and chats that reach only a fraction of campus.

**For the university community as a whole**
- No one oversees quality. Scams, fake listings and abandoned stores go unchecked.

## How MAK MART solves it

| Problem | What MAK MART does |
|---|---|
| Listings get buried | One searchable marketplace with categories, vendor pages, and product, service and event listings |
| "Is this seller real?" | Every vendor and service provider is **approved by an admin** before they appear publicly |
| No reputation | Ratings and **reviews** on vendors and services |
| Endless chat to buy | Cart and order flow with delivery or pickup, an optional note to the seller, and a clear **pay-later notice** so expectations are set |
| Hard to reach the seller | One-tap **WhatsApp contact**, plus **in-app messaging** |
| Services are vague | Service **packages** with clear prices and structured **service requests** |
| Events don't reach people | A dedicated events section with details and contact information |
| Sellers fly blind | **Insights and sales dashboards** for vendors |
| Staying updated | **Notifications** and push alerts (installable as a PWA) |
| Quality and abuse | **Complaints**, a fix-listings workflow, reports and a monthly audit for admins |
| Spam and overload | Admin-configurable **limits** (products, services, events) and upload quotas |

## Who uses it

- **Buyers**: browse and order products, request services, discover events, message sellers, leave reviews.
- **Vendors**: run a store with products, manage orders, and view sales and insights.
- **Service providers**: list services and packages, and receive and answer requests.
- **Anyone signed in** gets a dashboard, and can switch between selling products and offering services without signing up again. An existing approval carries over.
- **Admins**: approve sellers, moderate listings, handle complaints and sponsors, view reports, and tune platform limits.

## Features at a glance

- Marketplace: products, vendors, services, providers, events
- Cart, checkout, delivery or pickup, pay-later notice
- Service packages and service requests
- Reviews and ratings
- In-app messaging and WhatsApp contact
- Notifications and push (PWA)
- Vendor and provider dashboards (orders, products, services, events, insights, sales, reviews)
- Admin console (approvals, categories, sponsors, complaints, fix listings, reports, settings)
- Sponsor placements for campus partners

## Tech stack

- **Frontend:** React 19 + Vite, React Router
- **Backend:** Supabase (Postgres with Row Level Security, Auth, Realtime, RPC functions and triggers)
- **Image storage:** Cloudflare R2 via presigned uploads from Vercel serverless functions (`api/upload`)
- **Hosting:** Vercel

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

If Windows PowerShell blocks `npm.ps1` because of its execution policy, use `npm.cmd` instead (for example, `npm.cmd run dev`).

### Environment variables

Browser (prefixed `VITE_`):
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- `VITE_STORAGE_PROVIDER=r2`
- `VITE_R2_PUBLIC_URL`: public address of your R2 bucket (a custom domain is recommended)

Server only (set in Vercel, never exposed to the browser):
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`
- Supabase URL and keys used by the upload functions

See `R2_SETUP.md` for the full photo-storage walkthrough.

### Database

Run the SQL files in `supabase/migrations/` in numeric order in the Supabase SQL editor. Each is safe to re-run. Recent ones to note:
- `023`: unified dashboard and product/service switching
- `024`: service and event limits, the approval guard (only admins can approve sellers), and upload quotas
- `032`: plan prices in US dollars. People see the shilling amount beside the dollars, from a live rate fetched in the browser (open.er-api.com, refreshed about daily, with credit shown at checkout). The fallback rate and safe range are set in Admin > Plans and payments > Payee details. Old UGX prices are converted once at the fallback rate: check them in Plans and prices afterwards.

Real admin rights come from the `admins` table, not from a profile label.

### AI assistant (optional)

A Cloudflare Worker in `worker-ai/` answers questions about the app using Cloudflare's hosted AI. Daily allowances per plan, a daily budget, an on/off switch and the help text are all edited in the admin dashboard. Setup steps are in `worker-ai/README.md`. Run migrations `029_ai_assistant.sql` and `030_ai_model_per_plan.sql` first.

### Moving old images to R2

`scripts/migrate-images-to-r2.mjs` copies any pictures still in Supabase Storage to R2 and updates the database. It does a dry run by default, and supports `--apply`, `--rollback` and `--delete-old`.

## Safety notes

- Keep the service-role key and R2 secret out of the repo.
- Only admins can change `is_active` and `is_verified` on vendors and providers.
- Uploads are rate-limited per user (40 per hour, 200 per day).
- Production builds strip `console` calls.

---

*Built for the Makerere community: one trusted place to buy, sell, offer and attend.*
