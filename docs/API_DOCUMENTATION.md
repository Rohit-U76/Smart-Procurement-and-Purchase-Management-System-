# API Documentation — Meridian Procure

All protected endpoints require a Bearer JWT in the `Authorization` header:

```http
Authorization: Bearer <jwt_token>
```

Unless noted otherwise, request and response payloads use `application/json`, monetary values are in **INR (`₹`)**, and error responses return `{ "error": "<message>" }` with appropriate HTTP status codes (`400`, `401`, `403`, `404`, `502`).

---

## 1. Authentication, Profile & Users

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server health check. |
| `GET` | `/api/auth/status` | Public | Returns `{ hasUsers: boolean }` to determine initial Admin setup mode. |
| `POST` | `/api/auth/signup` | Public | Registers a user account (first user becomes `Admin`; subsequent self-signups default to non-Admin roles) and returns `{ user, token }`. |
| `POST` | `/api/auth/login` | Public | Authenticates credentials and returns `{ user, token }`. |
| `GET` | `/api/auth/me` | Authenticated | Returns current user profile. |
| `PATCH` | `/api/auth/profile` | Authenticated | Updates current user's `fullName` and `department`. |
| `PATCH` | `/api/auth/password` | Authenticated | Verifies `currentPassword` and updates to `newPassword`. |
| `GET` | `/api/auth/sessions` | Authenticated | Lists active/past sessions (all sessions for `Admin`, own sessions otherwise). |
| `DELETE` | `/api/auth/sessions/:jti` | Authenticated | Revokes a session token. |
| `GET` | `/api/users` | Authenticated | Lists users (full view for `Admin`, masked/summary for non-Admins). |
| `POST` | `/api/users` | `Admin` | Provisions a new user with specified role and permissions. |
| `PATCH` | `/api/users/:id` | `Admin` | Updates role, department, permissions, or `active` status. |
| `POST` | `/api/users/:id/reset-password` | `Admin` | Resets a user's password. |

---

## 2. Snapshot, Attachments & Notifications

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/snapshot` | Authenticated | Returns full procurement state, performs contract 30-day expiry sweep, and masks vendor bank details for non-privileged roles. |
| `POST` | `/api/attachments` | Authenticated | Uploads base64 file metadata/content (`data/uploads/`) and returns attachment metadata. |
| `GET` | `/api/attachments/:id` | Authenticated | Downloads an uploaded attachment securely. |
| `GET` | `/api/notifications` | Authenticated | Lists role-targeted workflow notifications. |
| `PATCH` | `/api/notifications/:id/read` | Authenticated | Marks a notification read for the current user. |
| `PATCH` | `/api/notifications/read-all` | Authenticated | Marks all visible notifications read. |

---

## 3. Purchase Requisitions & Approval Governance

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/requisitions/check-duplicate` | Authenticated | Checks recent requisitions in the same department for matching SKUs/descriptions. |
| `POST` | `/api/requisitions` | Authenticated | Creates a Draft or Pending Approval requisition and builds multi-tier approval steps. |
| `PUT` | `/api/requisitions/:id` | Owner / `Admin` | Edits Draft, Submitted, or Rejected requisitions. |
| `PATCH` | `/api/requisitions/:id/action` | Role-gated | Executes `submit`, `cancel`, `approve`, `reject`, or `convert_to_po`. Blocks PO conversion if unapproved or if vendor is `Suspended`/`Blacklisted`. |
| `GET` | `/api/approval-rules` | Authenticated | Returns configurable INR tier rules and active delegations. |
| `PUT` | `/api/approval-rules` | `Admin` | Updates approval amount tiers and required roles. |
| `POST` | `/api/delegations` | `Admin`, `Approver`, `Buyer`, `Finance` | Creates an approval delegation window. |
| `DELETE` | `/api/delegations/:id` | Owner / `Admin` | Revokes an approval delegation. |

---

## 4. Vendors & Smart Quotations

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/vendors` | `Admin`, `Buyer` | Onboards a supplier with KYC (`gstin`, `pan`, `address`, bank details, documents). |
| `PUT` | `/api/vendors/:id` | `Admin`, `Buyer` | Updates vendor profile, KYC, and compliance attachments. |
| `PATCH` | `/api/vendors/:id/status` | `Admin`, `Buyer` | Changes status (`Active`, `Pending`, `Suspended`, `Blacklisted`, etc.). |
| `DELETE` | `/api/vendors/:id` | `Admin`, `Buyer` | Deletes vendor (blocked if active POs or contracts exist). |
| `POST` | `/api/quotations` | `Admin`, `Buyer` | Creates an RFQ comparison and auto-computes landed totals (with discounts, GST, shipping) and weighted `evaluatedScore`. |
| `PATCH` | `/api/quotations/:id/select` | `Admin`, `Buyer` | Awards winning vendor with mandatory selection justification. |

---

## 5. Purchase Orders, Contracts & Budgets

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/purchase-orders` | `Admin`, `Buyer` | Issues a direct PO (blocked for `Suspended`/`Blacklisted` vendors), applies discount + 18% GST, and encumbers budget. |
| `POST` | `/api/purchase-orders/:id/send` | `Admin`, `Buyer` | Records vendor email dispatch log and transitions PO to `Sent to Vendor`. |
| `PATCH` | `/api/purchase-orders/:id/receive` | `Admin`, `Inventory`, `Finance`, `Buyer` | Updates line-item received counts and 3-Way Match status. |
| `PATCH` | `/api/purchase-orders/:id/status` | `Admin`, `Buyer`, `Inventory`, `Finance` | Transitions PO status (`Acknowledged`, `Completed`, etc.). |
| `PATCH` | `/api/purchase-orders/:id/cancel` | `Admin`, `Buyer` | Cancels an unreceived PO and releases committed department budget. |
| `POST` | `/api/contracts` | `Admin`, `Buyer` | Creates a rate contract with SLA, delivery conditions, and document attachments. |
| `PATCH` | `/api/contracts/:id/action` | `Admin`, `Buyer` | Executes `renew` (+12 months) or `terminate`. |
| `PATCH` | `/api/budgets/:id` | `Admin`, `Finance`, `Approver` | Adjusts `allocatedAnnual` (and derived `monthlyBudget`) for a cost centre. |

---

## 6. Inventory, Goods Receipts (GRN), Invoices & Payments

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/inventory` | `Admin`, `Inventory`, `Buyer` | Adds a new SKU to the warehouse inventory catalog. |
| `PATCH` | `/api/inventory/:id` | `Admin`, `Inventory` | Adjusts stock quantity, reorder threshold, or warehouse location; generates low-stock alerts. |
| `POST` | `/api/goods-receipts` | `Admin`, `Inventory`, `Buyer` | Logs a GRN against a PO, updates PO receipt status, and auto-increments SKU stock quantities. |
| `POST` | `/api/invoices` | `Admin`, `Finance`, `Buyer` | Records a vendor tax invoice, validates 3-Way Match against PO & GRN, and flags variances. |
| `POST` | `/api/invoices/:id/payments` | `Admin`, `Finance` | Logs payment (`NEFT`, `RTGS`, `IMPS`, `Cheque`, `UPI Corporate`), prevents overpayment, and updates `paymentStatus`. |

---

## 7. Server-Side Gemini AI Endpoints

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/ai/draft-requisition` | Authenticated | Converts plain-English need into a structured PR item draft in INR. |
| `POST` | `/api/ai/compare-quotes` | Authenticated | Evaluates competing vendor quotes for total landed cost, risk, and negotiation points. |
| `POST` | `/api/ai/spend-insights` | Authenticated | Generates executive savings, risk, and compliance recommendations from live spend data. |
| `POST` | `/api/ai/forecast` | Authenticated | Produces quarterly spend projections, SKU reorder recommendations, and price anomaly alerts. |
| `POST` | `/api/ai/chat` | Authenticated | Answers procurement questions grounded in the current workspace snapshot. |
