# Database Documentation — Meridian Procure

Meridian Procure supports **two persistence engines** tailored to each runtime:
1. **Atomic File-Backed JSON Store (`data/`)** used by the live Express server on port `3000` (zero external database setup required).
2. **MySQL 8+ / H2 Relational Schema (`Spring Data JPA` + Hibernate)** configured in the companion Spring Boot backend (`backend-java/`).

---

## 1. Live Runtime Storage (`data/`)

| File / Directory | Purpose |
| --- | --- |
| `data/procurement.json` | Versioned (`CURRENT_SCHEMA_VERSION = 4`) procurement snapshot storing requisitions, POs, vendors, quotations, contracts, budgets, inventory, GRNs, invoices, approval rules, delegations, notifications, audit logs, and activity feed. |
| `data/users.json` | User accounts, roles, department assignments, per-user permissions, active flags, and salted `scrypt` password hashes. |
| `data/sessions.json` | Issued JWT session records (`jti`, `userId`, `expiresAt`, `userAgent`, `revoked`). |
| `data/uploads/` | Uploaded supporting documents (PR attachments, vendor KYC certificates, quote PDFs, contract documents, invoice scans) sanitized by filename/ID. |

All JSON writes use temporary staging files (`*.tmp`) followed by atomic `fs.renameSync` to prevent partial writes.

---

## 2. Relational Database Configuration (`backend-java/`)

Configured in `backend-java/src/main/resources/application.properties`:
- **Primary RDBMS**: MySQL 8+ (`com.mysql.cj.jdbc.Driver`), defaulting to `jdbc:mysql://localhost:3306/meridian_procurement?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true`.
- **In-Memory / Dev Fallback**: H2 database (`com.h2database:h2`) via `DB_DRIVER` / `MYSQL_URL` overrides.
- **DDL Strategy**: `spring.jpa.hibernate.ddl-auto=update` with `spring.jpa.open-in-view=false`.

---

## 3. Core Data Entities & Tables

| Entity (`Java`) | Table Name | Key Fields & Relationships |
| --- | --- | --- |
| `UserAccount` | `user_accounts` | `id` (UUID), `fullName`, `email` (unique), `passwordHash`, `department`, `role` (`ADMIN`, `BUYER`, `APPROVER`, `FINANCE`, `INVENTORY`, `REQUESTER`), `active`, `createdAt`, `lastLoginAt`. |
| `ApprovalRule` | `approval_rules` | `id`, `name`, `minAmount`, `maxAmount`, `requiredRoles` (ordered approval tier list). |
| `ApprovalDelegation` | `approval_delegations` | `id`, `fromUserId`, `fromRole`, `toUserId`, `toUserEmail`, `validUntil`, `active`. |
| `Requisition` | `requisitions` | `id`, `prNumber` (unique), `title`, `department`, `costCenter`, `requester` (`@ManyToOne` `UserAccount`), `preferredVendor` (`@ManyToOne` `Vendor`), `priority`, `status` (`RequisitionStatus`), `neededBy`, `totalAmount`, `linkedPoNumber`, `items` (`@OneToMany` `LineItem`), `approvalSteps` (`@OneToMany` `ApprovalStep`). |
| `ApprovalStep` | `approval_steps` | `id`, `requisition`, `level`, `label`, `requiredRole`, `delegatedToEmail`, `status` (`ApprovalStatus`), `decidedBy`, `decidedAt`, `comment`. |
| `LineItem` | `line_items` | `id`, `requisition`, `purchaseOrder`, `sku`, `description`, `category`, `quantity`, `unit`, `unitPrice`, `requiredDate`, `receivedQuantity`. |
| `Vendor` | `vendors` | `id`, `code` (unique), `name`, `category`, `specialization`, `contactName`, `contactEmail`, `phone`, `address`, `country`, `paymentTerms`, `gstin`, `pan`, `bankAccountName`, `bankAccountNumber`, `bankIfsc`, `bankName`, `leadTimeDays`, `onTimeRate`, `qualityScore`, `ytdSpend`, `status` (`VendorStatus`). |
| `QuotationComparison` | `quotation_comparisons` | `id`, `rfqNumber` (unique), `title`, `department`, `requisitionId`, `status`, `selectedVendorName`, `selectionReason`, `bids` (`@OneToMany` `VendorQuoteBid`). |
| `VendorQuoteBid` | `vendor_quote_bids` | `id`, `comparison`, `vendorName`, `unitPrice`, `quantity`, `discountAmount`, `gstRate`, `shippingCost`, `totalPrice`, `deliveryDays`, `warranty`, `qualityScore`, `evaluatedScore`, `paymentTerms`, `notes`. |
| `PurchaseOrder` | `purchase_orders` | `id`, `poNumber` (unique), `requisition`, `vendor` (`@ManyToOne` `Vendor`), `department`, `costCenter`, `paymentTerms`, `deliveryTerms`, `currency` (`INR`), `status` (`PurchaseOrderStatus`), `matchStatus` (`MatchStatus`), `subtotal`, `discountAmount`, `taxAmount`, `totalAmount`, `invoicedAmount`, `invoiceReference`, `lastDispatchedAt`, `lastDispatchedTo`, `items` (`@OneToMany` `LineItem`). |
| `VendorContract` | `vendor_contracts` | `id`, `contractNumber` (unique), `title`, `vendor`, `annualValue`, `startDate`, `endDate`, `autoRenew`, `slaUptimeOrDelivery`, `deliveryConditions`, `status` (`ContractStatus`). |
| `DepartmentBudget` | `department_budgets` | `id`, `department` (unique), `costCenter` (unique), `owner`, `allocatedAnnual`, `monthlyBudget`, `committedSpend`, `invoicedSpend`. |
| `InventoryItem` | `inventory_items` | `id`, `sku` (unique), `name`, `category`, `unit`, `stockQuantity`, `reorderLevel`, `unitPrice`, `warehouseLocation`, `lastRestockedDate`. |
| `GoodsReceipt` | `goods_receipts` | `id`, `grnNumber` (unique), `poId`, `poNumber`, `vendorName`, `receivedDate`, `receivedBy`, `qualityStatus`, `notes`, `items` (`@OneToMany` `GoodsReceiptItem`). |
| `GoodsReceiptItem` | `goods_receipt_items` | `id`, `goodsReceipt`, `sku`, `description`, `orderedQty`, `receivedQty`, `damagedQty`, `remarks`. |
| `VendorInvoice` | `vendor_invoices` | `id`, `invoiceNumber` (unique), `poId`, `poNumber`, `vendorId`, `vendorName`, `grnNumber`, `invoiceDate`, `dueDate`, `subtotal`, `gstAmount`, `totalAmount`, `paidAmount`, `matchStatus`, `paymentStatus`, `discrepancyNote`, `payments` (`@OneToMany` `PaymentRecord`). |
| `PaymentRecord` | `payment_records` | `id`, `invoice`, `amount`, `method`, `transactionRef`, `paidDate`, `recordedBy`. |
| `AppNotification` | `notifications` | `id`, `timestamp`, `title`, `message`, `category`, `targetRoles`, `relatedCode`. |
| `AuditLog` | `audit_logs` | `id`, `timestamp`, `actorId`, `actorName`, `actorRole`, `entityType`, `entityId`, `action`, `previousValue`, `newValue`. |

---

## 4. Data Integrity & Security Rules

- **Currency Precision**: All monetary amounts use `BigDecimal` (`precision = 15, scale = 2`) in JPA and 2-decimal rounded INR values in Express.
- **Role-Based Masking**: Vendor bank fields (`accountNumber`/`bankAccountNumber`, `ifscCode`/`bankIfsc`, `bankName`) are masked unless the authenticated user holds `Admin`, `Finance`, or `Buyer`.
- **Referential Guards**: Vendors with active POs or contracts cannot be deleted; unapproved/rejected requisitions cannot be converted to POs; invoice payments cannot exceed remaining balance.
