# Setup Guide — Meridian Procure

Follow this guide to install, configure, and run **Meridian Procure** locally—both the primary React + Express web application (port `3000`) and the optional Java Spring Boot backend (port `8080`).

---

## 1. Prerequisites

### Web Application (Required)
- **Node.js 20+** and **npm 10+**
- Optional: **Google Gemini API key** (for AI drafting, quote analysis, forecasting, and assistant chat)

### Companion Java Backend (Optional)
- **JDK 21+**
- **Maven 3.9+**
- **MySQL 8+** (or H2 in-memory driver override for testing)

---

## 2. Environment Configuration

Copy the root template `.env.example` into `.env`:

```bash
cp .env.example .env
```

Configure the environment variables in `.env`:

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional *(needed for AI features)* | Server-side key used by `@google/genai` inside `server/ai.ts`. Never exposed to the browser. |
| `APP_URL` | Optional | Public URL of the deployed app (defaults to local origin during development). |
| `MERIDIAN_JWT_SECRET` | Optional *(recommended in prod)* | Secret string for signing Express JWT tokens (defaults to an ephemeral dev secret if unset). |

---

## 3. Running the Web Application (Port 3000)

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start development server (Express API + Vite SPA)**:
   ```bash
   npm run dev
   ```
   Open **http://localhost:3000** in your browser.

3. **Type-check & build for production**:
   ```bash
   npm run lint
   npm run build
   npm run start
   ```

### First-Time Workspace Initialization
- If `data/users.json` does not exist yet, the **Sign Up** tab automatically initializes the first created account as **Workspace Admin**.
- Subsequent users can self-register as `Requester`, `Buyer`, `Approver`, `Finance`, or `Inventory`, while Admins can create or manage all roles under **Team & Governance**.
- Procurement seed records (departments, budgets, sample vendors, contracts, SKUs, and invoices) are automatically provisioned in `data/procurement.json` on first startup.

---

## 4. Running the Java Spring Boot Backend (Optional, Port 8080)

1. **Configure database and JWT environment variables**:
   ```bash
   export MYSQL_URL="jdbc:mysql://localhost:3306/meridian_procurement?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true"
   export MYSQL_USER="meridian_user"
   export MYSQL_PASSWORD="your_mysql_password"
   export JWT_SECRET="replace-with-a-secure-secret-key-at-least-32-bytes"
   ```
   *(To run without MySQL using H2 in-memory mode, set `MYSQL_URL="jdbc:h2:mem:meridian;DB_CLOSE_DELAY=-1"`, `MYSQL_USER="sa"`, `MYSQL_PASSWORD=""`, and `DB_DRIVER="org.h2.Driver"`.)*

2. **Build and launch**:
   ```bash
   cd backend-java
   mvn spring-boot:run
   ```

3. **Verify API & Swagger Docs**:
   - Base URL: `http://localhost:8080`
   - OpenAPI Spec: `http://localhost:8080/v3/api-docs`
   - Swagger UI: `http://localhost:8080/swagger-ui.html`

---

## 5. Troubleshooting

- **AI features return an error**: Ensure `GEMINI_API_KEY` is set in `.env` or your hosting environment secrets before starting `npm run dev`.
- **Port 3000 already in use**: Stop any existing Node process bound to port `3000` and rerun `npm run dev`.
- **Resetting local JSON data**: Stop the server and remove `data/procurement.json`, `data/users.json`, and `data/sessions.json` to reinitialize a clean workspace.
