
# Meridian Procure – Smart Procurement and Purchase Management System

<p align="center">

**An Enterprise-Grade Smart Procurement and Purchase Management Platform**

*Digitizing and automating the complete Procure-to-Pay (P2P) lifecycle.*

</p>

---

## 1. Project Overview

**Meridian Procure** is a full-stack, enterprise-grade Smart Procurement and Purchase Management System designed to digitize, automate, and govern the complete **Procure-to-Pay (P2P)** lifecycle.

The platform provides a centralized workspace for managing purchase requisitions, multi-level approvals, vendor onboarding, quotation comparisons, purchase orders, contracts, inventory, goods receipts, invoice matching, payments, and procurement analytics.

It is designed for organizations that require transparent procurement operations, controlled purchasing workflows, financial compliance, and efficient departmental coordination.

The system operates in Indian Rupees (₹ INR), supports automated 18% GST calculations, and implements Role-Based Access Control (RBAC) across six operational roles.

## 2. Key Features

### Authentication and Role-Based Access Control
- JWT-based authentication and authorization.
- Secure password hashing using scrypt.
- User registration and login.
- Active session management.
- Password update functionality.
- Audit logging for important operations.
- Six operational roles:
  - Admin
  - Buyer / Procurement Officer
  - Approver / Department Manager
  - Finance Officer
  - Inventory Manager
  - Employee / Requester
- Role-based access to sensitive vendor banking information.

### Purchase Requisition Management
- Create and manage multi-line purchase requisitions.
- Department and cost-centre mapping.
- Estimated pricing and delivery date management.
- Supporting document attachments.
- Duplicate-request validation.
- Requisition status tracking.

### Multi-Level Approval Workflow
- Configurable approval thresholds.
- Automated approval routing.
- Multi-level approval process.
- Approval and rejection comments.
- Mandatory rejection reasons.
- Notifications to subsequent approvers.
- Temporary approval delegation.

Example approval thresholds:

| Requisition Amount | Approval Configuration |
|---|---|
| Below ₹10,000 | Configurable approval |
| ₹10,000–₹1,00,000 | Configurable approval |
| Above ₹1,00,000 | Configurable approval |

### Vendor Management and KYC
- Centralized vendor registry.
- GSTIN and PAN information.
- Vendor address and product specialization.
- Compliance document management.
- Vendor performance ratings.
- Year-to-date spending tracking.
- Suspended and blacklisted vendor restrictions.
- Restricted access to sensitive banking information.

### Quotation Comparison
- Compare multiple vendor quotations.
- Evaluate unit prices and discounts.
- Calculate GST and shipping charges.
- Compare delivery lead times.
- Evaluate warranty and quality scores.
- Weighted quotation scoring.
- Record vendor selection justifications.

### Purchase Orders and Contract Management
- Generate numbered purchase orders.
- Automatic subtotal and discount calculations.
- Automated 18% GST calculations.
- Grand-total calculation.
- Printable and downloadable purchase orders.
- Vendor email dispatch tracking.
- Contract and SLA management.
- Payment terms and delivery conditions.
- Contract PDF uploads.
- Contract expiry reminders.
- Contract renewal functionality.

### Budget Management
- Annual and monthly budget controls.
- Department-wise budget allocation.
- Budget encumbrance checks.
- Budget utilization monitoring.
- Alerts above 85% utilization.
- Automatic release of committed funds when eligible unreceived purchase orders are cancelled.

### Inventory and Goods Receipt Management
- Goods Receipt Note (GRN) management.
- GRN creation against open purchase orders.
- Quality inspection tracking:
  - Passed
  - Partial
  - Failed
- Automatic SKU stock updates.
- Low-stock notifications.
- Inventory tracking.

### Invoice and Payment Management
- Vendor tax invoice management.
- Purchase Order and GRN matching.
- Automated Three-Way Matching.
- Price and quantity discrepancy detection.
- Payment tracking through:
  - NEFT
  - RTGS
  - IMPS
  - Cheque
  - Corporate UPI

### Analytics and Reporting
- Department-wise spending analytics.
- Top vendor analysis.
- Category-wise spending reports.
- Monthly purchase order trends.
- Interactive dashboards.
- CSV export functionality.
- Print-ready executive summaries.

### AI-Assisted Procurement
Powered by Google's Gemini AI through the `@google/genai` package.

AI capabilities include:
- Natural-language purchase requisition drafting.
- Quotation comparison insights.
- Demand forecasting.
- Spending anomaly detection.
- Procurement question-and-answer assistant.
- AI-assisted procurement recommendations based on workspace records.

## 3. Technology Stack

### Frontend

| Technology | Purpose |
|---|---|
| React 19 | User interface development |
| TypeScript | Type-safe development |
| Vite 8 | Development and build tooling |
| Tailwind CSS v4 | UI styling |
| Lucide Icons | Interface icons |

Additional frontend capabilities:
- Responsive user interface.
- Light and dark theme switching.
- Interactive dashboards.
- Role-based navigation.

### Live Server and API

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | REST API and server |
| TypeScript | Server-side development |
| tsx | TypeScript execution |
| JSON Storage | Persistent application data |
| Gemini AI | AI-assisted procurement |

### Companion Enterprise Java Backend

| Technology | Purpose |
|---|---|
| Java 21 | Backend development |
| Spring Boot 3.3.5 | Application framework |
| Spring Security | Security and authorization |
| Spring Data JPA | Database operations |
| Hibernate | ORM |
| Jakarta Bean Validation | Request validation |
| Maven | Dependency management |
| H2 / MySQL | Database support |
| OpenAPI / Swagger | API documentation |
| JWT | Authentication |

## 4. System Architecture

Meridian Procure consists of a React-based frontend, a Node.js and Express live server, and a companion enterprise Java Spring Boot backend.

```text
                 MERIDIAN PROCURE
                         |
                         |
                 React 19 Frontend
                  TypeScript + Vite
                         |
                         |
                Node.js + Express
                   Live Server
                    Port 3000
                         |
              -----------------------
              |          |          |
          REST APIs   JSON Data   Gemini AI
                     Storage      Integration
                         |
                         |
              Companion Java Backend
                  Spring Boot 3.3.5
                         |
                 Spring Security
                         |
                 Spring Data JPA
                         |
                   H2 / MySQL
```

**Architecture Components:**

- Frontend: Provides the user interface and procurement dashboards.
- Node.js Server: Serves the frontend application and REST APIs.
- JSON Storage: Maintains persistent application data.
- Gemini AI: Provides AI-assisted procurement capabilities.
- Java Backend: Provides a companion enterprise backend implementation with security, validation, database integration, and REST API support.

## 5. Project Structure

```text
Smart-Procurement-and-Purchase-Management-System/
│
├── backend-java/
│   └── Java Spring Boot backend
│
├── data/
│   └── Persistent application data
│
├── server/
│   └── Server-side modules
│
├── src/
│   └── Frontend source code
│
├── .env.example
├── .gitignore
├── index.html
├── metadata.json
├── package.json
├── server.ts
├── tsconfig.json
├── vite.config.ts
├── README.md
└── LICENSE
```

## 6. Installation and Setup

### Prerequisites

Install the following tools:

- Node.js
- npm
- Java Development Kit (JDK) 21 or later
- Apache Maven 3.9 or later
- Git

### Step 1: Clone the Repository

```bash
git clone https://github.com/Rohit-U76/Smart-Procurement-and-Purchase-Management-System-.git
```

### Step 2: Navigate to the Project

```bash
cd Smart-Procurement-and-Purchase-Management-System-
```

### Step 3: Install Frontend Dependencies

```bash
npm install
```

### Step 4: Configure Environment Variables

Use `.env.example` as a reference and configure the required environment variables in your local `.env` file.

Configure the Gemini API key if AI features are required.

**Important:** Never commit actual API keys, passwords, database credentials, or other sensitive information to GitHub.

### Step 5: Start the Application

Check the available scripts in `package.json` and use the appropriate development or start command.

The live server is configured to serve the application and REST APIs on port `3000`.

## 7. Java Spring Boot Backend Setup

The project also includes a companion Java 21 / Spring Boot 3.3.5 backend implementation.

### Navigate to the Backend

```bash
cd backend-java
```

### Run the Backend

Make sure JDK 21+ and Maven 3.9+ are installed.

```bash
mvn spring-boot:run
```

The Java backend runs on port `8080` by default, configurable through `application.properties`.

### Backend API Resources

| Module | Endpoint |
|---|---|
| Requisitions | `/api/requisitions` |
| Purchase Orders | `/api/purchase-orders` |
| Vendors | `/api/vendors` |
| Budgets | `/api/budgets` |

**Backend Base URL:**

```text
http://localhost:8080
```

## 8. Security and Compliance

The platform incorporates several security and governance mechanisms:

- JWT-based authentication.
- Role-Based Access Control (RBAC).
- Password hashing using scrypt in the live server.
- Spring Security in the Java backend.
- Sensitive vendor banking information masking.
- Vendor compliance restrictions.
- Audit logging.
- Requisition approval governance.
- Budget validation and financial controls.

## 9. Business Benefits

Meridian Procure aims to deliver the following benefits:

- Centralized procurement management.
- Reduced manual purchasing activities.
- Improved approval transparency.
- Better vendor evaluation and management.
- Stronger departmental budget control.
- Accurate GST calculations.
- Improved inventory visibility.
- Reduced invoice discrepancies through Three-Way Matching.
- Data-driven procurement decisions.
- AI-assisted procurement operations.

## 10. Future Enhancements

Potential future enhancements include:

- Advanced procurement forecasting.
- Enhanced vendor performance analytics.
- Additional ERP integrations.
- Automated payment gateway integrations.
- Advanced compliance and audit reports.
- Expanded procurement workflow automation.

## 11. Author

**Rohit Umdale**

GitHub: [Rohit-U76](https://github.com/Rohit-U76)

Project: [Meridian Procure – Smart Procurement and Purchase Management System](https://github.com/Rohit-U76/Smart-Procurement-and-Purchase-Management-System-)

## 12. License

This project is licensed under the MIT License. See the `LICENSE` file for details.

---

<p align="center">

**Meridian Procure**

*Smarter Procurement. Better Control. Complete Transparency.*

</p>
