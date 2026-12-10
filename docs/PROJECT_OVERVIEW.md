# Project Overview — Meridian Procure

**Meridian Procure** is an enterprise-grade **Smart Procurement and Purchase Management System** built to govern the end-to-end **Procure-to-Pay (P2P)** lifecycle in **Indian Rupees (`₹ INR`)** with automated **18% GST** tax computation, multi-tier approval routing, vendor compliance controls, and AI-assisted spend analytics.

---

## 1. Project Objectives

- **Centralize Procurement Requests**: Replace manual emails and spreadsheets with structured multi-line Purchase Requisitions (PRs) tied to departments, cost centres, and required delivery dates.
- **Enforce Policy & Budget Governance**: Automate multi-level approval hierarchies based on configurable INR value thresholds and prevent unapproved overspending against Annual/Monthly department caps.
- **Standardize Vendor Compliance & Sourcing**: Maintain verified vendor KYC (`GSTIN`, `PAN`, banking metadata, compliance documents), enforce role-based masking on bank details, block Suspended/Blacklisted suppliers from receiving POs, and score competing bids objectively.
- **Automate Receipt-to-Payment Reconciliation**: Link Purchase Orders (POs), Goods Receipt Notes (GRNs), Inventory stock levels, and Vendor Tax Invoices through automated **3-Way Match** checks before payment disbursement.
- **Provide Actionable Intelligence**: Combine executive spend dashboards and CSV/print reporting with server-side Gemini AI forecasting, requisition drafting, quote evaluation, and grounded procurement Q&A.

---

## 2. Role-Based Access Control (RBAC)

| Role | Primary Responsibilities & Access Scope |
| --- | --- |
| **Admin** | Full system governance, user provisioning/activation/password resets, configurable approval threshold rules, budget overrides, audit log oversight, and unmasked vendor banking view. |
| **Buyer** *(Procurement Officer)* | Vendor onboarding/KYC, quotation comparisons & vendor awards, PR-to-PO conversion, direct PO issuance, PO email dispatch, contract management, and unmasked vendor banking view. |
| **Approver** *(Department Manager)* | Multi-tier PR review, approval/rejection with comments, approval delegation, and department budget adjustments. |
| **Finance** *(Finance Officer)* | Vendor invoice logging, 3-Way Match discrepancy review, NEFT/RTGS/IMPS/Cheque/UPI Corporate payment recording, budget management, and unmasked vendor banking view. |
| **Inventory** *(Inventory Manager)* | SKU catalog creation, stock & reorder-level adjustments, GRN recording with inspection status (`Passed` / `Partial` / `Failed`), and low-stock monitoring. |
| **Requester** *(Employee)* | Creating, editing, submitting, and cancelling own Purchase Requisitions, viewing catalog/contracts, and tracking approval status (supplier bank details remain masked). |

---

## 3. Core Functional Modules

1. **Authentication, Users & Sessions (`AuthView.tsx`, `GovernanceView.tsx`)**
   - JWT authentication, password hashing (`scrypt` in Express / BCrypt in Spring Boot), password change & Admin reset, active session listing and revocation, and full activity/audit trails.
2. **Overview Dashboard (`OverviewView.tsx`)**
   - Live KPI cards, pending action queue for the signed-in role, quick approve/reject/convert-to-PO actions, AI spend insights, and recent workspace activity.
3. **Purchase Requisitions & Multi-Level Approvals (`RequisitionsView.tsx`, `NewRequisitionModal.tsx`)**
   - Multi-item PRs (`Draft`, `Submitted`, `Pending Approval`, `Approved`, `Rejected`, `Cancelled`, `Converted to PO`), duplicate-item detection, file attachments, AI requisition drafting, and configurable approval tiers (`< ₹10,000`, `₹10,000–₹1,00,000`, `> ₹1,00,000`) plus temporary delegations.
4. **Vendor Directory & Smart Quotations (`VendorsQuotesView.tsx`)**
   - Full vendor KYC, performance metrics (on-time delivery & quality score), compliance document uploads, status lifecycle (`Active`, `Pending`, `Suspended`, `Blacklisted`), purchase history, and weighted multi-bid RFQ comparison matrices (`evaluatedScore`, winner selection, and mandatory justification).
5. **Purchase Orders (`PurchaseOrdersView.tsx`)**
   - PO generation from approved PRs or direct Buyer issuance with subtotal, discount, 18% GST, delivery terms, printable PO layout, vendor email dispatch log, status tracking (`Draft` through `Completed`/`Invoiced`), and budget-releasing cancellation.
6. **Contracts & SLAs (`ContractsView.tsx`)**
   - Master Service & Rate Agreements tracking contract value, start/expiry dates, SLA terms, delivery conditions, agreement PDFs, automatic 30-day expiry reminders, 12-month renewals, and quick contract reorder.
7. **Budget & Spend (`BudgetsView.tsx`)**
   - Department and cost-centre budget caps with Annual/Monthly view toggle, committed vs. invoiced spend utilization bars, 85%+ threshold alerts, and interactive cap updates.
8. **Inventory & Goods Receipts (`InventoryView.tsx`)**
   - Warehouse SKU stock levels, reorder-level alerts, manual stock adjustments, and PO-linked GRNs that automatically increment accepted inventory quantities.
9. **Invoices & Payments (`InvoicesView.tsx`)**
   - Vendor invoice capture with PDF attachments, automated 3-Way Match verification (PO vs. GRN vs. Invoice), discrepancy flagging, and multi-mode disbursement history.
10. **Spend Analytics & AI Assistant (`AnalyticsAiView.tsx`)**
    - Department, vendor, category, and monthly PO spend charts, supplier SLA scorecards, CSV export, print-ready reports, AI demand/anomaly forecasting, and conversational assistant grounded in live snapshot data.
