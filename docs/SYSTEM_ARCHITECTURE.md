# System Architecture — Meridian Procure

Meridian Procure uses a **dual-runtime modular architecture**: a live **React + Express** application serving the interactive workspace on port `3000`, paired with a **Java 21 / Spring Boot 3.3.5** backend (`backend-java/`) implementing the enterprise relational API contract on port `8080`.

---

## 1. High-Level Architecture

```text
+-------------------------------------------------------------------+
|                   Browser Client (React 19 SPA)                   |
|  - Vite 8 + TypeScript + Tailwind CSS v4 (Light & Dark Themes)    |
|  - JWT held in React memory; workspace theme in localStorage      |
+---------------------------------+---------------------------------+
                                  | REST / JSON (Bearer JWT)
                                  v
+-------------------------------------------------------------------+
|             Live Application Server (server.ts, Port 3000)        |
|  - Express 4 REST API + Vite Dev Middleware / Static dist/        |
|  - server/auth.ts  (HMAC-SHA256 JWT, scrypt hashes, RBAC, sessions)|
|  - server/store.ts (Schema v4, auto-migrations, atomic JSON I/O)  |
|  - server/ai.ts    (@google/genai server-side AI proxy)           |
+---------------------------------+---------------------------------+
                                  |
          +-----------------------+-----------------------+
          v                                               v
+------------------------+                     +--------------------+
|  Local Persistence     |                     | Gemini API         |
|  data/procurement.json |                     | (@google/genai)    |
|  data/users.json       |                     +--------------------+
|  data/sessions.json    |
|  data/uploads/*        |
+------------------------+

=====================================================================
          Companion Enterprise Backend (backend-java/, Port 8080)
=====================================================================
  Spring Boot 3.3.5 + Spring Security (jjwt) + Spring Data JPA
  + Hibernate + Jakarta Validation + Springdoc OpenAPI
  -> Connects to MySQL 8+ (or H2 for local testing)
```

---

## 2. Frontend Components (`src/`)

- **Entry & Shell**: `src/main.tsx` mounts `src/App.tsx`, which manages in-memory authentication state (`authUser`, `authToken`), Light/Dark theme persistence, global search filtering, workflow notifications, profile/password modal, and the 10-tab sidebar layout.
- **Shared Contracts & Formatting**:
  - `src/types/procurement.ts`: Canonical TypeScript interfaces for PRs, POs, Vendors, Quotations, Contracts, Budgets, Inventory, GRNs, Invoices, Payments, Rules, Delegations, Audit Logs, and AI responses.
  - `src/utils/format.ts`: `en-IN` INR currency formatters (`formatCurrency`, `formatCompactCurrency`), date helpers, CSV export (`downloadCsv`), and status text styling.
- **Feature Views (`src/components/`)**:
  - `AuthView.tsx`, `OverviewView.tsx`, `RequisitionsView.tsx`, `NewRequisitionModal.tsx`, `PurchaseOrdersView.tsx`, `VendorsQuotesView.tsx`, `ContractsView.tsx`, `BudgetsView.tsx`, `InventoryView.tsx`, `InvoicesView.tsx`, `AnalyticsAiView.tsx`, `GovernanceView.tsx`.

---

## 3. Live Node/Express Backend (`server.ts` & `server/`)

- **`server.ts`**:
  - Mounts Express JSON body parsing (up to `12mb` for base64 document attachments), authentication middleware (`requireAuth`, `requireRoles`), and 45+ REST endpoints under `/api/*`.
  - Runs automatic 30-day contract expiry sweeps and role-based vendor bank detail masking inside `GET /api/snapshot`.
  - Enforces server-side business invariants (e.g., blocking POs to Suspended/Blacklisted vendors, preventing overpayment on invoices, enforcing budget caps, and validating multi-tier approval order).
  - Serves Vite HMR-disabled middleware in development and `dist/` static assets in production.
- **`server/auth.ts`**:
  - Password hashing via Node `crypto.scryptSync` with random 16-byte per-user salts and constant-time `timingSafeEqual` verification.
  - Signed HS256 JWT tokens with 12-hour expiry, `jti` session tracking, user activation toggles, and session revocation.
- **`server/store.ts`**:
  - Atomic file writes (`tmp` file + `fs.renameSync`) to `data/procurement.json`, schema version tracking (`CURRENT_SCHEMA_VERSION = 4`), non-destructive data migrations, and weighted quotation scoring (`scoreQuoteBids`).
- **`server/ai.ts`**:
  - Calls Google Gemini via `@google/genai` using server-side `process.env.GEMINI_API_KEY` (never exposed to the client) with retry/fallback (`gemini-4-hydrogen` → `gemini-3.1-flash-lite`) for structured JSON requisition drafting, quote evaluation, spend insights, demand forecasting, and snapshot-grounded chat.

---

## 4. Companion Java Spring Boot Backend (`backend-java/`)

Organized under `com.meridian.procurement`:
- **`config/`**: `SecurityConfig.java` (stateless JWT filter chain & method security), `OpenApiConfig.java` (Swagger UI configuration).
- **`security/`**: `JwtService.java`, `JwtAuthenticationFilter.java`.
- **`entity/` & `enums/`**: 20 JPA entities and 7 domain enums mapped to normalized relational tables.
- **`repository/`**: Spring Data `JpaRepository` interfaces with custom queries (`findByDepartment`, `findBySkuIgnoreCase`, etc.).
- **`service/`**: `AuthService.java`, `ApprovalWorkflowService.java`, `ProcurementService.java`, `EnterpriseOperationsService.java` (`@Transactional` business workflows and role-based masking).
- **`controller/` & `dto/`**: 7 REST controllers (`AuthController`, `UserController`, `RequisitionController`, `PurchaseOrderController`, `VendorContractController`, `ApprovalRuleController`, `EnterpriseOperationsController`) with Jakarta `@Valid` request records and `GlobalExceptionHandler`.
