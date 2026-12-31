# mod-yang (หมดยัง)

Personal **PWA** (ออกแบบสำหรับ **Android Chrome**) สำหรับเช็กสต็อกของใช้ในบ้าน, แจ้งเตือนของใกล้หมด/เรื่องกำหนดเอง และดูสถิติค่าใช้จ่ายรายเดือน

## Core Features

- **Home Inventory** — เก็บของใช้แบบแยกชั้น `Item → Brand → Variant` รองรับหน่วยย่อย/แพ็ค และตั้งจุดเริ่มเตือนของใกล้หมด
- **Quick Stock Ledger** — บันทึกซื้อเข้า (แยกราคาจริง / `N/A` / ฟรี), ปุ่มตัดสต็อก **`-1`** พร้อม **Undo 5 วินาที** และปรับยอดคงเหลือ
- **Checklist & Daily Push** — รวมรายการของใกล้หมดและงานที่ต้องทำ พร้อมส่ง **Web Push** เตือนซ้ำทุกวันจนกว่าจะเติมสต็อกหรือกดปิด/Snooze
- **Custom Reminders** — ตั้งเตือนกำหนดเองแบบครั้งเดียว / รายสัปดาห์ / รายเดือน / รายปี และเลือกเตือนล่วงหน้าได้
- **Stats & Insights** — สรุป **ยอดซื้อ vs ยอดใช้ (ประเมิน)** รายเดือนทั้งภาพรวมและรายไอเทม, กราฟ 6 เดือน, Burn Rate และเปรียบเทียบราคายี่ห้อ
- **Google Login** — Single-owner auth ผ่าน Google OAuth 2.0 (จำกัดสิทธิ์ด้วย whitelist email)

## Deployment

Deploy บน Free Tier ทั้งระบบ (**\$0/เดือน**) — ไม่มี Render cold start:

| Component | Platform | Region / Config |
| :--- | :--- | :--- |
| **Full-Stack App (PWA + API)** | **Vercel** (Hobby) | `sin1` (Singapore), Root: `frontend` |
| **Database (PostgreSQL)** | **Supabase** (Free) | `ap-southeast-1` (Singapore), Transaction Pooler `:6543` |
| **Daily Push Cron** | **GitHub Actions** | [daily-notify.yml](.github/workflows/daily-notify.yml) (`15:02 Asia/Bangkok`) |
| **Auth** | **Google Cloud Console** | OAuth 2.0 Web Client (PKCE) + `jose` JWKS (`RS256`) |
| **Push Notification** | **Web Push (VAPID)** | `web-push` (npm) → Android Chrome / FCM |

> **Note:** บน Vercel แนะนำใช้ Supabase **Transaction Pooler (`:6543`)** ต่อท้าย `?sslmode=require` (client ปิด prepared statements อัตโนมัติด้วย `prepare: false`) และเปิด RLS บนตารางใน `public` เพื่อกันการเข้าถึงผ่าน `anon`/`authenticated`

## Tech Stack

- **Full-Stack:** Next.js 16 (App Router + Route Handlers), React 19, TypeScript, Tailwind CSS v4
- **Database Layer:** Drizzle ORM + `postgres.js` (`postgresql`)
- **Auth & Push:** `jose` (Google OIDC JWKS), `web-push` (VAPID)
- **Testing & Quality:** Vitest (Unit + PostgreSQL integration), ESLint, TypeScript strict

## Local Development

1. คัดลอกไฟล์ env แล้วกรอกค่า Google OAuth / `ALLOWED_GOOGLE_EMAIL` (ดูรายละเอียดใน [frontend/.env.example](frontend/.env.example)):

   ```bash
   cp frontend/.env.example frontend/.env.local
   ```

2. รัน local PostgreSQL + Next.js (`http://localhost:3000`) ด้วยคำสั่งเดียว:

   ```bash
   ./run-server.sh
   ```

*(ดูรายละเอียดการออกแบบเพิ่มเติมได้ที่ [docs/project-plan.md](docs/project-plan.md))*

## Tests

```bash
cd frontend && npm test && npm run lint && npx tsc --noEmit && npm run build
```
