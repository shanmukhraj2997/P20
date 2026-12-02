# P20 Platform — 4-Member Team Split (Django & Data), Architecture & Viva Preparation Guide

> **Project Title:** Unified Campus Resource, Laboratory & Facility Booking Platform (P20)  
> **Prepared For:** 4-Member University Project Team & Final Viva Presentation  
> **Focus Area:** Django REST Backend, Business Logic, Background Automation & PostgreSQL Data Engineering

---

## Part 1: 4-Person Team Responsibility Division (Django Backend & Data Layer Only)

The Django backend (`backend/`) is divided cleanly across **4 team members**, where each member owns dedicated Django applications, database models, PostgreSQL constraints, API endpoints, and automated test suites.

---

### Member 1 — Authentication, Role-Based Access Control (RBAC), Notifications & Core Config
**Owned Apps:** `backend/accounts/` and `backend/config/`

1. **Database Models Owned (`accounts/models.py`):**
   - **`User`** (extends Django `AbstractUser`): Stores `role`, `department`, `phone_number` across 6 institutional roles:
     - `student` (Student)
     - `faculty` (Faculty / Staff)
     - `custodian` (Resource Custodian)
     - `dept_head` (Department Head)
     - `facility_mgr` (Facility Manager)
     - `admin` (Administrator)
   - **`Notification`**: Stores per-user alerts (`user`, `type`, `title`, `message`, `read`, `created_at`) for approvals, rejections, cancellations, maintenance cancellations, no-show releases, and reminders.
   - **Authentication & Reset Tokens:** `rest_framework.authtoken.models.Token` + Django `default_token_generator` one-time reset tokens.

2. **API Endpoints & Business Logic Owned:**
   - `POST /api/accounts/register/` (`RegisterView`): Unconditionally forces `role = User.ROLE_STUDENT` on public signup to prevent privilege escalation.
   - `POST /api/accounts/login/` & `POST /api/accounts/logout/` (`LoginView`, `LogoutView`): Token auth with dual identity lookup (`student` or `demo_student`).
   - `POST /api/accounts/forgot-password/` & `POST /api/accounts/reset-password/` (`ForgotPasswordView`, `ResetPasswordView`): Token generation, validation, password update, and security notification.
   - `GET /api/accounts/me/`, `GET /api/accounts/roles/`, `PATCH /api/accounts/users/<pk>/role/` (`UserRoleUpdateView` — admin-only role management).
   - `GET /api/accounts/dashboard-stats/` (`DashboardStatsView`): Role-scoped metrics and recent user bookings.
   - `GET /api/accounts/notifications/`, `POST .../read/`, `POST .../mark-all-read/` (`accounts/views.py`, `accounts/notifications.py`).
   - Core Configuration (`config/settings.py`, `config/urls.py`, `config/views.py`): Health check (`/api/health/`), CORS, WhiteNoise static files, `TIME_ZONE = 'Asia/Kolkata'`, and media file routing.

3. **Data Seeding & Tests Owned:**
   - `python backend/manage.py seed_demo_users` ([`seed_demo_users.py`](file:///d:/Django%20Rpl/backend/accounts/management/commands/seed_demo_users.py))
   - `accounts/tests.py` & `config/tests.py`

---

### Member 2 — Resource Catalogue, Consumables Inventory & Availability / Maintenance Engine
**Owned Apps:** `backend/resources/` and `backend/availability/`

1. **Database Models & Constraints Owned:**
   - **`ResourceType`** (`resources/models.py`): Categories (`name`, `description`, `icon`).
   - **`Resource`** (`resources/models.py`): Campus spaces/equipment (`name`, `resource_type`, `description`, `capacity`, `location`, `custodian`, `features` JSONField, `status`, `max_duration_hours`, `requires_approval`, `department`).
     - Includes dynamic `is_under_maintenance` / `effective_status` checking live `Blackout` windows.
   - **`Consumable`** (`resources/models.py`): Lab inventory items (`name`, `unit`, `stock`, `reorder_level`, `resource`).
     - **PostgreSQL Constraint:** `CheckConstraint(check=Q(stock__gte=0), name='consumable_stock_non_negative')` guarantees stock can never go negative.
   - **`AvailabilityRule`** (`availability/models.py`): Daily operating hours (`resource`, `day_of_week`, `start_time`, `end_time`, `active`), defaulting to `08:00–20:00` globally when `resource=None`.
   - **`Blackout` / `MaintenanceWindow`** (`availability/models.py`): Scheduled maintenance, downtime, or campus holidays (`resource`, `start_datetime`, `end_datetime`, `reason`, `kind`, `created_by`, `notes`).

2. **API Endpoints & Business Logic Owned:**
   - `GET/POST /api/resources/`, `GET/PATCH/DELETE /api/resources/<pk>/`, `GET/POST /api/resources/types/` (`resources/views.py`): Search (`name`, `location`, `description`), category filtering, capacity filtering, and custodian/admin RBAC (`resources/permissions.py`).
   - `GET/POST /api/resources/consumables/`, `GET/PATCH/DELETE /api/resources/consumables/<pk>/`, `POST /api/resources/consumables/<pk>/adjust-stock/`: Atomic stock adjustment using `transaction.atomic()` + `select_for_update()`.
   - `GET/POST /api/availability/maintenance/` & `GET/PATCH/DELETE /api/availability/maintenance/<pk>/` (`availability/views.py`): Detects overlapping active bookings, returns `HTTP 409` conflict preview, or atomically cancels overlapping bookings (`cancel_conflicting=True`), releases `BookingSlot`s, restores consumables, and notifies affected users.

3. **Data Seeding & Tests Owned:**
   - `seed_resources` ([`seed_resources.py`](file:///d:/Django%20Rpl/backend/resources/management/commands/seed_resources.py)) & `seed_availability` ([`seed_availability.py`](file:///d:/Django%20Rpl/backend/availability/management/commands/seed_availability.py))
   - `resources/tests.py` & `availability/tests.py`

---

### Member 3 — Conflict-Safe Booking Engine, PostgreSQL GiST Constraints, Approvals & Attendance Lifecycle
**Owned Module:** Core transactional reservation engine inside `backend/bookings/` (`models.py`, `serializers.py`, `views.py`)

1. **Database Models & Constraints Owned (`bookings/models.py`):**
   - **`Booking`**: Reservation header (`requester`, `resource`, `purpose`, `status`, `kind`, `source`, `series`, `timetable_entry`, `checked_in_at`, `checked_in_by`, `checked_out_at`, `checked_out_by`, `reviewed_by`, `reviewed_at`, `decision_note`, `consumables_restored`).
     - Lifecycle states: `pending`, `approved`, `confirmed`, `checked_in`, `completed`, `cancelled`, `rejected`, `no_show`.
   - **`BookingSlot`**: Physical time interval (`booking`, `resource`, `period` as `DateTimeRangeField` / PostgreSQL `tstzrange`, `is_active`).
     - **PostgreSQL `btree_gist` Exclusion Constraint:**
       ```python
       ExclusionConstraint(
           name='prevent_overlapping_booking_slots',
           expressions=[('resource', '='), ('period', '&&')],
           condition=models.Q(is_active=True),
       )
       ```
       Prevents overlapping active time intervals for the same resource at the database kernel level.
   - **`BookingSeries`**: Weekly recurring series metadata (`frequency`, `interval`, `until`, `count`).
   - **`BookingConsumable`**: Links allocated consumables to bookings with `CheckConstraint(quantity__gt=0, name='booking_consumable_quantity_positive')` and `UniqueConstraint(['booking', 'consumable'], name='unique_booking_consumable')`.
   - **`restore_booking_consumables(booking)`**: Row-locked, idempotent helper restoring stock once per cancelled/rejected/no-show booking.

2. **API Endpoints & Business Logic Owned:**
   - `GET /api/resources/<pk>/availability/` (`ResourceAvailabilityView`): Calendar event feed distinguishing My Bookings, Reserved, Official Allocations (`#7c3aed`), and Blackout downtime.
   - `GET/POST /api/bookings/`, `GET /api/bookings/<pk>/`, `POST /api/bookings/<pk>/cancel/` (`BookingListCreateView`, `BookingDetailView`, `BookingCancelView`):
     - Validates past-time rejection, resource status, blackout overlap, max duration cap (`max_duration_hours`), and `Asia/Kolkata` local operating hours (`BookingCreateSerializer`).
     - Atomically creates `Booking` + `BookingSlot` + deducts consumables; translates PostgreSQL `ExclusionViolation` (`pgcode == '23P01'`) into `HTTP 409 Conflict`.
     - Supports weekly recurring booking transactions (`skip_conflicts`).
   - `GET /api/bookings/manage/`, `POST /api/bookings/<pk>/approve/`, `POST /api/bookings/<pk>/reject/`: Staff approval queue and slot/consumable release on rejection.
   - `GET /api/bookings/check-in-dashboard/`, `POST /api/bookings/<pk>/check-in/`, `POST /api/bookings/<pk>/check-out/`: Manual attendance lifecycle (15-min pre-start window, 30-min grace period, staff override, check-out completion releasing active slot).
   - `GET /api/bookings/export.ics` & `GET /api/bookings/<pk>/export.ics`: RFC-5545 calendar export via `icalendar`.

3. **Tests Owned:**
   - Core GiST exclusion, concurrency, recurring, approval, cancellation, consumable reservation, and manual check-in/out tests in `bookings/tests.py`.

---

### Member 4 — Official Permission Slip Verification, Timetable Holds, Celery Automation & Analytics
**Owned Modules:** `backend/permissionslips/` + `bookings/analytics.py`, `bookings/analytics_views.py`, `bookings/tasks.py`, Timetable import (`bookings/views.py`)

1. **Database Models & Constraints Owned:**
   - **`PermissionSlip`** (`permissionslips/models.py`): Unique `reference_number`, `requester`, `resource`, `department`, `purpose`, `start_datetime`, `end_datetime`, `uploaded_document` (validated by `validate_slip_document` for `.pdf`, `.jpg`, `.jpeg`, `.png` <= 10 MB), `issuing_authority_name`, `issuing_authority_designation`, `issue_date`, `verification_status` (`submitted`, `under_review`, `verified`, `rejected`, `allocated`, `cancelled`), `verified_by`, `verified_at`, `linked_booking`, `conflict_override_reason`.
   - **`PermissionSlipAuditLog`** (`permissionslips/models.py`): Immutable audit history (`submitted`, `under_review`, `verified`, `rejected`, `allocated`, `conflict_override_performed`) with performer and timestamp.
   - **`TimetableEntry`** (`bookings/models.py`): Academic course schedule (`resource`, `course_code`, `weekday`, `start_time`, `end_time`, `semester_start`, `semester_end`).

2. **API Endpoints, Background Tasks & Analytics Owned:**
   - **Permission Slip Workflow (`permissionslips/views.py`):**
     - `GET/POST /api/permission-slips/` (`PermissionSlipListCreateView`): Submit official slip (never auto-verified) and notify officials.
     - `GET /api/permission-slips/<pk>/`, `POST .../review/`, `POST .../verify/`, `POST .../reject/`: Role-restricted verification (`dept_head`, `facility_mgr`, `admin`).
     - `GET /api/permission-slips/<pk>/conflicts/`: Inspects overlapping website vs official bookings.
     - `POST /api/permission-slips/<pk>/allocate/` (`PermissionSlipAllocateView`): Atomic priority allocation (`admin`/`facility_mgr` required for override). Deactivates conflicting website `BookingSlot`s (`is_active=False`) **before** inserting the official `BookingSlot`, preserving the GiST exclusion constraint, cancelling displaced bookings with justification, restoring consumables, and notifying affected users.
   - **Timetable Batch Importer (`bookings/views.py`):** `GET /api/timetable/` & `POST /api/timetable/import/` parses UTF-8 CSV course schedules and generates semester holds (`kind='timetable'`) while detecting clashes.
   - **Celery Automation (`bookings/tasks.py`, `config/celery.py`, `process_no_shows.py`):**
     - `release_no_shows`: Periodic Celery Beat task releasing unconfirmed bookings past grace period, restoring consumables, and alerting users.
     - `send_booking_reminders`: Periodic task sending reminders 1 hour before booking start.
   - **Analytics & CSV Reporting (`bookings/analytics.py`, `analytics_views.py`):**
     - `GET /api/analytics/dashboard/`: Role-scoped computation of resource utilization %, booked vs operating hours, category shares, peak hours/weekdays, cancellation & no-show rates, and top users.
     - `GET /api/analytics/reports/bookings/export-csv/` & `usage/export-csv/`: Downloadable CSV reports.

3. **Tests Owned:**
   - `permissionslips/tests.py` (submission, format validation, role scoping, verification, rejection, conflict override).
   - Analytics, timetable import, and no-show release tests in `bookings/tests.py`.

---

## Part 2: Complete Project Folder Structure

```text
D:\Django Rpl\
├── docker-compose.yml                    # 5-container stack (postgres:16, redis:7, backend, celery, frontend)
├── Dockerfile & backend/Dockerfile       # Container image build definitions
├── render.yaml                           # Render PaaS infrastructure-as-code blueprint
├── requirements.txt                      # Python 3.13 dependencies (Django 5.1, DRF, psycopg2, Celery, icalendar)
├── docker/init-db.sql                    # Runs CREATE EXTENSION IF NOT EXISTS btree_gist;
├── .github/workflows/ci.yml              # GitHub Actions CI (backend tests, frontend lint/build, Docker builds)
├── start_servers.bat / stop_servers.bat  # Windows local dev scripts (PostgreSQL 5433, Django 8000, Next 3000)
│
├── backend/                              # Django REST Framework Backend (THE CORE DATA & LOGIC LAYER)
│   ├── manage.py
│   ├── config/                           # Project config, settings, master URLs, health check, Celery setup
│   ├── accounts/                         # User (6 roles), Token auth, Password Reset, Notifications
│   ├── resources/                        # ResourceType, Resource, Consumable (stock >= 0 CheckConstraint)
│   ├── availability/                     # AvailabilityRule (08:00-20:00), Blackout / Maintenance windows
│   ├── bookings/                         # Booking, BookingSlot (GiST ExclusionConstraint), Series,
│   │                                     # TimetableEntry, Check-In/Out, Celery tasks, Analytics & CSV
│   └── permissionslips/                  # Official PermissionSlip upload, verification & priority override
│
└── frontend/                             # Next.js 16 + React 19 + Tailwind CSS v4 Client Portal
    ├── lib/api.js & context/AuthContext.js
    └── app/                              # Routes: /login, /dashboard, /resources, /resources/[id]/availability,
                                          # /my-bookings, /approvals, /check-in, /permission-slips,
                                          # /permission-slips/verify, /maintenance, /timetable, /consumables, /analytics
```

---

## Part 3: System & Database Architecture

### 3.1 Architecture Diagram

```mermaid
flowchart LR
    U["Users (6 Roles)"] --> FE["Next.js Client (API Consumer)"]
    FE -->|"REST JSON + Token Auth"| API["Django REST Framework"]

    subgraph Backend ["Django Backend Applications"]
        A["accounts (Auth & RBAC)"]
        R["resources (Catalogue & Stock)"]
        AV["availability (Rules & Blackouts)"]
        B["bookings (GiST Engine & Desk)"]
        PS["permissionslips (Verify & Override)"]
        AN["analytics & tasks (Reports & Celery)"]
    end

    API --> Backend
    Backend -->|"ORM + select_for_update + tstzrange"| PG[("PostgreSQL + btree_gist")]
    AN <-->|"Broker / Beat Schedule"| RD[("Redis")]
```

### 3.2 End-to-End Request Flow (Creating a Booking)
1. **Authentication:** Client sends `Authorization: Token <hex_token>`. DRF `TokenAuthentication` resolves `request.user`.
2. **Validation (`BookingCreateSerializer`):**
   - Verifies `start_time < end_time` and booking is not in the past.
   - Verifies `resource.status == 'available'` and no overlapping `Blackout`.
   - Enforces `max_duration_hours` (overridable by staff).
   - Converts `start_time`/`end_time` via `timezone.localtime()` (`Asia/Kolkata`) and validates against `AvailabilityRule` operating hours (`08:00–20:00`).
3. **Atomic Transaction (`BookingListCreateView.create`):**
   - Opens `transaction.atomic()`.
   - Locks requested `Consumable` rows via `select_for_update()`, validates stock, deducts quantities.
   - Creates `Booking` (`status='pending'` if `resource.requires_approval` else `'approved'`).
   - Inserts `BookingSlot` with `DateTimeTZRange(start_time, end_time)`.
   - PostgreSQL evaluates `prevent_overlapping_booking_slots` GiST exclusion index.
   - If another concurrent request already claimed an overlapping range, PostgreSQL raises `ExclusionViolation` (`pgcode = '23P01'`), Django rolls back the entire transaction (including consumable deductions!), and the API returns `HTTP 409 Conflict`.

---

## Part 4: Viva Preparation — Key Concepts, Questions & Answers

### 4.1 Quick Facts to Memorize
- **Framework & Stack:** Python 3.13, Django 5.1, DRF 3.15, PostgreSQL (with `btree_gist` extension), Celery + Redis, Next.js 16.
- **Database Extension:** `btree_gist` (needed so PostgreSQL GiST can index scalar `resource_id` (`=`) together with `tstzrange` `period` (`&&`)).
- **Automated Test Coverage:** **116 Django backend tests** + **6 frontend validation tests** (**122 total tests passing**).
- **Check-in Rules:** Manual staff/owner check-in opens **15 minutes before start**, closes after **30-minute grace period** (`CHECKIN_GRACE_PERIOD_MINUTES`); Check-out transitions `checked_in -> completed` and frees active `BookingSlot`.

### 4.2 High-Probability Viva Questions & Answers

1. **Q: How does your system prevent double booking even if 100 students click "Book" at the exact same millisecond?**  
   **A:** We do not rely solely on Python/ORM `if exists()` checks because those suffer from race conditions. Instead, `BookingSlot` uses a PostgreSQL `DateTimeRangeField` (`tstzrange`) guarded by a database-level `ExclusionConstraint` (`prevent_overlapping_booking_slots` using `btree_gist`) on `(resource =, period &&)` where `is_active=True`. PostgreSQL serializes conflicting index writes at the kernel level, raising `ExclusionViolation` (`23P01`), which our view translates into `HTTP 409 Conflict`.

2. **Q: Why did you separate `Booking` and `BookingSlot` into two tables?**  
   **A:** A `Booking` row preserves full audit history forever (requester, status, timestamps, rejection/cancellation notes), even after a reservation ends or is cancelled. `BookingSlot` stores the active time range and has `is_active`. Because our GiST constraint is a partial constraint (`condition=Q(is_active=True)`), setting `is_active=False` on cancellation, rejection, check-out, no-show, or official override immediately frees the slot while keeping historical records intact.

3. **Q: What happens when an Official University Permission Slip conflicts with an existing student booking?**  
   **A:** Uploaded slips start unverified (`submitted`). After verification by an authorized official (`dept_head`, `facility_mgr`, or `admin`), an `admin` or `facility_mgr` can trigger `PermissionSlipAllocateView` with `override=True`. Inside one `transaction.atomic()` block, it locks overlapping `BookingSlot` rows, sets `slot.is_active = False` **first** (releasing the GiST range cleanly), cancels the website bookings with justification, calls `restore_booking_consumables()` idempotently, sends notifications to displaced users, and inserts the new `official_permission` booking + active slot.

4. **Q: How do you prevent negative consumable stock under concurrent requests?**  
   **A:** `Consumable` has a PostgreSQL `CheckConstraint(stock >= 0)`, and every stock deduction or adjustment uses `Consumable.objects.select_for_update()` inside `transaction.atomic()` so concurrent transactions wait for the row lock rather than overselling inventory.

5. **Q: How do you handle no-shows automatically without manual intervention?**  
   **A:** Celery Beat schedules `release_no_shows` in `bookings/tasks.py`. Any approved/confirmed booking past `slot_start + 30 mins` without check-in is atomically marked `no_show`, its `BookingSlot` is deactivated (`is_active=False`), its consumables are restored once (`consumables_restored=True`), and the student is notified.

6. **Q: How is Role-Based Access Control (RBAC) enforced securely?**  
   **A:** Custom `User` enforces 6 roles. Public signup (`RegisterView`) ignores any `role` field in the request and always creates a `student`. Staff endpoints (`/approvals`, `/check-in-dashboard`, `/maintenance`, `/timetable/import`, `/analytics`, `/permission-slips/verify`) check explicit role predicates (`is_custodian_role`, `is_dept_head_role`, `is_facility_mgr_role`, `is_admin_role`) in DRF views and permission classes.
