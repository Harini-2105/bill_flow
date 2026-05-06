# BillFlow Pro — Full-Stack Billing Platform

A Zoho Books-inspired billing platform with Node.js backend, SQLite database, and multi-user authentication.

---

## 📁 Project Structure

```
billflow/
├── backend/
│   ├── server.js       ← Express API server (all routes)
│   ├── db.js           ← SQLite schema + prepared statements
│   └── auth.js         ← Auth helpers, session middleware
├── frontend/
│   └── public/
│       ├── index.html  ← Single-page app shell
│       ├── css/
│       │   └── app.css
│       └── js/
│           ├── api.js          ← All API fetch calls
│           ├── utils.js        ← Formatting, helpers, constants
│           ├── components.js   ← Modal, invoice items, shared UI
│           ├── app.js          ← Navigation, routing, boot
│           └── pages/
│               ├── auth.js       ← Login / Register pages
│               ├── dashboard.js  ← Dashboard with KPIs & charts
│               ├── customers.js  ← Customer CRUD
│               ├── vendors.js    ← Vendor CRUD
│               ├── invoices.js   ← Invoice CRUD + preview + print
│               ├── payments.js   ← Payment tracking
│               ├── expenses.js   ← Expense management
│               ├── reports.js    ← P&L, charts, summaries
│               └── settings.js   ← Org settings, team, profile
├── data/               ← Auto-created: billflow.db lives here
└── package.json
```

---

## 🚀 Setup & Running

### Prerequisites
- **Node.js** v18 or higher
- **npm** v8 or higher

### 1. Install Dependencies

```bash
cd billflow
npm install
```

> `better-sqlite3` compiles a native addon. It requires Python and a C++ build toolchain:
> - **macOS**: `xcode-select --install`
> - **Ubuntu/Debian**: `sudo apt install build-essential python3`
> - **Windows**: Install [windows-build-tools](https://www.npmjs.com/package/windows-build-tools)

### 2. Start the Server

```bash
npm start
```

Or for development with auto-reload:

```bash
npm run dev
```

### 3. Open the App

Visit **http://localhost:3000** in your browser.

### 4. Create Your Account

On first visit, click **"Create a free account"** and fill in:
- **Business / Organization Name** — e.g. `Acme Technologies Pvt Ltd`
- **Your Name** — your full name
- **Email** — your login email
- **Password** — min 8 characters

This creates your billing workspace. You are the **owner**.

---

## 🔑 Features

| Module | Features |
|--------|----------|
| **Auth** | Register org, login, logout, change password, session cookies |
| **Multi-user** | Owner can add Admin / Member users per org |
| **Customers** | Full CRUD — GSTIN, PAN, state, outstanding balance tracking |
| **Vendors** | CRUD — bank account, IFSC, GSTIN |
| **Invoices** | Create/edit, line items, GST rates (0/5/12/18/28%), discount %, multi-currency, auto-numbering, Draft→Sent→Paid workflow, preview, print/PDF |
| **Payments** | Record against invoices, multiple methods (UPI, NEFT, cash, card, cheque), auto-updates invoice status |
| **Expenses** | 14 categories, GST rate, vendor linking, reference tracking |
| **Reports** | Revenue vs Expenses chart, P&L summary, invoice breakdown, top customers, expense by category |
| **Settings** | Business info (GSTIN, PAN, address), invoice prefix/numbering, default notes/terms, team management |

---

## 🔒 Security Notes

- Passwords are hashed with **bcrypt** (cost factor 12)
- Sessions stored in SQLite with expiry (7 days)
- All API routes require valid session cookie
- Multi-tenant: all data is isolated per organization (`org_id` on every table)
- Role-based access: **owner** > **admin** > **member**

---

## 🗃️ Database

SQLite database is auto-created at `data/billflow.db` on first run.

### Tables
- `organizations` — billing workspace settings
- `users` — login credentials, linked to one org
- `sessions` — active login sessions with expiry
- `customers`, `vendors`
- `invoices`, `invoice_items`
- `payments`
- `expenses`

---

## ⚙️ Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT`   | `3000`  | Server port (`PORT=8080 npm start`) |

---

## 🖨️ Invoice Printing

Click **Preview** on any invoice, then **Print / PDF**. The browser's native print dialog opens with a clean print stylesheet. Use "Save as PDF" to generate a PDF.

---

## 🧑‍💻 Adding More Users

Only the **owner** can add team members:
1. Go to **Settings → Team Members**
2. Click **Add Member**
3. Enter name, email, temporary password, and role
4. Share credentials with the new user
