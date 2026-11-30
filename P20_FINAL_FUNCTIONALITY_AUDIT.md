# P20 Platform — End-to-End Functionality Audit & Browser QA Report

> **Audit Date:** November 30, 2026  
> **Target Environment Audited:** Local Full-Stack Deployment (`http://localhost:3000` -> `http://127.0.0.1:8000/api`) per user request  
> **Database:** Local PostgreSQL (port `5433`, `btree_gist` enabled)  
> **Accounts Verified Live:** `sunny` (`student` role) & `admin` (`Administrator` role via Role Dropdown)

---

## Section 1: Project Overview

**P20 (Unified Campus Resource, Laboratory & Facility Booking Platform)** is a decoupled full-stack campus reservation, scheduling, and asset management platform built for Lovely Professional University (LPU).

- **Frontend:** Next.js `16.3.5` (App Router), React `19.2.8`, Tailwind CSS v4, FullCalendar v6, Recharts.
- **Backend:** Django `5.1`, Django REST Framework, DRF Token Authentication (`localStorage` key `p20_auth_token`), WhiteNoise, `django-cors-headers`.
- **Database & Invariants:** PostgreSQL with `btree_gist` extension enforcing kernel-level non-overlapping reservation slots via `ExclusionConstraint` (`prevent_overlapping_booking_slots` on `BookingSlot`).
- **Django Applications:** `accounts`, `resources`, `availability`, `bookings`, `permissionslips`, `config`.
- **Background Tasks:** Celery + Celery Beat (graceful synchronous fallback via `CELERY_TASK_ALWAYS_EAGER` when Redis/worker isn't required).

---

## Section 2: Pages Tested

Every route defined under `frontend/app/` was visited and interacted with in Google Chrome (`http://localhost:3000`) across Pass 1 (`sunny` / `student`), Pass 2 (`admin` / `Administrator`), and the post-fix Re-Test pass:

1. `/` (Root redirect to `/dashboard` -> `/login` when unauthenticated)
2. `/login` (Login, Register view toggle, Forgot Password view toggle, Role Dropdown selector, Keep me logged in checkbox)
3. `/dashboard` (Role-aware KPI cards, `/api/health/` status box, Recent Activity, Quick Flow cards, Header notification bell, Logout)
4. `/resources` (SearchBar, category filter pills, FilterPanel dropdowns, Add Resource modal)
5. `/resources/[id]` (`/resources/1` — details, specs, custodian info, Edit Details modal, Custodian Status dropdown)
6. `/resources/[id]/availability` (`/resources/1/availability` — FullCalendar week/day/month/prev/next/today, quick duration buttons, form validation, booking creation, PostgreSQL `btree_gist` 409 overlap verification)
7. `/my-bookings` (My Reservations tab, Staff Management tab, All/Upcoming/Past filters, Status dropdown, Check-in, Cancel Booking modal, Export `.ics`, Add to Calendar, Desk Check-In link)
8. `/permission-slips` (Submitted slips table, Submit Permission Slip form, form validation)
9. `/permission-slips/verify` (Status tabs, search input, empty state; access restriction verified as `sunny`)
10. `/approvals` (Pending Queue tab, All Scope Bookings tab; Restricted Access verified as `sunny`)
11. `/check-in` (Date filter, Refresh, All Eligible / Pending Check-In / Currently Occupied / Completed / All Statuses tabs, Search & Clear, Check In & Check Out actions; Access Denied verified as `sunny`)
12. `/timetable` (Sample CSV Template download, File Upload vs Paste CSV tabs, Refresh; Administrator Access Required verified as `sunny`)
13. `/maintenance` (Scheduled windows grid, Kind & Scope/Resource filters, Schedule Downtime modal; Access Restricted verified as `sunny`)
14. `/consumables` (Search, Low Stock Only toggle, Resource filter, Add Consumable modal; read-only enforcement verified as `sunny`)
15. `/analytics` (5 KPI cards, 4 Recharts visualizations, Top Users Leaderboard, From/To/Resource filters, Refresh, Export Bookings CSV, Export Usage CSV; Access Denied verified as `sunny`)

---

## Section 3: Functional Testing Results

| Module | Functionality | Status | Remarks |
|---|---|---|---|
| **Authentication** | Unauthenticated route protection | **PASS** | `/`, `/dashboard`, `/resources`, `/my-bookings` redirect to `/login`. |
| **Authentication** | Wrong credentials rejection | **PASS** | `POST /api/accounts/login/ [400]` displays `"Invalid credentials provided."`. |
| **Authentication** | User `sunny` login & redirect | **PASS** | `POST /api/accounts/login/ [200]`, lands on `/dashboard` as Student. |
| **Authentication** | Role Dropdown login (`Administrator`) | **PASS** | Selecting `Administrator` auto-fills credentials and logs in cleanly (`200 OK`). |
| **Authentication** | View switches (`Forgot Password?`, `Register here.`) | **PASS** | Views switch cleanly without JS errors. Actual password-reset token submission **NOT TESTED** in browser to preserve `sunny` credentials (verified in `accounts/tests.py`). |
| **Authentication** | Logout & session termination | **PASS** | `POST /api/accounts/logout/ [200]`, clears token and redirects to `/login`. |
| **Dashboard** | KPI cards & Recent Activity | **PASS** | Displays live counts (`Total Resources: 8`, `Available Resources: 8`, etc.) and recent activity. |
| **Dashboard** | Health check button (`/api/health/`) | **PASS** | Returns `200 OK` (`API Healthy (200 OK)`). |
| **Dashboard** | Notification bell & sidebar navigation | **PASS** | Fetches `GET /api/accounts/notifications/ [200]`; sidebar links scoped strictly by role. |
| **Resources (M1)** | Catalogue listing, search, category pills, multi-filters | **PASS** | Search (`Quantum`), Category (`Computer Laboratory`), Status (`Available`), Capacity (`50`), and Reset Filters all trigger `200` API queries and update UI accurately. |
| **Resources (M1)** | Resource details & custodian status toggle | **PASS** | View details, `Edit Details` modal open/close, and `Available` <-> `Reserved` status toggle (`PATCH /api/resources/1/ [200]`) verified. Resource creation/deletion in DB **NOT TESTED** live to avoid cluttering data (verified in `resources/tests.py`). |
| **Bookings & GiST (M3)** | FullCalendar rendering & navigation | **PASS** | Week/Day/Month/Prev/Next/Today buttons and maintenance events render cleanly. |
| **Bookings & GiST (M3)** | Validation & operating hours (IST local time) | **PASS** | After timezone fix (`Asia/Kolkata` + `timezone.localtime()`), default `09:00–11:00 IST` morning booking succeeds (`201 Created`); empty purpose and `end <= start` validation properly block invalid submissions. |
| **Bookings & GiST (M3)** | Double-booking prevention (`btree_gist` 409) | **PASS** | Overlapping slot submission returned `HTTP 409` with PostgreSQL `btree_gist` conflict alert banner. |
| **Bookings (M3)** | My Bookings filters, `.ics` export & cancellation | **PASS** | After `.ics` auth fix and `#staff-scan-button` fix: `Export (.ics)` & `Add to Calendar` both download `.ics` with `200 OK`; cancellation releases PostgreSQL slot (`200 OK`); `Desk Check-In` navigates to `/check-in`. |
| **Approvals (M5)** | Approvals queue & role restriction | **PARTIALLY WORKING** | `sunny` sees `Restricted Access`; Admin switches `Pending Queue` / `All Scope Bookings` (`200 OK`). Live `Approve`/`Reject` button click on a pending booking was **NOT TESTED** in Chrome because seeded resources auto-approved bookings (`0 pending` in DB); verified in `bookings/tests.py`. |
| **Permission Slips (M10)** | Submission form & Verification UI | **PARTIALLY WORKING** | Form fields, required file check, `/permission-slips/verify` status tabs/search, and `sunny` access denial verified. Actual browser file upload & Review/Verify/Reject/Allocate click-through **NOT TESTED** in Chrome due to MCP `upload_file` sandbox error (`Access denied: path ... is not within any of the configured workspace roots`). Full 6-test backend lifecycle (`permissionslips/tests.py`) passed `6/6 OK`. |
| **Check-In / Check-Out (M6)** | Check-in desk filters, search, manual check-in & check-out | **PASS** | After fixing missing `Q` import and timezone formatting: Search (`sunny`, `252`, `nomatch`) returns `200 OK`; Check In transitions `#252` -> `Checked In` (`200`); Check Out transitions `#252` -> `Completed` (`200`); early student Check In displays local IST window time. |
| **Timetable (M4)** | Schedule listing, CSV template download, mode tabs | **PASS** | `Sample CSV Template` download, `File Upload`/`Paste CSV` toggles, and `sunny` restriction verified. Live CSV import mutation **NOT TESTED** to keep local DB clean (verified in `bookings/tests.py`). |
| **Maintenance (M7)** | Blackout windows list, filters, schedule modal | **PASS** | Kind/Resource filters, `Schedule Downtime` modal open/close, and `sunny` restriction verified. Creating live blackout cancellation **NOT TESTED** in Chrome to preserve existing bookings (verified in `availability/tests.py`). |
| **Consumables (M8)** | Inventory search, low-stock toggle, filters, add modal | **PASS** | Combined query (`?low_stock=true&search=filament&resource=8`) returned `200 OK`; `Add Consumable` modal opened/closed cleanly; student read-only restriction verified. |
| **Analytics & Reporting (M9)** | KPI cards, Recharts charts, filters & CSV exports | **PASS** | After fixing schema key mismatches in `analytics/page.jsx`: zero crashes, all 5 KPI cards, all 4 charts, Top Users table, Resource filter (`id=7`), `Refresh`, `Export Bookings CSV` (`200`), and `Export Usage CSV` (`200`) all work properly. |
| **Account Profile / User Admin UI** | Frontend profile editing / admin role-management UI | **NOT IMPLEMENTED** | Role badge/details render in Header/Dashboard, and backend has `PATCH /api/accounts/users/<id>/role/`, but no dedicated frontend `/profile` or `/admin/users` management page exists in Next.js (uses Django Admin panel instead). |

---

## Section 4: Button-Level Testing

| Page | Interactive Element / Button | Action Tested | Outcome |
|---|---|---|---|
| `/login` | `Forgot Password?` / `Back to Login.` | Clicked | Switches cleanly to reset screen and back. |
| `/login` | `Register here.` / `Login here.` | Clicked | Switches cleanly to registration screen and back. |
| `/login` | `Keep me logged in` checkbox | Toggled | Checkbox state updates without errors. |
| `/login` | Role Dropdown (`#role-select`) | Selected `Administrator` | Auto-fills `admin` + password cleanly. |
| `/login` | `Login` (`#submit-auth-btn`) | Submitted invalid & valid | Rejects bad password (`400`); authenticates `sunny` & `admin` (`200`). |
| `Header` | Notification Bell (`#notification-bell-btn`) | Clicked | Opens dropdown, triggers `GET /api/accounts/notifications/ [200]`. |
| `Header` | `Logout` (`#logout-btn`) | Clicked | Calls `POST /api/accounts/logout/ [200]`, clears token, navigates to `/login`. |
| `/dashboard` | `Re-check /api/health/` (`#recheck-health-btn`) | Clicked | Calls `GET /api/health/ [200]`, displays `API Healthy (200 OK)`. |
| `/dashboard` | `Browse Campus Catalogue` / `View My Bookings` | Clicked | Navigates cleanly to `/resources` and `/my-bookings`. |
| `/resources` | Search input & Clear button | Typed `"Quantum"`, cleared | Queries `?search=Quantum [200]` and restores list. |
| `/resources` | Category pills + Type/Status/Capacity filters + `Reset Filters` | Selected & reset | Queries `/api/resources/` with filter params `[200]` and resets cleanly. |
| `/resources` | `Add Resource` (`#add-resource-modal-btn`) & `Cancel` | Clicked (Admin) | Opens and closes modal cleanly (`aria-label` added on `×`). |
| `/resources/1` | `Edit Details` (`#edit-resource-btn`) & `Cancel` | Clicked (Admin) | Opens pre-populated edit modal and closes cleanly. |
| `/resources/1` | Custodian Status select (`#custodian-status-select`) | Changed `Available -> Reserved -> Available` | Sends `PATCH /api/resources/1/ [200]` and updates badge. |
| `/resources/1` | `Check Availability & Book` (`#view-availability-btn`) | Clicked | Navigates to `/resources/1/availability`. |
| `/resources/1/availability` | FullCalendar `Day`, `Month`, `Week`, `Next`, `Prev`, `Today` | Clicked | Calendar views and date ranges update cleanly. |
| `/resources/1/availability` | Quick Duration `+1h`, `+2h`, `+3h` | Clicked | Updates End Time input properly. |
| `/resources/1/availability` | `Confirm Booking` (`#submit-booking-btn`) | Default morning, invalid time, valid, & duplicate overlap | Default `09:00–11:00 IST` succeeds (`201`); `end <= start` blocked locally; overlap blocked by PostgreSQL `btree_gist` (`409`). |
| `/my-bookings` | `My Reservations` & `Staff Management` tabs | Clicked (Admin) | Switches between owned and scoped reservations. |
| `/my-bookings` | `All` / `Upcoming` / `Past` & Status `<select>` | Clicked / changed | Filters bookings accurately; empty state shows `"No Bookings Found"`. |
| `/my-bookings` | `Export (.ics)` (`#export-all-ics-btn`) & `Add to Calendar` | Clicked | **Fixed:** Authentic Blob fetch returns `200 OK` without 401 redirect. |
| `/my-bookings` | `Desk Check-In` (`#staff-scan-button`) | Clicked (Admin) | **Fixed:** Cleanly navigates to `/check-in` (no `ReferenceError`). |
| `/my-bookings` | `Check In` (`#checkin-<id>`) on future booking | Clicked (`sunny`) | **Fixed:** Returns `400` with local IST time `(at 08:45 AM)`. |
| `/my-bookings` | `Cancel Booking` & `Yes, Release Slot` | Clicked | Calls `POST /api/bookings/<id>/cancel/ [200]`, updates status & frees slot. |
| `/check-in` | Date input, `Refresh`, Status tabs | Changed / clicked | Filters reservations via `GET /api/bookings/check-in-dashboard/ [200]`. |
| `/check-in` | Search input (`"sunny"`, `"252"`, `"nomatch"`) & Clear `✕` | Typed / cleared | **Fixed:** All queries return `200 OK` (no 500 `NameError`). |
| `/check-in` | `Check In` & `Check Out` (Admin desk on `#252`) | Clicked sequentially | `Check In` -> `200 OK` (`Checked In`); `Check Out` -> `200 OK` (`Completed`). |
| `/approvals` | `Pending Queue` / `All Scope Bookings` | Clicked (Admin) | Fetches `?status=pending` & full scope `[200]`. |
| `/permission-slips` | `+ Submit Permission Slip` & `Cancel` | Clicked (`sunny`) | Opens submission form, tests required file check, closes cleanly. |
| `/permission-slips/verify` | Status tabs (`All Slips`, `Submitted`, etc.) & Search | Clicked / typed | Triggers filtered `GET /api/permission-slips/ [200]`. |
| `/timetable` | `Sample CSV Template`, `Paste CSV` / `File Upload`, `Refresh` | Clicked (Admin) | Downloads sample template, switches input modes, re-fetches `[200]`. |
| `/maintenance` | Kind & Resource dropdowns, `Schedule Downtime`, `Cancel` | Changed / clicked | Filters list cleanly; modal opens and closes cleanly. |
| `/consumables` | Search, `Low Stock Only`, Resource filter, `Add Consumable`, `Cancel` | Interacted | Queries `/api/resources/consumables/ [200]`; modal opens/closes cleanly. |
| `/analytics` | Resource dropdown, Date inputs, `Refresh` | Changed / clicked (Admin) | **Fixed:** Loads dashboard cleanly (`200`), updates charts on filter/refresh. |
| `/analytics` | `Export Bookings CSV` & `Export Usage CSV` | Clicked (Admin) | Both return `200 OK` and download CSV reports. |

---

## Section 5: API Testing

| Method & Endpoint | Triggered By | Status Code (After Fix) | Result |
|---|---|---|---|
| `POST /api/accounts/login/` | Login form (invalid & valid) | `400` (bad pass) / `200` (valid) | **PASS** |
| `POST /api/accounts/logout/` | Header Logout | `200` | **PASS** |
| `GET /api/health/` | Dashboard health check | `200` | **PASS** |
| `GET /api/accounts/dashboard-stats/` | Dashboard load | `200` | **PASS** |
| `GET /api/accounts/notifications/` | Header Bell / mount | `200` | **PASS** |
| `GET /api/resources/types/` | Catalogue load | `200` | **PASS** |
| `GET /api/resources/` (filtered) | Search / category / capacity filters | `200` | **PASS** |
| `GET /api/resources/1/` | Resource detail view | `200` | **PASS** |
| `PATCH /api/resources/1/` | Custodian Status toggle | `200` | **PASS** |
| `GET /api/resources/1/availability/` | Availability FullCalendar | `200` | **PASS** |
| `POST /api/bookings/` | Create morning booking & duplicate overlap | `201` (valid) / `409` (overlap) | **PASS** |
| `GET /api/bookings/` & `GET /api/bookings/manage/` | My Bookings & Approvals | `200` | **PASS** |
| `GET /api/bookings/export.ics` & `/bookings/<id>/export.ics` | `.ics` Export buttons | `200` *(was `401`)* | **PASS** |
| `POST /api/bookings/<id>/cancel/` | Cancel confirmation modal | `200` | **PASS** |
| `GET /api/bookings/check-in-dashboard/?search=...` | Check-In Desk search | `200` *(was `500`)* | **PASS** |
| `POST /api/bookings/252/check-in/` & `check-out/` | Check-In & Check-Out actions | `200` (desk) / `400` (too early) | **PASS** |
| `GET /api/permission-slips/` | Permission slips list & verify filters | `200` | **PASS** |
| `GET /api/bookings/timetable/` | Timetable page | `200` | **PASS** |
| `GET /api/availability/maintenance/` | Maintenance page | `200` | **PASS** |
| `GET /api/resources/consumables/` | Consumables filters | `200` | **PASS** |
| `GET /api/analytics/dashboard/` | Analytics page load & filter refresh | `200` | **PASS** |
| `GET /api/analytics/reports/bookings/export-csv/` | Export Bookings CSV button | `200` | **PASS** |
| `GET /api/analytics/reports/usage/export-csv/` | Export Usage CSV button | `200` | **PASS** |

---

## Section 6: Browser Console Errors

### Initial Audit Pass (Before Fixes)
1. `Uncaught TypeError: Cannot read properties of undefined (reading 'cancellation_rate_pct')` at `app/analytics/page.jsx:301:99` -> **Resolved**
2. `Uncaught ReferenceError: setShowScanModal is not defined` at `app/my-bookings/page.jsx:284:34` -> **Resolved**
3. `Failed to load resource: the server responded with a status of 400 (Bad Request)` for `/_next/image?url=%2Flogo.png&w=48&q=75` -> **Resolved**
4. `Failed to load resource: the server responded with a status of 500 (Internal Server Error)` for `GET /api/bookings/check-in-dashboard/?...&search=nomatch` -> **Resolved**
5. `Failed to load resource: the server responded with a status of 401 (Unauthorized)` on `.ics` `<a href>` downloads -> **Resolved**
6. `[DOM] Input elements should have autocomplete attributes` on `/login` -> **Resolved**

### Post-Fix Re-Test Pass
- **0 uncaught JavaScript / React errors**
- **0 unexpected HTTP 4xx/5xx console errors** (only the intentional negative-test `POST /api/bookings/255/check-in/ [400]` for future booking check-in window validation).

---

## Section 7: Bugs Identified

### Bug 1 — Critical (P0): `/analytics` Page Crashes Completely on Load
1. **Page / Module:** Analytics (`/analytics`, Module M9)
2. **Affected Functionality:** Entire Analytics Dashboard, charts, KPI cards, and CSV export buttons
3. **Expected Behaviour:** Displays 5 KPI summary cards, 4 Recharts charts, Top Users table, and CSV exports.
4. **Actual Behaviour:** React runtime crash: `Uncaught TypeError: Cannot read properties of undefined (reading 'cancellation_rate_pct')`, displaying Next.js error boundary.
5. **Root Cause:** `frontend/app/analytics/page.jsx` read mismatched property names (`performance_rates.cancellation_rate_pct`, `summary.average_utilization_pct`, `utilization`, `utilization_pct`, `bookings_by_resource_type`, `percentage_pct`, `hour_label`, `day_name`, `booking_count`, `total_hours`, `r.code`, `u.email`) that did not match the canonical JSON payload returned by `calculate_analytics_data()` in `backend/bookings/analytics.py`.
6. **Frontend File:** [frontend/app/analytics/page.jsx](file:///d:/Django%20Rpl/frontend/app/analytics/page.jsx)
7. **Backend File / Endpoint:** `GET /api/analytics/dashboard/` ([backend/bookings/analytics.py](file:///d:/Django%20Rpl/backend/bookings/analytics.py))
8. **Fix Implemented:** Aligned `frontend/app/analytics/page.jsx` to exact backend field names (`cancellation_no_show_stats`, `overall_utilization_rate`, `utilization_per_resource`, `utilization_rate`, `bookings_by_type`, `percentage`, `hour`, `day`, `bookings_count`, `hours_booked`, `r.location`) with optional chaining fallbacks.

### Bug 2 — Critical (P0): `/check-in` Search Triggers HTTP 500 Internal Server Error
1. **Page / Module:** Check-in / Check-out Desk (`/check-in`, Module M6)
2. **Affected Functionality:** Search box (`Search user, room, booking ID...`) and Department Head query scoping
3. **Expected Behaviour:** Filters bookings matching booking ID, resource name, username, or purpose.
4. **Actual Behaviour:** Backend crashed with `NameError: name 'Q' is not defined` (HTTP 500), displaying `"HTTP 500: Request failed"`.
5. **Root Cause:** `CheckInDashboardView.get` in `backend/bookings/views.py` used `Q(...)` on lines 949 and 979 without importing `Q` from `django.db.models`.
6. **Frontend File:** [frontend/app/check-in/page.jsx](file:///d:/Django%20Rpl/frontend/app/check-in/page.jsx)
7. **Backend File / Endpoint:** `GET /api/bookings/check-in-dashboard/` ([backend/bookings/views.py](file:///d:/Django%20Rpl/backend/bookings/views.py))
8. **Fix Implemented:** Imported `Q` from `django.db.models` in `backend/bookings/views.py`.

### Bug 3 — High (P1): `/my-bookings` `"Desk Check-In"` Button Crashes with `ReferenceError`
1. **Page / Module:** My Bookings (`/my-bookings`, Staff UI)
2. **Affected Functionality:** `"Desk Check-In"` (`#staff-scan-button`) button
3. **Expected Behaviour:** Navigates staff to the manual Check-in / Check-out Desk (`/check-in`).
4. **Actual Behaviour:** Clicking did nothing visually and threw `Uncaught ReferenceError: setShowScanModal is not defined`.
5. **Root Cause:** Leftover `onClick={() => setShowScanModal(true)}` handler remained after removing QR modals in the prior sprint.
6. **Frontend File:** [frontend/app/my-bookings/page.jsx](file:///d:/Django%20Rpl/frontend/app/my-bookings/page.jsx)
7. **Backend File / Endpoint:** N/A (Frontend-only bug)
8. **Fix Implemented:** Replaced the broken `<button>` with a Next.js `<Link href="/check-in">` preserving `#staff-scan-button`.

### Bug 4 — High (P1): `/my-bookings` `"Export (.ics)"` & `"Add to Calendar"` Return HTTP 401
1. **Page / Module:** My Bookings (`/my-bookings`, M4-Rec)
2. **Affected Functionality:** `"Export (.ics)"` and `"Add to Calendar"` buttons
3. **Expected Behaviour:** Downloads `.ics` calendar file cleanly.
4. **Actual Behaviour:** Browser navigated directly to DRF endpoint without `Authorization: Token ...` header, resulting in HTTP `401 Unauthorized`.
5. **Root Cause:** Components used raw `<a href=...>` links while authentication uses `localStorage` DRF Tokens sent via `Authorization` headers.
6. **Frontend File:** [frontend/app/my-bookings/page.jsx](file:///d:/Django%20Rpl/frontend/app/my-bookings/page.jsx), [frontend/lib/api.js](file:///d:/Django%20Rpl/frontend/lib/api.js)
7. **Backend File / Endpoint:** `GET /api/bookings/export.ics`, `GET /api/bookings/<id>/export.ics` ([backend/bookings/views.py](file:///d:/Django%20Rpl/backend/bookings/views.py))
8. **Fix Implemented:** Added shared `apiBlobRequest()` helper and `api.bookings.downloadAllIcs()` / `downloadBookingIcs(id)` in `frontend/lib/api.js`, and wired buttons to trigger authenticated Blob downloads.

### Bug 5 — High (P1): Morning Bookings Rejected & Check-in Times Shown in UTC Instead of Campus Local Time (IST)
1. **Page / Module:** Booking Creation (`/resources/[id]/availability`) & Check-In Validation (`/my-bookings`)
2. **Affected Functionality:** Operating hours enforcement (`08:00–20:00`) and check-in window error messages
3. **Expected Behaviour:** Selecting default `09:00–11:00` local IST creates a valid booking; check-in messages format times in campus local time (`IST`).
4. **Actual Behaviour:** `09:00–12:00 IST` (`03:30–06:30 UTC`) failed with HTTP 400 `"Booking times fall outside operating hours (08:00-20:00)."` and check-in alert for a `15:00 IST` booking printed UTC `(at 09:15 AM)`.
5. **Root Cause:** `TIME_ZONE = 'UTC'` in `backend/config/settings.py`, and `BookingCreateSerializer` / `check_occ_conflict` / `execute_booking_checkin` evaluated `.time()` and `.strftime()` without `timezone.localtime()`.
6. **Frontend File:** [frontend/app/resources/[id]/availability/page.jsx](file:///d:/Django%20Rpl/frontend/app/resources/%5Bid%5D/availability/page.jsx)
7. **Backend File / Endpoint:** `POST /api/bookings/`, `POST /api/bookings/<id>/check-in/` ([backend/config/settings.py](file:///d:/Django%20Rpl/backend/config/settings.py), [backend/bookings/serializers.py](file:///d:/Django%20Rpl/backend/bookings/serializers.py), [backend/bookings/views.py](file:///d:/Django%20Rpl/backend/bookings/views.py))
8. **Fix Implemented:** Set `TIME_ZONE = config('TIME_ZONE', default='Asia/Kolkata')`, converted datetimes with `timezone.localtime()` during operating-hour validation and attendance timestamp formatting, and updated `test_operating_hours_rejection_and_success` to use `timezone.localtime(timezone.now())`.

### Bug 6 — Medium (P2): Broken `/logo.png` Image Request (HTTP 400) on `/login`
1. **Page / Module:** Login (`/login`)
2. **Affected Functionality:** Brand crest image on login/register/forgot-password screen
3. **Expected Behaviour:** Clean logo render with zero failed network requests.
4. **Actual Behaviour:** `GET /_next/image?url=%2Flogo.png&w=48&q=75` failed with `400 Bad Request` on every `/login` load because `frontend/public/logo.png` does not exist.
5. **Root Cause:** `<Image src="/logo.png">` pointed to a non-existent file.
6. **Frontend File:** [frontend/app/login/page.jsx](file:///d:/Django%20Rpl/frontend/app/login/page.jsx)
7. **Backend File / Endpoint:** N/A
8. **Fix Implemented:** Removed `<Image src="/logo.png">` request and rendered the styled `LPU` crest badge directly; added `autoComplete` attributes on auth inputs.

### Bug 7 — Medium (P2): Permission Slip Modal Errors Hidden Behind Backdrop & Production Media Serving
1. **Page / Module:** Verify Permission Slips (`/permission-slips/verify`) & Media URLs (`config/urls.py`)
2. **Affected Functionality:** Verification / Rejection / Allocation modal validation feedback; serving uploaded slips when `DEBUG=False`
3. **Expected Behaviour:** Validation/API errors (e.g., rejection note < 5 chars) appear inside the active modal; `/media/` files serve cleanly even if `DEBUG=False`.
4. **Actual Behaviour:** Errors updated background `feedback` state obscured behind the `z-50` modal backdrop, and `MEDIA_URL` routing was skipped when `DEBUG=False`.
5. **Root Cause:** Missing modal-scoped error banner and `if settings.DEBUG:` guard around media static serving.
6. **Frontend File:** [frontend/app/permission-slips/verify/page.jsx](file:///d:/Django%20Rpl/frontend/app/permission-slips/verify/page.jsx)
7. **Backend File / Endpoint:** [backend/config/urls.py](file:///d:/Django%20Rpl/backend/config/urls.py)
8. **Fix Implemented:** Added `modalError` state rendered inside Verify, Reject, and Allocate modals (plus client-side `< 5 chars` guard); added fallback `re_path(r'^media/(?P<path>.*)$', serve, ...)` in `config/urls.py`.

### Bug 8 — Low (P3): Hardcoded `"No Resources Found"` EmptyState, Analytics Scope Copy & Mobile Nav Gaps
1. **Pages / Modules:** `EmptyState` across 7 pages (`/my-bookings`, `/approvals`, `/check-in`, `/permission-slips`, `/permission-slips/verify`, `/timetable`, `/consumables`), `ErrorState`, `/analytics` access-denied copy, `Header` mobile menu, unauthenticated `/resources` types call.
2. **Root Cause:** `EmptyState` ignored `title` and `description` props; `ErrorState` ignored `message` prop; `Header.mobileNav` only listed 3 links; `resources/page.jsx` & `resources/[id]/page.jsx` fetched `/resources/types/` before checking `user`.
3. **Fix Implemented:** Updated [EmptyState.jsx](file:///d:/Django%20Rpl/frontend/components/EmptyState.jsx), [ErrorState.jsx](file:///d:/Django%20Rpl/frontend/components/ErrorState.jsx), [Header.jsx](file:///d:/Django%20Rpl/frontend/components/Header.jsx), [ResourceFormModal.jsx](file:///d:/Django%20Rpl/frontend/components/ResourceFormModal.jsx), [approvals/page.jsx](file:///d:/Django%20Rpl/frontend/app/approvals/page.jsx), [maintenance/page.jsx](file:///d:/Django%20Rpl/frontend/app/maintenance/page.jsx), [timetable/page.jsx](file:///d:/Django%20Rpl/frontend/app/timetable/page.jsx), [resources/page.jsx](file:///d:/Django%20Rpl/frontend/app/resources/page.jsx), and [resources/[id]/page.jsx](file:///d:/Django%20Rpl/frontend/app/resources/%5Bid%5D/page.jsx).

---

## Section 8: Fixes Implemented

| File Path | Change Summary |
|---|---|
| `backend/config/settings.py` | Changed default `TIME_ZONE` from `'UTC'` to `config('TIME_ZONE', default='Asia/Kolkata')`. |
| `backend/config/urls.py` | Added fallback `media/` `serve` route when `DEBUG=False`. |
| `backend/bookings/serializers.py` | Evaluated operating hours using `timezone.localtime()` in `BookingCreateSerializer.validate()`. |
| `backend/bookings/views.py` | Imported `Q` from `django.db.models`; used `timezone.localtime()` in recurring hours validation and check-in/out error timestamps. |
| `backend/bookings/tests.py` | Updated `test_operating_hours_rejection_and_success` to build test hours from `timezone.localtime(timezone.now())`. |
| `frontend/lib/api.js` | Added shared `apiBlobRequest` and authenticated `api.bookings.downloadAllIcs()` / `downloadBookingIcs(id)`. |
| `frontend/app/analytics/page.jsx` | Aligned all KPI, Recharts, leaderboard, filter dropdown (`r.location`), and scope subtitle fields with `backend/bookings/analytics.py`. |
| `frontend/app/my-bookings/page.jsx` | Replaced `#staff-scan-button` crash with `<Link href="/check-in">`; switched `.ics` exports to authenticated Blob downloads; set EmptyState title. |
| `frontend/app/login/page.jsx` | Removed missing `/logo.png` image request; added `autoComplete` attributes. |
| `frontend/app/permission-slips/verify/page.jsx` | Added in-modal `modalError` feedback inside Verify, Reject, and Allocate modals plus `aria-label` on close button. |
| `frontend/components/EmptyState.jsx` | Added `title` and `description` prop support (default `"No Records Found"`). |
| `frontend/components/ErrorState.jsx` | Added `title` and `message` prop support alongside `error`. |
| `frontend/components/Header.jsx` | Expanded `mobileNav` to dynamically expose all role-permitted routes. |
| `frontend/components/ResourceFormModal.jsx` | Added `aria-label="Close modal"` on close button. |
| `frontend/app/resources/page.jsx`, `[id]/page.jsx` | Guarded `api.resourceTypes()` with `if (!user) return;`; added EmptyState title on `/resources`. |
| `frontend/app/approvals/page.jsx`, `maintenance/page.jsx`, `timetable/page.jsx` | Added context-appropriate `title` props to `<EmptyState>`. |

---

## Section 9: Retesting Results

### Automated Verification (Post-Fix)
- **Django Backend (`accounts`, `resources`, `availability`, `permissionslips`, `config`):** `54 / 54 PASSED` (`OK`, 329.0s).
- **Django Backend (`bookings`):** `62 / 62 PASSED` (`OK`, 449.6s). **Total Backend: `116 / 116 PASSED`**.
- **Frontend Unit Tests (`npm test --prefix frontend`):** `6 / 6 PASSED`.
- **Frontend ESLint (`npm run lint --prefix frontend`):** `0 errors` (4 pre-existing hook/img warnings).
- **Frontend Production Build (`npm run build --prefix frontend`):** Compiled cleanly (`0 errors`, all 16 routes generated).

### Live Chrome Retesting (`http://localhost:3000`, Hard Cache Bypass)
- **`/login`:** `0` console errors, `0` `/logo.png` 400 errors.
- **`/resources/1/availability` (Default Morning Booking):** `09:00–11:00 IST` succeeded (`POST /api/bookings/ [201]`, Booking `#255`), later cleanly cancelled (`200`).
- **`/my-bookings`:** Check-in alert on future slot printed `(at 08:45 AM)` IST; `Export (.ics)` & `Add to Calendar` both returned `200 OK`; `Desk Check-In` navigated cleanly to `/check-in`; EmptyState displayed `"No Bookings Found"`.
- **`/check-in`:** Search for `"sunny"`, `"252"`, and `"nomatch"` all returned `200 OK` (0 server errors).
- **`/analytics`:** Loaded cleanly with zero TypeErrors; all 5 KPI cards, all 4 Recharts charts, Top Users table, Resource filter (`id=7`), `Refresh`, `Export Bookings CSV` (`200`), and `Export Usage CSV` (`200`) all succeeded.

---

## Section 10: Remaining Issues & Limitations

1. **Permission Slip File Upload & Live Verification/Allocation Click-Through in Chrome (`NOT TESTED` in browser):**
   - Blocked by MCP browser tool sandbox error (`mcp_chrome_devtools_upload_file` returned `Access denied: path ... is not within any of the configured workspace roots`). All 6 automated tests in `permissionslips/tests.py` covering submission, validation, review, verification, rejection, and atomic booking override pass `100%`.
2. **Approvals `Approve` / `Reject` Buttons on Pending Booking (`NOT TESTED` in browser):**
   - Local DB seeded resources had `requires_approval=False`, leaving `0` pending bookings in the Approvals queue during the Chrome test. Queue tabs (`200 OK`) and non-staff blocking were verified in Chrome; `Approve`/`Reject` actions are verified in `bookings/tests.py`.
3. **Production Deployment Pending:**
   - All fixes above are currently verified locally on `http://localhost:3000` and `http://127.0.0.1:8000` and have **not yet been pushed** to GitHub (`origin/master`), Vercel, or Render (awaiting user approval per workflow rules).
   - Note for Render Free Tier: Local filesystem media uploads (`/media/permission_slips/...`) remain ephemeral across container restarts on Render free tier unless backed by persistent disk or cloud object storage (S3/Cloudinary).
4. **Dedicated Profile Editing / User Management Frontend Page (`NOT IMPLEMENTED`):**
   - Role changes (`PATCH /api/accounts/users/<id>/role/`) and user edits are handled via REST API / Django Admin rather than a dedicated Next.js UI screen.

---

## Section 11: Final Project Status

**Assessment: READY FOR UNIVERSITY DEMONSTRATION (after pushing local fixes to GitHub -> Vercel & Render)**

The live Chrome audit uncovered **2 critical crash/500 bugs** (`/analytics` field mismatch crash and `/check-in` missing `Q` import), **3 high-severity functional bugs** (`Desk Check-In` ReferenceError, `.ics` 401 auth omission, and UTC vs IST morning booking rejection), plus **medium/low asset, modal-error, mobile nav, and EmptyState defects**. Every identified defect has been fixed, verified with **122/122 automated tests** (116 Django + 6 Next.js), cleanly built (`next build`), and **re-verified live in Google Chrome with zero console errors**.

Before demonstrating the **deployed** Vercel + Render site to teachers, review and approve pushing these local fixes to `origin/master` so Vercel and Render rebuild with the repaired code (and ensure the teacher demo includes a quick manual check of uploading a permission slip PDF and approving/allocating it since Chrome MCP could not attach local files).
