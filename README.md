# Orla's Kitchen

Customer-facing catalogue and enquiry website for Orla's Kitchen.

## Stack
- React + Vite
- Supabase Auth and Postgres
- Netlify static hosting

## Local development
```bash
npm install
npm run dev
```

The Supabase project URL and browser-safe publishable key are configured in `src/lib/supabase.js`. These are public client credentials; never put a Supabase secret/service-role key in frontend code.

## Deployment
Netlify build command: `npm run build`
Publish directory: `dist`

A GitHub Actions workflow runs `npm run build` on pushes and pull requests.

## Admin access
New sign-ups are customers by default. To grant the business administrator role, first confirm the administrator's exact email address, then promote that verified account in Supabase. Never allow customers to set their own role.

## Current implementation
The storefront supports catalogue browsing, category filtering, sign-up/sign-in, wishlist, product enquiries, customer/admin messaging, and the first admin product/inquiry workspace. Database tables are also prepared for quotations, orders, bank-transfer proof submissions and notifications; their customer/admin screens and payment instructions still need to be completed before the site is ready to accept real orders or money.

Products are created dynamically in the admin workspace; no sample product catalogue is preloaded.
