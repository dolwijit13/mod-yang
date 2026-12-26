# mod-yang (หมดยัง) — Project Plan & System Design

## 1. Objective & Product Vision

* **เป้าหมาย**: สร้างระบบติดตามของใช้ในบ้าน (**Home Inventory**) เพื่อตอบคำถามได้ทันทีว่าของใช้ที่จำเป็นใกล้หมดหรือหมดแล้วหรือยัง พร้อมสรุปค่าใช้จ่ายและ Insights รายเดือน
* **กลุ่มเป้าหมาย**: ใช้งานส่วนตัว (**Personal Single-User**) บนมือถือ **Android (Chrome)** เป็นหลัก ในรูปแบบ **PWA** ที่ติดตั้งลง Home Screen ได้เหมือน App จริง
* **Core UX Principle**:
  * **Zero-Friction Stock-Out (`< 2s`)**: เปิดหน้าแรกแล้วกด `-1` ตัดสต็อกได้ทันทีพร้อมปุ่ม Undo 5 วินาที ลดปัญหาขี้เกียจกรอกข้อมูลแล้วเลิกใช้
  * **Actionable Checklist & Nagging Loop**: ของใกล้หมดจะสร้าง Task ใน **Checklist** อัตโนมัติ และส่ง **Android Web Push** เตือนซ้ำทุกเช้าจนกว่าผู้ใช้จะกดปิด / เติมสต็อก / Snooze
  * **Clean Ledger & Extensible Design**: ใช้ **Stock Ledger Pattern** (`IN` / `OUT` / `ADJUST`) แยกจากการเก็บตัวเลขคงเหลือตรงๆ และออกแบบ `alert_tasks` กลางให้รองรับ **Custom Reminders** ใน Phase 2 ได้ทันทีโดยไม่ต้องรื้อ Schema

---

## 2. Decisions Summary

| หัวข้อ | การตัดสินใจ | เหตุผล / รายละเอียด |
| :--- | :--- | :--- |
| **Platform** | **Web App (PWA)** | ติดตั้งลง Android Home Screen แบบ Standalone, รองรับ Web Push บน Chrome, เปิดบน PC ได้, Deploy ไวไม่ต้องลง APK |
| **Frontend** | **Next.js (App Router) + TypeScript + Tailwind CSS** | ทำหน้าที่ทั้ง UI, Service Worker (`sw.js`) และ **BFF Route Handlers** เพื่อจัดการ Secure Cookie & Proxy |
| **Backend** | **Ruby on Rails 8 (API-only) + RSpec** | โครงสร้างชัดเจน, ActiveRecord จัดการ Transaction/Locking แข็งแรง, พัฒนา API & Business Logic ได้เร็ว |
| **Database** | **PostgreSQL (Neon Free Tier)** | 0.5 GB ฟรี ไม่ติดหมดอายุ 30 วันแบบ Render Postgres และไม่ติด Hard Pause 7 วันแบบ Supabase (ใช้ Supabase Postgres เป็นตัวเลือกสำรอง) |
| **Hosting** | **Cloud Free Tier (\$0/month)** | Frontend บน **Vercel Hobby** (HTTPS อัตโนมัติ) + Backend บน **Render Free Web Service** (Docker) |
| **Daily Trigger** | **External HTTP Cron** | ใช้ **GitHub Actions scheduled workflow** หรือ **cron-job.org** (Free) ยิงเข้า Rails Internal Endpoint เพื่อปลุก Render Free dyno และยิง Push อย่างสม่ำเสมอ |
| **Auth Model** | **Google Login (OAuth 2.0 / OIDC)** | Single-User owner เท่านั้น (ไม่เก็บ Password), จำกัดสิทธิ์ด้วย `ALLOWED_GOOGLE_EMAIL` whitelist + ผูก `google_sub`, ไม่มี Household / Invite complexity |
| **Notification** | **Android Web Push (VAPID)** | ใช้ gem `web-push` โดยตรง ไม่ต้องสร้าง Firebase project; ส่งแบบ Grouped Push วันละ 1 ครั้ง + In-app Checklist Re-notify |
| **Scope Split** | **Phase 1 (MVP) -> Phase 2 -> Phase 3** | MVP โฟกัส Inventory + Checklist + Daily Re-notify + Stats; Custom Reminders แยกไว้ Phase 2 |

---

## 3. Requirement Summary (`RQ_01` – `RQ_08`)

| ID | Phase | Feature | Detail & Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **RQ_01** | Phase 1 (MVP) | **Item Catalog & Stock Settings** | เพิ่ม/แก้ไข/Archive ของใช้ได้ (**Unique ชื่อของใช้ต่อ user — Pooled Stock**), กำหนด `name`, `category`, `base_unit`, optional `default_pack_unit` & `default_pack_size`, `min_stock` (**เริ่มเตือนเมื่อเหลือ ≤ X**, 0 = เตือนตอนหมดเท่านั้น), `notes`; รองรับ **Cascading Searchable Catalog 3 ชั้น**: `Item` → `Brand` (ยี่ห้อ) → `Variant` (ชนิด/กลิ่น, optional แต่ต้องเลือกยี่ห้อก่อน) |
| **RQ_02** | Phase 1 (MVP) | **Stock-In / Purchase Ledger** | บันทึกการซื้อเข้า: optional `brand`/`variant` (ผูกหรือสร้างอัตโนมัติใน DB), `occurred_at`, `input_qty`, `input_unit` (แปลงเป็น `base_qty` อัตโนมัติ), `price_status` (`known` \| `unknown` (`N/A`) \| `free` (`0฿`)), `total_price` (nullable), คำนวณ `unit_price` อัตโนมัติ, `note`; เมื่อเติมแล้ว `current_stock > min_stock` ระบบปิด `pending` checklist task ให้อัตโนมัติ |
| **RQ_03** | Phase 1 (MVP) | **Stock-Out / Consumption** | ปุ่ม **One-Tap `-1`** บนหน้า Stock พร้อม Snackbar **Undo 5 วินาที** และ Drawer เสริมสำหรับตัดจำนวน > 1 / ระบุวันที่ / ใส่ Note; จำกัด `current_stock` ขั้นต่ำที่ `0` (ห้ามติดลบ); เมื่อ `current_stock <= min_stock` ระบบสร้างหรือคงสถานะ `pending` task ใน Checklist |
| **RQ_04** | Phase 1 (MVP) | **Stock Adjustment** | บันทึก `ADJUST` transaction เพื่อปรับยอดสต็อกให้ตรงกับของจริงในบ้าน (เช่น นับสต็อกปลายเดือน) โดย **ไม่นำไปคิดรวมในยอดซื้อรายเดือน (Monthly Spend)** |
| **RQ_05** | Phase 1 (MVP) | **Actionable Checklist & Daily Re-notify Push** | รวมรายการ `pending` task ทั้งหมดไว้ที่หน้า `/checklist`; Action ต่อรายการ: **Restock & Check off** ใน flow เดียว, **Snooze** (1 / 3 / 7 วัน), หรือ **Dismiss**; Daily Cron ส่ง **1 Grouped Web Push** ต่อวันถ้ามี task ค้าง และเตือนซ้ำวันถัดไปเรื่อยๆ พร้อมเพิ่ม `notify_count` จนกว่าจะถูกเคลียร์ (รองรับ toggle แจ้งเตือนทันทีเมื่อของเหลือ `0`) |
| **RQ_06** | Phase 1 (MVP) | **Monthly Stats & Actionable Insights** | ยอดซื้อรวมรายเดือน (Purchase-based, THB) พร้อมแสดงจำนวนรายการ `N/A` ที่ถูกแยกออกชัดเจน; เปรียบเทียบ MoM %; กราฟยอดซื้อแยก Category; กราฟ Trend ย้อนหลัง 6 เดือน; Insights: **Burn Rate & Estimated Days Remaining** (คำนวณจาก `OUT` history ล่าสุด), **Unit Price History** เทียบราคารอบก่อน, **Top Spending Items** |
| **RQ_07** | Phase 1 (MVP) | **Android PWA & Mobile-First UX** | รองรับ `manifest.webmanifest` และ `sw.js` (`push` + `notificationclick` เปิด `/checklist`); Bottom Navigation 4 แท็บ (`Stock`, `Checklist` พร้อม badge จำนวนงานค้าง, `Stats`, `Settings`); ตรวจสอบและ Re-sync Push Subscription เงียบๆ ตอนเปิด App; มีปุ่ม **Test Push** ใน Settings |
| **RQ_08** | Phase 2 | **Custom Reminders** | ตั้งเตือนเรื่องอื่นในบ้านแบบ One-time / Weekly / Monthly / Yearly (เช่น จ่ายค่าบัตรเครดิต, ค่าเน็ต, ล้างแอร์) โดยสร้าง `alert_tasks` (`source_type = 'custom_reminder'`) ใช้ Checklist & Daily Re-notify engine เดียวกับของใกล้หมด |

### Out of Scope / Phase 3 (Future)

* **Barcode Scanner** (สแกนบาร์โค้ดเพื่อเติม/ตัดสต็อก)
* **Expiry Date Tracking** (ติดตามวันหมดอายุแบบ Lot/Batch)
* **Receipt OCR** (ถ่ายรูปใบเสร็จแล้วแปลงเป็นรายการซื้อเข้าอัตโนมัติ)
* **CSV / JSON Backup Export** (สำรองข้อมูลออกจากระบบ)
* **Multi-user / Household Sharing** (เพิ่มสมาชิกและระบบ Invite ในบ้าน)

---

## 4. System Architecture & Data Flow

### 4.1 Monorepo Directory Layout

```text
mod-yang/
├── docs/
│   └── project-plan.md             # เอกสารแผนและ System Design
├── frontend/                       # Next.js (App Router, TypeScript, Tailwind, PWA, BFF)
│   ├── public/
│   │   ├── manifest.webmanifest
│   │   ├── icons/
│   │   └── sw.js                   # Service Worker (Push & Notification Click)
│   └── src/
│       ├── app/
│       │   ├── (app)/              # Stock, Checklist, Stats, Settings
│       │   ├── login/
│       │   └── api/                # BFF Route Handlers (Proxy + Cookie & CSRF)
│       ├── components/
│       └── lib/
├── backend/                        # Ruby on Rails 8 (API-only, PostgreSQL, RSpec)
│   ├── Dockerfile                  # สำหรับ Deploy บน Render Free
│   ├── app/
│   │   ├── controllers/api/v1/
│   │   ├── models/
│   │   └── services/               # StockMutationService, NotificationDispatcher, StatsService
│   ├── db/
│   └── spec/
└── .github/
    └── workflows/
        └── daily-notify.yml        # Scheduled Cron ยิง Internal Dispatch Endpoint
```

### 4.2 High-Level Architecture

```mermaid
flowchart LR
    User["Android Chrome (PWA)"] -->|"HTTPS (Same-Origin)"| Vercel["Next.js on Vercel (UI + BFF Route Handlers)"]
    Vercel -->|"HTTPS Server-to-Server (Bearer + CSRF)"| Render["Rails 8 API on Render Free (Docker)"]
    Vercel <-->|"OAuth 2.0 Auth Code + PKCE"| Google["Google OAuth 2.0 / JWKS"]
    Render -->|"Verify ID Token (JWKS)"| Google
    Render -->|"TLS 1.3 (sslmode=require)"| Neon["Neon PostgreSQL (Free Tier)"]

    Cron["External HTTP Cron (GitHub Actions / cron-job.org)"] -->|"POST + X-Cron-Secret"| Render
    Render -->|"VAPID Web Push (web-push gem)"| PushSvc["Web Push Service (Google FCM)"]
    PushSvc -->|"Wake SW & Show Notification"| User
```

### 4.3 ทำไมต้องใช้ Next.js BFF Pattern

1. **Same-Origin Secure Cookies**: หลีกเลี่ยงปัญหา Cross-Site Cookie ถูกบล็อกบน Android Chrome ระหว่าง `vercel.app` และ `onrender.com` ทำให้ใช้ Cookie ชื่อ `__Host-mod_yang_session` (`HttpOnly; Secure; SameSite=Lax`, ไม่กำหนด `Domain`) ได้อย่างถูกต้อง
2. **Zero Tokens in Browser Storage**: Next.js BFF เป็นตัวแปลง Session Cookie เป็น Authorization Header ฝั่ง Server ส่งต่อไปยัง Rails ทำให้ฝั่ง Client ไม่ต้องเก็บ Token ใน `localStorage` หรือ `sessionStorage`
3. **Resilient Cold Start Handling**: BFF และ TanStack Query/SWR ฝั่ง Frontend ช่วยจัดการ Timeout, แสดง Cached UI และ Banner แจ้งสถานะ `"กำลังปลุก Server..."` ระหว่าง Render Free dyno กำลังตื่น

### 4.4 Core Loop: Stock-Out -> Checklist -> Daily Re-notify Web Push

```mermaid
sequenceDiagram
    actor U as "User (Android)"
    participant FE as "Next.js PWA (BFF)"
    participant BE as "Rails 8 API"
    participant DB as "Neon Postgres"
    participant CRON as "External Cron (09:00 BKK)"
    participant FCM as "Web Push / FCM"

    U->>FE: Tap "-1" on item
    FE->>BE: POST /api/v1/items/:id/stock_out
    BE->>DB: Transaction + SELECT FOR UPDATE (item)
    DB-->>BE: current_stock <= min_stock
    BE->>DB: Insert OUT ledger + Upsert pending alert_task
    BE-->>FE: Updated item & checklist badge count
    FE-->>U: UI updated + 5s Undo Snackbar

    Note over CRON,FCM: Daily Schedule (09:00 Asia/Bangkok)
    CRON->>BE: POST /api/v1/internal/notifications/dispatch (X-Cron-Secret)
    BE->>DB: Query pending & non-snoozed alert_tasks (idempotent per local date)
    BE->>FCM: Send 1 grouped VAPID Web Push
    BE->>DB: Insert notification_logs + increment notify_count
    FCM-->>U: Android Notification ("ของใกล้หมด 3 รายการ")

    alt Branch A: User ignores notification
        Note over CRON,U: Next day 09:00 Asia/Bangkok
        CRON->>BE: Trigger daily dispatch again
        BE->>FCM: Re-notify pending tasks (notify_count + 1)
        FCM-->>U: Android Notification ("เตือนซ้ำ: ยังเหลือ 3 รายการ")
    else Branch B: User taps notification & restocks
        U->>FE: Notification click -> /checklist
        U->>FE: Tap "ซื้อแล้ว / เติมสต็อก" (IN > min_stock)
        FE->>BE: POST /api/v1/items/:id/stock_in
        BE->>DB: Transaction + Insert IN ledger + Mark alert_task completed
        BE-->>FE: Task resolved, badge decreased
        Note over CRON,FCM: Next day dispatch skips completed task
    end
```

### 4.5 Auth BFF Flow

```mermaid
sequenceDiagram
    actor U as "User (Browser)"
    participant BFF as "Next.js BFF (/api/*)"
    participant GOOG as "Google OAuth 2.0 / JWKS"
    participant API as "Rails 8 API"
    participant DB as "Neon Postgres"

    U->>BFF: GET /api/auth/google (Sign in with Google)
    BFF-->>U: Set short-lived HttpOnly cookie (state, nonce, code_verifier) & redirect to Google
    U->>GOOG: Consent (scope: openid email profile)
    GOOG-->>BFF: GET /api/auth/google/callback (code, state)
    BFF->>BFF: Verify state matches cookie
    BFF->>GOOG: Exchange code + code_verifier + GOOGLE_CLIENT_SECRET
    GOOG-->>BFF: id_token
    BFF->>API: POST /api/v1/auth/google (id_token, nonce)
    API->>GOOG: Verify id_token signature via JWKS (aud, iss, exp, nonce, email_verified)
    API->>DB: Check ALLOWED_GOOGLE_EMAIL / google_sub (else 403) & upsert user
    API->>DB: Create sessions row (SHA-256 hashed CSPRNG token)
    API-->>BFF: Raw opaque token + CSRF token + user profile
    BFF-->>U: Set-Cookie __Host-mod_yang_session (HttpOnly, Secure, SameSite=Lax) + CSRF cookie & redirect /

    U->>BFF: Mutating request + X-CSRF-Token header
    BFF->>BFF: Validate CSRF token matches cookie
    BFF->>API: Forward request with Authorization Bearer token
    API->>DB: Lookup hashed session & verify expiry
    API-->>BFF: JSON response (Cache-Control: no-store)
    BFF-->>U: JSON response
```

---

## 5. Database Schema (PostgreSQL / ActiveRecord)

### 5.1 Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ CATEGORIES : owns
    USERS ||--o{ ITEMS : owns
    USERS ||--o{ STOCK_TRANSACTIONS : records
    USERS ||--o{ ALERT_TASKS : receives
    USERS ||--o{ PUSH_SUBSCRIPTIONS : registers
    USERS ||--o{ NOTIFICATION_LOGS : logs
    USERS ||--o{ CUSTOM_REMINDERS : schedules

    CATEGORIES ||--o{ ITEMS : groups
    ITEMS ||--o{ ITEM_BRANDS : has
    ITEM_BRANDS ||--o{ ITEM_VARIANTS : has
    ITEMS ||--o{ STOCK_TRANSACTIONS : tracks
    ITEM_BRANDS ||--o{ STOCK_TRANSACTIONS : tags
    ITEM_VARIANTS ||--o{ STOCK_TRANSACTIONS : tags
    ITEMS ||--o{ ALERT_TASKS : triggers
    CUSTOM_REMINDERS ||--o{ ALERT_TASKS : spawns
    PUSH_SUBSCRIPTIONS ||--o{ NOTIFICATION_LOGS : targets
```

### 5.2 Table Definitions & Constraints

| Table | Key Columns | Constraints / Notes |
| :--- | :--- | :--- |
| **`users`** | `id`, `email` (unique), `google_sub` (unique, not null), `name` (null), `avatar_url` (null), `timezone` (default `'Asia/Bangkok'`), `daily_notify_time` (default `'09:00'`), `notify_on_zero` (bool, default `false`), `created_at` | Owner account only; ใช้ Google Login (`google_sub` เป็น immutable identity key, ไม่เก็บ password) |
| **`sessions`** | `id`, `user_id` (FK), `token_digest` (unique), `expires_at`, `absolute_expires_at`, `last_used_at`, `user_agent`, `created_at` | เก็บเฉพาะ SHA-256 digest ของ CSPRNG token; sliding 30 วัน / max 90 วัน |
| **`categories`** | `id`, `user_id` (FK), `name`, `sort_order`, `created_at` | Unique index `(user_id, lower(name))` |
| **`items`** | `id`, `user_id` (FK), `category_id` (FK), `name`, `base_unit`, `default_pack_unit` (null), `default_pack_size` (decimal, null), `current_stock` (decimal(10,2)), `min_stock` (decimal(10,2)), `notes`, `archived_at` (null) | Unique `(user_id, LOWER(name))`; Pooled stock per item; `CHECK (current_stock >= 0)`, `CHECK (min_stock >= 0)`, `CHECK (default_pack_size IS NULL OR default_pack_size > 0)` |
| **`item_brands`** | `id`, `user_id` (FK), `item_id` (FK), `name`, `created_at` | Unique `(item_id, LOWER(name))`; ยี่ห้อผูกเฉพาะใต้ `item` นั้นๆ |
| **`item_variants`** | `id`, `user_id` (FK), `item_brand_id` (FK), `name`, `created_at` | Unique `(item_brand_id, LOWER(name))`; ชนิด/กลิ่นผูกเฉพาะใต้ `brand` นั้นๆ |
| **`stock_transactions`** | `id`, `user_id` (FK), `item_id` (FK), `item_brand_id` (FK, null), `item_variant_id` (FK, null), `tx_type` (`in` \| `out` \| `adjust`), `input_qty` (decimal), `input_unit`, `base_qty_delta` (decimal), `stock_after` (decimal), `price_status` (`known` \| `unknown` \| `free` \| `not_applicable`), `total_price` (decimal, null), `unit_price` (decimal, null), `note`, `occurred_at` (timestamptz), `undone_at` (null) | Append-only ledger; `CHECK (item_variant_id IS NULL OR item_brand_id IS NOT NULL)`; `total_price` ต้องเป็น `NULL` เมื่อ `price_status = 'unknown'` (`N/A`); Index `(user_id, tx_type, occurred_at)` |
| **`alert_tasks`** | `id`, `user_id` (FK), `source_type` (`low_stock` \| `custom_reminder`), `source_id`, `title`, `status` (`pending` \| `completed` \| `dismissed`), `snoozed_until` (date, null), `notify_count` (int, default `0`), `last_notified_on` (date, null), `resolved_at` (null), `created_at` | **Partial unique index** `(user_id, source_type, source_id) WHERE status = 'pending'` กันสร้าง task ซ้ำจาก Race Condition |
| **`push_subscriptions`** | `id`, `user_id` (FK), `endpoint` (unique), `p256dh_key`, `auth_key`, `device_label`, `last_seen_at`, `created_at` | ลบอัตโนมัติเมื่อ Push Service ตอบกลับ `404` หรือ `410 Gone` |
| **`notification_logs`** | `id`, `user_id` (FK), `push_subscription_id` (FK, null), `dispatch_date` (date), `task_count` (int), `status` (`sent` \| `failed` \| `skipped`), `error_code` (null), `sent_at` | ใช้ทำ **Idempotency check** ไม่ให้ส่ง Daily Push ซ้ำใน `dispatch_date` เดียวกัน (ตาม timezone ของ user) |
| **`custom_reminders`** *(Phase 2)* | `id`, `user_id` (FK), `title`, `note`, `recurrence` (`once` \| `weekly` \| `monthly` \| `yearly`), `next_due_date` (date), `active` (bool), `created_at` | Plug เข้ากับ `alert_tasks` (`source_type = 'custom_reminder'`) |

> **Concurrency Rule**: ทุกการแก้ไขสต็อก (`stock_in`, `stock_out`, `adjust`, `undo`) และการ sync `alert_tasks` **ต้อง** ทำงานภายใน `ActiveRecord::Base.transaction` ร่วมกับ `item.with_lock` (`SELECT ... FOR UPDATE`) เพื่อกันยอดสต็อกเพี้ยนหรือ task ซ้ำจากการกดรัวๆ (double-tap)

---

## 6. API Contract (`/api/v1/*`)

> หมายเหตุ: ฝั่ง Browser เรียกผ่าน Next.js BFF (`/api/*`) เท่านั้น และ BFF จะส่งต่อไปยัง Rails `/api/v1/*`

| Group | Method | Path | Purpose | Auth / Guard |
| :--- | :--- | :--- | :--- | :--- |
| **Auth** | `GET` | `/api/auth/google` *(BFF)* | สร้าง `state`, `nonce`, PKCE `code_verifier` (HttpOnly cookie 5 นาที) และ redirect ไป Google OAuth | Public + Rate Limit |
| | `GET` | `/api/auth/google/callback` *(BFF)* | ตรวจ `state`, แลก `code` เป็น `id_token`, ส่งต่อให้ Rails และตั้ง `__Host-` session cookie | Public + `state` Verify |
| | `POST` | `/api/v1/auth/google` *(Rails)* | ตรวจ `id_token` + `nonce` กับ Google JWKS, ตรวจ whitelist `ALLOWED_GOOGLE_EMAIL`, และออก session token | Public + Strict Rate Limit |
| | `POST` | `/api/v1/auth/logout` | Invalidate session ปัจจุบันทั้งหมด | Session + CSRF |
| | `GET` | `/api/v1/auth/me` | ข้อมูล owner & settings ปัจจุบัน | Session |
| **Categories** | `GET` | `/api/v1/categories` | รายการหมวดหมู่เรียงตาม `sort_order` | Session |
| | `POST` | `/api/v1/categories` | สร้างหมวดหมู่ใหม่ | Session + CSRF |
| | `PATCH` / `DELETE` | `/api/v1/categories/:id` | แก้ไข / ลบหมวดหมู่ | Session + CSRF |
| **Items** | `GET` | `/api/v1/items` | รายการของใช้ (`?category_id=`, `?low_stock=`, `?q=`, `?archived=`) | Session |
| | `GET` | `/api/v1/items/suggest` | Searchable dropdown ค้นหาชื่อของใช้เดิม (`?q=`) | Session |
| | `GET` | `/api/v1/items/:id/brands` | ค้นหายี่ห้อเฉพาะใต้ของใช้ที่เลือก (`?q=`) | Session |
| | `GET` | `/api/v1/item_brands/:id/variants` | ค้นหาชนิด/กลิ่นเฉพาะใต้ยี่ห้อที่เลือก (`?q=`) | Session |
| | `GET` | `/api/v1/items/:id` | รายละเอียดของใช้ + recent transactions | Session |
| | `POST` | `/api/v1/items` | เพิ่มของใช้ใหม่ | Session + CSRF |
| | `PATCH` / `DELETE` | `/api/v1/items/:id` | แก้ไข / Archive ของใช้ | Session + CSRF |
| **Stock Ledger** | `POST` | `/api/v1/items/:id/stock_in` | เติมสต็อก (แปลงหน่วย + ราคา/N/A/free + ปิด task อัตโนมัติ) | Session + CSRF |
| | `POST` | `/api/v1/items/:id/stock_out` | ตัดสต็อก (default `-1`, floor `0`, สร้าง task ถ้า `<= min_stock`) | Session + CSRF |
| | `POST` | `/api/v1/items/:id/adjust` | ปรับยอดคงเหลือตามของจริง (ไม่คิดในยอดซื้อ) | Session + CSRF |
| | `POST` | `/api/v1/stock_transactions/:id/undo` | ย้อนรายการล่าสุด (เช่นภายใน 5 วินาที หรือรายการล่าสุดของ item) | Session + CSRF |
| | `GET` | `/api/v1/stock_transactions` | ประวัติ Ledger พร้อม filter ตาม item/type/date | Session |
| **Checklist** | `GET` | `/api/v1/checklist` | รายการ `pending` / `snoozed` alert tasks + `notify_count` | Session |
| | `POST` | `/api/v1/checklist/:id/complete` | ปิด task (optional: เติมสต็อกใน call เดียวกัน) | Session + CSRF |
| | `POST` | `/api/v1/checklist/:id/snooze` | เลื่อนการเตือน (`days`: 1 \| 3 \| 7) | Session + CSRF |
| | `POST` | `/api/v1/checklist/:id/dismiss` | ข้าม task ปัจจุบันโดยไม่เติมสต็อก | Session + CSRF |
| **Stats** | `GET` | `/api/v1/stats/monthly` | ยอดซื้อรวมเดือนที่ระบุ (`?month=YYYY-MM`), `excluded_na_count`, MoM %, breakdown ตาม category | Session |
| | `GET` | `/api/v1/stats/trends` | ยอดซื้อย้อนหลัง 6 เดือน | Session |
| | `GET` | `/api/v1/stats/insights` | Burn rate, estimated days remaining, unit price history, top spending items | Session |
| **Push & Settings** | `GET` | `/api/v1/push/vapid_public_key` | ดึง VAPID public key สำหรับ browser subscribe | Session |
| | `POST` | `/api/v1/push/subscriptions` | ลงทะเบียนหรืออัปเดต Web Push subscription | Session + CSRF |
| | `DELETE` | `/api/v1/push/subscriptions` | ยกเลิก subscription ของเครื่องนี้ | Session + CSRF |
| | `POST` | `/api/v1/push/test` | ยิง Test Push เข้ามือถือเพื่อตรวจความพร้อม | Session + CSRF + Rate Limit |
| | `PATCH` | `/api/v1/settings` | ปรับ `timezone`, `daily_notify_time`, `notify_on_zero` | Session + CSRF |
| **Internal Cron** | `POST` | `/api/v1/internal/notifications/dispatch` | ประมวลผลและส่ง Grouped Daily Push (idempotent ต่อวัน) | `X-Cron-Secret` (`secure_compare`) |
| **Reminders** *(Phase 2)* | `GET`/`POST`/`PATCH`/`DELETE` | `/api/v1/custom_reminders` | จัดการ Custom Reminders (บิล / บัตรเครดิต / กิจวัตร) | Session + CSRF |

---

## 7. Key Screens & Mobile UX Flow

ออกแบบแบบ **Mobile-First Bottom Navigation** (4 แท็บหลัก เหมาะกับการกดมือเดียวบน Android):

1. **Stock (หน้าแรก `/`)**
   * Search bar + Category filter chips + filter `"ใกล้หมด"`
   * Card ของใช้แต่ละรายการแสดง: ชื่อ, หมวด, จำนวนคงเหลือ + หน่วย, สถานะสี (ปกติ / ใกล้หมด / หมดแล้ว)
   * ปุ่ม **One-Tap `-1`** ขนาดใหญ่กดง่ายฝั่งขวา พร้อม **5-second Undo Snackbar** และปุ่ม `+` เพื่อเปิด **Restock Bottom Sheet**
2. **Checklist (`/checklist`)**
   * แสดง Badge จำนวน `pending` tasks บน Bottom Nav
   * แบ่งกลุ่ม: **ต้องดำเนินการ (Pending)** และ **พักไว้ (Snoozed)**
   * แต่ละรายการแสดง `notify_count` (เช่น *"เตือนมาแล้ว 3 วัน"*) พร้อม Quick Actions: `ซื้อแล้ว / เติมสต็อก`, `Snooze (1/3/7 วัน)`, `Dismiss`
3. **Stats (`/stats`)**
   * ตัวเลือกเดือน (`YYYY-MM`), Summary Card ยอดซื้อรวม + `% เทียบเดือนก่อน` + **Label จำนวนรายการ `N/A` ที่ไม่ถูกนำมารวม**
   * กราฟ Spending by Category และ 6-Month Spending Trend
   * การ์ด **Actionable Insights**: ของที่คาดว่าจะหมดเร็วสุด (Burn Rate), ราคาต่อหน่วยที่เปลี่ยนเทียบครั้งก่อน, Top Spending Items
4. **Settings (`/settings`)**
   * สถานะ PWA Install & Web Push Permission + ปุ่ม **Enable / Re-sync Push** และปุ่ม **Test Push**
   * ตั้งค่า `daily_notify_time` (default `09:00`), `timezone` (`Asia/Bangkok`), toggle `notify_on_zero`
   * จัดการ Categories, Archived Items และปุ่ม Logout

### Quick Bottom Sheets

* **Restock / Stock-In Sheet**: เลือกหน่วย (`base_unit` หรือ `default_pack_unit`), จำนวน, วันที่ซื้อ, เลือกโหมดราคา (`ระบุราคา` / `N/A (ไม่ทราบราคา)` / `ฟรี 0฿`), และ `note`
* **Detailed Stock-Out / Adjust Sheet**: ตัดจำนวน > 1, ระบุวันที่ย้อนหลัง, ใส่ `note`, หรือสลับเป็นโหมด `Adjust` เพื่อแก้ยอดให้ตรงของจริง
* **Add / Edit Item Sheet**: สร้างหรือแก้ไขรายการ, ตั้ง `min_stock` และ `default_pack_size`

---

## 8. Concerns, Trade-offs & Free-Tier Mitigations

| ความเสี่ยง / ข้อจำกัด | ผลกระทบ | แนวทางป้องกัน / Mitigation |
| :--- | :--- | :--- |
| **Render Free Cold Start** | หลัง idle 15 นาที request แรกจะช้า ~30–50 วินาที | แสดง Cached UI ทันทีผ่าน TanStack Query/SWR + Banner `"กำลังปลุก Server..."`; หากใช้งานแล้วรู้สึกหน่วงสามารถอัปเกรด Render Starter (\$7/mo) ได้ทันทีโดยไม่แก้โค้ด |
| **Render Free Dyno Sleep vs Cron** | In-process scheduler (เช่น Solid Queue cron) อาจพลาดรอบเมื่อ dyno หลับ | ใช้ **External HTTP Cron** ยิงมาที่ `/api/v1/internal/notifications/dispatch` เพื่อปลุก dyno และรัน Service Object เดียวกัน (อนาคตย้ายไป Solid Queue ได้ง่าย) |
| **GitHub Actions Cron Jitter** | รอบ schedule ของ GitHub Actions อาจคลาดเคลื่อน 5–15 นาที | ยอมรับได้สำหรับการเตือนรอบเช้า `09:00` หรือสลับไปใช้ **cron-job.org** (Free) หากต้องการความแม่นยำระดับนาที |
| **Chrome Clear Site Data** | Push Subscription บนเครื่องหายและไม่ได้รับแจ้งเตือน | ตอนเปิด App ให้เช็ก `pushManager.getSubscription()` แล้ว re-register เงียบๆ กับ backend; ฝั่ง Rails ลบ endpoint ที่คืน `404/410 Gone` อัตโนมัติ |
| **Timezone & Month Boundary** | ยอดซื้อปลายเดือนหรือรอบเตือนเช้าอาจคลาดข้ามวันหากคิดเป็น UTC | เก็บ timestamp ใน DB เป็น UTC แต่คำนวณขอบเขตเดือน (`YYYY-MM`) และ `dispatch_date` ด้วย `user.timezone` (`Asia/Bangkok`) เสมอ |
| **Unit Mismatch (ซื้อแพ็ค/ใช้ชิ้น)** | คำนวณสต็อกและราคาต่อหน่วยผิดพลาด | แยก `base_unit` กับ `default_pack_unit`/`default_pack_size`; เก็บทั้งค่าที่ผู้ใช้กรอก (`input_qty`, `input_unit`) และค่าที่แปลงแล้ว (`base_qty_delta`) ใน `stock_transactions` |
| **ราคา `N/A` ปนกับ `0฿` (ของฟรี)** | ค่าเฉลี่ยราคาต่อหน่วยและยอดใช้จ่ายเพี้ยน | ใช้ `price_status` enum แยกชัดเจน (`known` / `unknown` / `free` / `not_applicable`), บังคับ `total_price = NULL` เมื่อเป็น `unknown`, และแสดง `excluded_na_count` ในหน้า Stats |

---

## 9. Security Architecture & Verification Plan

### 9.1 Authentication (Google OAuth 2.0 / OIDC) & Session Hardening

* **OAuth 2.0 / OIDC Flow**: ใช้ **Authorization Code + PKCE (`S256`)** ผ่าน Next.js BFF พร้อม `state` และ `nonce` เก็บใน HttpOnly cookie อายุสั้น (5 นาที) เพื่อป้องกัน CSRF และ Replay attack; ขอเฉพาะ scope พื้นฐาน (`openid email profile`) และ **ไม่เก็บ password ในระบบ**
* **ID Token Verification & Single-Owner Whitelist**: Rails ตรวจสอบลายเซ็น `id_token` ผ่าน Google JWKS (บังคับตรวจ `aud`, `iss`, `exp`, `nonce`, `email_verified = true`) และอนุญาตเฉพาะบัญชีที่ตรงกับ `ENV["ALLOWED_GOOGLE_EMAIL"]` (หรือ match `users.google_sub`) เท่านั้น — บัญชีอื่นถูกปฏิเสธด้วย `403 Forbidden` ทันที
* **Session Management**: ใช้ CSPRNG opaque token, เก็บเฉพาะ **SHA-256 hash** ในตาราง `sessions`, กำหนดอายุชัดเจน (sliding 30 วัน / absolute 90 วัน), invalidate session ทันทีเมื่อ Logout และลบ client-side state พร้อม redirect ไป `/login`
* **Hardened Cookie (BFF)**: ตั้งชื่อ `__Host-mod_yang_session` พร้อม flag `HttpOnly; Secure; SameSite=Lax` และไม่กำหนด `Domain`
* **CSRF Protection**: ใช้ Double Submit / Synchronizer Token ตรวจสอบ `X-CSRF-Token` ในทุก state-changing request (`POST`, `PATCH`, `DELETE`, logout) — **ไม่พึ่งพา `SameSite` เพียงอย่างเดียว** และ **ห้าม** เก็บ token ใน `localStorage` / `sessionStorage`

### 9.2 Backend, Database & Infrastructure Security

* **Authorization & SQL Safety**: ทุก query ผ่าน ActiveRecord parameterized queries พร้อม scope ด้วย `current_user.id` เสมอ (ห้าม string concatenation ใน SQL); ส่ง error message แบบ generic ให้ผู้ใช้และซ่อน SQL/stack trace
* **Rate Limiting & CORS**: ใช้ `rack-attack` ทำ rate limit ทุก API โดยเฉพาะ `/api/v1/auth/google` และ `/api/v1/push/test`; ตั้งค่า strict CORS allow-list อนุญาตเฉพาะ origin ของ Next.js (ห้าม `*`); จำกัด HTTP methods เฉพาะที่จำเป็น (`GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS`)
* **Cron & Secrets Management**: Endpoint `/api/v1/internal/notifications/dispatch` ตรวจสอบ `X-Cron-Secret` ด้วย `ActiveSupport::SecurityUtils.secure_compare`; จัดเก็บ `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (เฉพาะฝั่ง Next.js BFF), `ALLOWED_GOOGLE_EMAIL`, `VAPID_PRIVATE_KEY`, `DATABASE_URL`, `CRON_SECRET`, `SECRET_KEY_BASE` ใน platform secret manager เท่านั้น (ห้าม hardcode หรือใส่ literal fallback ในโค้ด)
* **DB Least Privilege & Transport**: ใช้ TLS 1.3 (`sslmode=require`) และแยก app DB role เฉพาะสิทธิ์ที่จำเป็น (DML ใน app schema เท่านั้น)
* **Local Development & Testing**: Rails, Next.js และ local PostgreSQL ต้อง bind เฉพาะ `127.0.0.1` / `localhost` เท่านั้น (ห้าม bind `0.0.0.0`)

### 9.3 Frontend Security (XSS, Headers & Privacy)

* **XSS Prevention**: พึ่งพา React JSX escaping เท่านั้น — ห้ามใช้ `dangerouslySetInnerHTML`, `innerHTML`, `document.write` หรือ native `alert()` / `confirm()` / `prompt()` (ใช้ in-app modal/snackbar)
* **Security Headers**: ตั้งค่า strict **CSP** (`default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'`, หลีกเลี่ยง `unsafe-inline`/`unsafe-eval` ใน script), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, และ `Cache-Control: no-store` สำหรับ response ที่ authenticated
* **Logging Hygiene**: ห้าม `console.log` token, session, `id_token`, subscription keys หรือ structured user objects ฝั่ง Client และ Backend
* **HTTPS Only**: บังคับ HTTPS ทั้งหมดบน Vercel/Render (จำเป็นสำหรับ Service Worker และ Web Push)

### 9.4 Deferred Security Items (`TODO(security)`)

* *Resolved by Google Login*: `OAuth 2.0 / OIDC & MFA` และ `Leaked Password Detection` ถูกปิดไปใน MVP เพราะพึ่งพา Google Identity (รองรับ 2FA / Passkey ของบัญชี Google โดยตรง) และไม่มีการเก็บ password ในระบบ
* `TODO(security)`: **Database mTLS** — Neon Free Tier ใช้ TLS 1.3 (`sslmode=require`) และ least-privilege role; พิจารณาเปิด mTLS หากย้ายไป Self-hosted PostgreSQL

---

## 10. Phased Implementation Roadmap

| Phase | Milestone | Deliverable หลัก |
| :--- | :--- | :--- |
| **Phase 0** | **Bootstrap & Auth BFF** | Init Rails 8 API + RSpec + Postgres, Init Next.js App Router + Tailwind + BFF Proxy, Google OAuth 2.0 / OIDC (PKCE) + `ALLOWED_GOOGLE_EMAIL` whitelist, `__Host-` Cookie + CSRF, Security headers & `rack-attack` |
| **Phase 1A** | **Inventory & Ledger** | Categories CRUD, Items CRUD (base/pack unit, `min_stock`), Stock-In (`known`/`N/A`/`free`), One-Tap `-1` + 5s Undo, Stock Adjust, Ledger history + Concurrency locking specs |
| **Phase 1B** | **Checklist & Android Web Push** | `alert_tasks` auto-upsert/resolve, `/checklist` screen (Restock / Snooze / Dismiss / `notify_count`), PWA manifest & `sw.js`, VAPID Web Push (`web-push` gem), `POST /internal/notifications/dispatch`, GitHub Actions / cron-job.org daily cron, Test Push button |
| **Phase 1C** | **Stats, Insights & Cloud Deploy** | `/stats` monthly spend + `excluded_na_count`, MoM %, category & 6-month charts, Burn Rate & Unit Price insights, Deploy Neon + Render Docker + Vercel, Full Android Chrome PWA smoke test |
| **Phase 2** | **Custom Reminders** | `custom_reminders` CRUD (once/weekly/monthly/yearly), Daily cron spawn `alert_tasks` (`source_type = 'custom_reminder'`), รวมเข้าหน้า `/checklist` & grouped push เดิม |
| **Phase 3** | **Future Enhancements** | Barcode scanner, Expiry date tracking, Receipt OCR, CSV/JSON backup export |

---

## 11. Test Scenarios & Verification Checklist

### 11.1 Functional Test Scenarios

| ID | Scenario | Expected Result |
| :--- | :--- | :--- |
| **TC_01** | **Stock-In Unit Conversion** (ซื้อ 2 แพ็ค, 1 แพ็ค = 6 ม้วน) | `current_stock` เพิ่ม `+12` ม้วน, ledger เก็บ `input_qty=2`, `input_unit='แพ็ค'`, `base_qty_delta=12`, คำนวณ `unit_price` ต่อม้วนถูกต้อง |
| **TC_02** | **Price `N/A` vs `Free (0฿)`** | รายการ `N/A` เก็บ `total_price = NULL`, ไม่ถูกนำมารวมในยอดซื้อ/ค่าเฉลี่ย และเพิ่มค่า `excluded_na_count` ใน Stats; รายการ `free` คิดเป็น `0฿` ตามปกติ |
| **TC_03** | **One-Tap `-1` & Undo** | กด `-1` ลดสต็อกทันที (`>= 0`); กด Undo ภายใน 5 วินาที ยอดสต็อกและสถานะ `alert_task` กลับสู่ก่อนหน้าอย่างถูกต้อง |
| **TC_04** | **Concurrent `-1` Double-Tap** | ยิง `-1` พร้อมกัน 2 requests เมื่อ `current_stock = 1` -> ล็อกด้วย `with_lock`, เหลือ `0` (ไม่ติดลบ) และได้เพียง 1 `pending` task |
| **TC_05** | **Low-Stock Unique Alert Task** | เมื่อ `current_stock` ลดจาก `> min_stock` ลงมา `<= min_stock` ต่อเนื่องหลายครั้ง -> มี `alert_tasks` สถานะ `pending` เพียง **1 รายการ** (partial unique index) |
| **TC_06** | **Daily Cron Grouped Push** | เมื่อมี `pending` tasks 3 รายการ -> Cron ส่ง Push **1 ข้อความ** แบบรวมรายการ และบันทึก `notification_logs` (ยิงซ้ำในวันเดียวกันต้อง skip) |
| **TC_07** | **Daily Re-notify (Nagging Loop)** | ผู้ใช้ไม่กดปิด/เติมสต็อก -> Cron วันถัดไปส่ง Push เตือนซ้ำอีกครั้ง และ `notify_count` เพิ่มขึ้น `+1` |
| **TC_08** | **Auto-Complete on Restock** | เติมสต็อกจน `current_stock > min_stock` -> `alert_task` เปลี่ยนเป็น `completed` อัตโนมัติ และวันถัดไปไม่ถูกแจ้งเตือนซ้ำ |
| **TC_09** | **Snooze Suppression** | กด Snooze 3 วัน -> task ไม่ถูกส่ง Push ใน 3 วันถัดไป และกลับมา `pending` ที่พร้อมเตือนในวันที่ 4 |
| **TC_10** | **`410 Gone` Subscription Cleanup** | เมื่อ Push Service ตอบ `404` หรือ `410` -> Rails ลบ `push_subscriptions` record นั้นโดยไม่ทำให้ task หรือ subscription อื่นล้ม |
| **TC_11** | **`Asia/Bangkok` Month Boundary** | รายการซื้อเวลา `2026-12-01 00:30 +07:00` (`2026-11-30 17:30 UTC`) ต้องถูกนับใน Stats เดือน `2026-12` เท่านั้น |
| **TC_12** | **Phase 2 Custom Reminder Compatibility** | สร้าง `custom_reminder` ถึงกำหนด -> spawn `alert_task` (`source_type = 'custom_reminder'`) และถูกส่งรวมใน Grouped Push + Daily Re-notify เดียวกับของใกล้หมด |

### 11.2 Security Verification Scenarios

| ID | Check | Expected Result |
| :--- | :--- | :--- |
| **SEC_01** | เรียก `/api/*` และ `/api/v1/*` โดยไม่มี Session | ตอบ `401 Unauthorized` ทุก protected endpoint |
| **SEC_02** | ยิง `/api/v1/auth/google` รัวๆ | `rack-attack` ตอบ `429 Too Many Requests` ตามเกณฑ์ rate limit |
| **SEC_03** | ตรวจ Cookie หลัง Login บน HTTPS | ชื่อ `__Host-mod_yang_session`, มี `HttpOnly`, `Secure`, `SameSite=Lax`, ไม่มี `Domain` |
| **SEC_04** | ส่ง `POST`/`PATCH`/`DELETE` โดยไม่มีหรือผิด `X-CSRF-Token` | ปฏิเสธด้วย `403 Forbidden` |
| **SEC_05** | เรียก `/api/v1/internal/notifications/dispatch` โดยไม่มี/ผิด `X-Cron-Secret` | ปฏิเสธด้วย `401 Unauthorized` (เปรียบเทียบด้วย `secure_compare`) |
| **SEC_06** | ตรวจ `localStorage` และ `sessionStorage` หลัง Login | ไม่มี Session ID, Bearer token, หรือ `id_token` ถูกจัดเก็บ |
| **SEC_07** | ตรวจ Response Headers | มี `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Permissions-Policy`, และ `Cache-Control: no-store` บน authenticated routes |
| **SEC_08** | ทดสอบ SQLi / XSS payloads ใน `name` และ `note` | Query ปลอดภัยด้วย ActiveRecord parameterization และ UI render เป็น plain text เสมอ |
| **SEC_09** | Login ด้วย Gmail ที่ไม่อยู่ใน `ALLOWED_GOOGLE_EMAIL` | ปฏิเสธด้วย `403 Forbidden` และไม่สร้าง row ใน `users` หรือ `sessions` |
| **SEC_10** | OAuth callback ที่ `state` ไม่ตรง หรือส่ง `id_token` ปลอม/หมดอายุ/`nonce` ผิด/`email_verified=false` | ปฏิเสธด้วย `401` หรือ `403` และไม่ออก session cookie |
