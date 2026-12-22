# Meetuply — Universal Event Management Platform

A modern, multi-user, modular Event Management SaaS platform built with **Next.js 16 (App Router & Cache Components)**, **TypeScript**, **Tailwind CSS v4**, **Prisma 7 + Neon PostgreSQL**, **Better Auth**, **Zod**, **Cloudinary**, and **Recharts**.

Supports any gathering—BBQ Parties, Birthdays, Weddings, Picnics, Tours & Trips, Reunions, Corporate Offsites, Sports Tournaments, Concerts, and user-defined **Custom Event Types**.

---

## Core Capabilities

- **Multi-Event Personal Dashboard:** View events you created, events you manage, events you joined, upcoming schedules, pending email invitations, and a cross-event activity feed under a single account.
- **Composable Workspace Modules:** Enable or disable **Finance**, **Tasks**, **Shopping & Resources**, **Polls & Voting**, **Announcements**, and **Activity Feed** per event—navigation adapts dynamically.
- **Custom Event Fields:** Attach structured fields (menus, hotel bookings, itineraries, dress codes, links) to any event without building separate apps per category.
- **Server-Enforced RBAC & Granular Permissions:**
  - `OWNER`: Full control over event settings, Admins, modules, finances, and event deletion.
  - `ADMIN`: Full operational management across enabled modules and members.
  - `MANAGER`: Scoped strictly to explicitly assigned permissions (`finance.manage`, `tasks.manage`, `shopping.manage`, `polls.manage`, `announcements.manage`, `members.invite`, `members.manage`, `event.update`, `modules.manage`).
  - `MEMBER`: RSVP, submit payments with receipt screenshots, update assigned tasks, check off shopping items, vote in polls, and track unread announcements.
- **Smart Invitations:** Generate unique shareable invite links with optional email restriction, pre-assigned roles/permissions, usage limits, expiration windows, inviter tracking, and instant revocation.
- **Transactional Group Finance:** Contribution submissions, Cloudinary receipt screenshot uploads, organizer verification/rejection, expense logging, Recharts visual analytics, and automatic equal cost splitting.

---

## Getting Started (Always Use `pnpm`)

1. **Configure Environment Variables**
   Copy `.env.example` to `.env` and fill in your Neon PostgreSQL, Better Auth, and Cloudinary credentials:
   ```bash
   cp .env.example .env
   ```

2. **Install Dependencies & Generate Prisma Client**
   ```bash
   pnpm install
   pnpm run db:generate
   ```

3. **Sync Schema & Seed Categories/Permissions**
   ```bash
   pnpm run db:push
   pnpm run db:seed
   ```

4. **Start Development Server**
   ```bash
   pnpm dev
   ```

5. **Production Build**
   ```bash
   pnpm build
   pnpm start
   ```

---

## Deploying to Netlify

The project includes a pre-configured `netlify.toml` (Next.js Runtime, PWA Service Worker headers, security headers, and automatic `prisma generate && next build`).

1. Push the repository to GitHub/GitLab/Bitbucket and import it in **Netlify** (**Add new site → Import an existing project**).
2. Netlify will automatically read `netlify.toml`:
   - **Build command:** `pnpm run build`
   - **Publish directory:** `.next`
   - **Node version:** `22`
3. Add all environment variables from `.env.example` under **Site configuration → Environment variables**, updating:
   - `BETTER_AUTH_URL="https://<your-site>.netlify.app"`
   - `NEXT_PUBLIC_APP_URL="https://<your-site>.netlify.app"`
4. Configure **cron-job.org** to hit `https://<your-site>.netlify.app/api/cron/notifications` every 1 minute with header `Authorization: Bearer <CRON_SECRET>`.

