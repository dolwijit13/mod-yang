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

Deploy บน Free Tier ทั้งระบบ (**\$0/เดือน**):

| Component | Platform | Region / Config |
| :--- | :--- | :--- |
| **Frontend (PWA + BFF)** | **Vercel** (Hobby) | `sin1` (Singapore), Root: `frontend` |
| **Backend (Rails API)** | **Render** (Free, Docker) | Singapore, Root: `backend`, Health Check: `/up` |
| **Database (PostgreSQL)** | **Supabase** (Free) | `ap-southeast-1` (Singapore), Session Pooler `:5432` |
| **Daily Push Cron** | **GitHub Actions** | [daily-notify.yml](.github/workflows/daily-notify.yml) (`15:02 Asia/Bangkok`) |
| **Auth** | **Google Cloud Console** | OAuth 2.0 Web Client (PKCE) |
| **Push Notification** | **Web Push (VAPID)** | `web-push` gem → Android Chrome / FCM |

> **Note:** บน Render ต้องใช้ Supabase **Session Pooler (`:5432`)** เท่านั้น (ต่อท้าย `?sslmode=require`) และเปิด RLS บนตารางใน `public` เพื่อกันการเข้าถึงผ่าน `anon`/`authenticated`

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Vitest
- **Backend:** Ruby 4.0.10, Rails 8.1 (API-only), PostgreSQL, RSpec, RuboCop, Brakeman

## Local Development

1. คัดลอกไฟล์ env แล้วกรอกค่า Google OAuth / `ALLOWED_GOOGLE_EMAIL` (ดูรายละเอียดใน [backend/.env.example](backend/.env.example) และ [frontend/.env.example](frontend/.env.example)):

   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```

2. รันทั้ง Backend (`127.0.0.1:3001`) และ Frontend (`http://localhost:3000`) ด้วยคำสั่งเดียว:

   ```bash
   ./run-server.sh
   ```

*(ดูรายละเอียดการออกแบบเพิ่มเติมได้ที่ [docs/project-plan.md](docs/project-plan.md))*

## Tests

```bash
# Backend
cd backend && bundle exec rspec && bundle exec rubocop && bundle exec brakeman --no-pager -q

# Frontend
cd frontend && npm test && npm run lint && npx tsc --noEmit && npm run build
```
