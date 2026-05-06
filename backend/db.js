// backend/db.js - SQLite Database Setup
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '../data');
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

const db = new Database(path.join(DB_DIR, 'billflow.db'));

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ============================================================
// SCHEMA
// ============================================================
db.exec(`
  -- Organizations (each org is a separate billing workspace)
  CREATE TABLE IF NOT EXISTS organizations (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    email       TEXT,
    phone       TEXT,
    address     TEXT,
    city        TEXT,
    state       TEXT DEFAULT 'Tamil Nadu',
    country     TEXT DEFAULT 'India',
    pincode     TEXT,
    gstin       TEXT,
    pan         TEXT,
    logo_url    TEXT,
    currency    TEXT DEFAULT 'INR',
    inv_prefix  TEXT DEFAULT 'INV-',
    next_inv_no INTEGER DEFAULT 1,
    default_notes TEXT DEFAULT 'Thank you for your business.',
    default_terms TEXT DEFAULT 'Payment due within 30 days.',
    created_at  TEXT DEFAULT (date('now'))
  );

  -- Users (can belong to one org, with a role)
  CREATE TABLE IF NOT EXISTS users (
    id           TEXT PRIMARY KEY,
    org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    email        TEXT NOT NULL UNIQUE,
    password     TEXT NOT NULL,
    role         TEXT NOT NULL DEFAULT 'member',  -- owner | admin | member
    is_active    INTEGER DEFAULT 1,
    last_login   TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
  );

  -- Customers
  CREATE TABLE IF NOT EXISTS customers (
    id              TEXT PRIMARY KEY,
    org_id          TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    email           TEXT,
    phone           TEXT,
    address         TEXT,
    city            TEXT,
    state           TEXT,
    country         TEXT DEFAULT 'India',
    pincode         TEXT,
    gstin           TEXT,
    pan             TEXT,
    currency        TEXT DEFAULT 'INR',
    credit_limit    REAL DEFAULT 0,
    notes           TEXT,
    outstanding     REAL DEFAULT 0,
    created_at      TEXT DEFAULT (datetime('now'))
  );

  -- Vendors
  CREATE TABLE IF NOT EXISTS vendors (
    id           TEXT PRIMARY KEY,
    org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    email        TEXT,
    phone        TEXT,
    address      TEXT,
    gstin        TEXT,
    pan          TEXT,
    bank_account TEXT,
    ifsc         TEXT,
    notes        TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
  );

  -- Invoices
  CREATE TABLE IF NOT EXISTS invoices (
    id               TEXT PRIMARY KEY,
    org_id           TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    number           TEXT NOT NULL,
    customer_id      TEXT REFERENCES customers(id) ON DELETE SET NULL,
    customer_name    TEXT NOT NULL,
    date             TEXT NOT NULL,
    due_date         TEXT NOT NULL,
    currency         TEXT DEFAULT 'INR',
    place_of_supply  TEXT,
    status           TEXT DEFAULT 'draft',
    subtotal         REAL DEFAULT 0,
    discount_pct     REAL DEFAULT 0,
    discount_amount  REAL DEFAULT 0,
    tax              REAL DEFAULT 0,
    total            REAL DEFAULT 0,
    notes            TEXT,
    terms            TEXT,
    created_by       TEXT REFERENCES users(id),
    created_at       TEXT DEFAULT (datetime('now'))
  );

  -- Invoice line items
  CREATE TABLE IF NOT EXISTS invoice_items (
    id           TEXT PRIMARY KEY,
    invoice_id   TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    description  TEXT NOT NULL,
    hsn_code     TEXT,
    product_id   TEXT,
    quantity     REAL DEFAULT 1,
    unit_price   REAL DEFAULT 0,
    tax_rate     REAL DEFAULT 18,
    tax_amount   REAL DEFAULT 0,
    amount       REAL DEFAULT 0,
    sort_order   INTEGER DEFAULT 0
  );

  -- Payments
  CREATE TABLE IF NOT EXISTS payments (
    id           TEXT PRIMARY KEY,
    org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    invoice_id   TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    amount       REAL NOT NULL,
    date         TEXT NOT NULL,
    currency     TEXT DEFAULT 'INR',
    method       TEXT DEFAULT 'bank_transfer',
    reference    TEXT,
    notes        TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
  );

  -- Expenses
  CREATE TABLE IF NOT EXISTS expenses (
    id          TEXT PRIMARY KEY,
    org_id      TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    amount      REAL NOT NULL,
    date        TEXT NOT NULL,
    category    TEXT DEFAULT 'other',
    vendor_id   TEXT REFERENCES vendors(id) ON DELETE SET NULL,
    vendor_name TEXT,
    reference   TEXT,
    currency    TEXT DEFAULT 'INR',
    gst_rate    REAL DEFAULT 0,
    notes       TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
  );

  -- Sessions (for persistent login)
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    org_id     TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -- Warranty Claims
  CREATE TABLE IF NOT EXISTS warranty_claims (
    id              TEXT PRIMARY KEY,
    org_id          TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    customer_id     TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    invoice_id      TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    invoice_number  TEXT,
    product_name    TEXT NOT NULL,
    model_number    TEXT,
    issue_description TEXT NOT NULL,
    proof_filename  TEXT,
    proof_data      TEXT,
    status          TEXT DEFAULT 'pending',  -- pending | approved | rejected
    notes           TEXT,
    created_at      TEXT DEFAULT (datetime('now'))
  );

  -- Products / Catalog
  CREATE TABLE IF NOT EXISTS products (
    id                TEXT PRIMARY KEY,
    org_id            TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    unique_id         TEXT,
    name              TEXT NOT NULL,
    sku               TEXT,
    hsn_code          TEXT,
    description       TEXT,
    category          TEXT DEFAULT 'general',
    unit              TEXT DEFAULT 'pcs',
    unit_price        REAL DEFAULT 0,
    purchase_price    REAL DEFAULT 0,
    tax_rate          REAL DEFAULT 18,
    stock_qty         REAL DEFAULT 0,
    low_stock_alert   REAL DEFAULT 5,
    image_url         TEXT,
    brand             TEXT,
    model_number      TEXT,
    -- Warranty
    warranty_type     TEXT DEFAULT 'none',   -- none | manufacturer | seller | extended
    warranty_duration INTEGER DEFAULT 0,     -- months
    warranty_unit     TEXT DEFAULT 'months', -- months | years
    warranty_terms    TEXT,
    -- Guarantee
    guarantee_type    TEXT DEFAULT 'none',   -- none | money_back | satisfaction | performance
    guarantee_duration INTEGER DEFAULT 0,
    guarantee_unit    TEXT DEFAULT 'days',   -- days | months
    guarantee_terms   TEXT,
    is_active         INTEGER DEFAULT 1,
    created_at        TEXT DEFAULT (datetime('now'))
  );
`);

// Migration: add unique_id column if it doesn't exist
try {
  db.exec(`ALTER TABLE products ADD COLUMN unique_id TEXT`);
} catch(e) { /* column already exists */ }

// Migration: add product_id column to invoice_items if it doesn't exist
try {
  db.exec(`ALTER TABLE invoice_items ADD COLUMN product_id TEXT`);
} catch(e) { /* column already exists */ }

// Migration: add vendor_id column to vendors table
try {
  db.exec(`ALTER TABLE vendors ADD COLUMN vendor_id TEXT`);
} catch(e) { /* column already exists */ }

// Migration: add extended vendor fields
try { db.exec(`ALTER TABLE vendors ADD COLUMN company_name TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN contact_person TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN street TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN city TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN state TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN pincode TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN country TEXT DEFAULT 'India'`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN bank_name TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN bank_branch TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE vendors ADD COLUMN status TEXT DEFAULT 'active'`); } catch(e) {}

// Migration: add shipment_status to invoices
try { db.exec(`ALTER TABLE invoices ADD COLUMN shipment_status TEXT DEFAULT 'not_shipped'`); } catch(e) {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN shipment_confirmed_at TEXT`); } catch(e) {}

// Migration: add sku to invoice_items (for receipt display)
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN sku TEXT`); } catch(e) {}
// Migration: add vendor info to invoice_items
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN vendor_id TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN vendor_name TEXT`); } catch(e) {}
// Migration: add vendor approval/shipped status per invoice item
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN vendor_approved INTEGER DEFAULT 0`); } catch(e) {}
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN vendor_approved_at TEXT`); } catch(e) {}

// Migration: vendor documents table
db.exec(`
  CREATE TABLE IF NOT EXISTS vendor_documents (
    id           TEXT PRIMARY KEY,
    org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id    TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    doc_type     TEXT DEFAULT 'other',
    file_data    TEXT,
    file_name    TEXT,
    file_size    INTEGER,
    mime_type    TEXT,
    notes        TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
  );
`);
// Migration: add customer contact to invoices
try { db.exec(`ALTER TABLE invoices ADD COLUMN customer_phone TEXT`); } catch(e) {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN customer_email TEXT`); } catch(e) {}

// Migration: create product_vendors table for tracking vendor-product supply history
db.exec(`
  CREATE TABLE IF NOT EXISTS product_vendors (
    id           TEXT PRIMARY KEY,
    org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    product_id   TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    vendor_id    TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    supply_price REAL DEFAULT 0,
    is_primary   INTEGER DEFAULT 0,
    notes        TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
  );
`);

// Prepared statements
const stmts = {
  // Orgs
  insertOrg: db.prepare(`INSERT INTO organizations (id, name, email, gstin, state, currency, inv_prefix) VALUES (?, ?, ?, ?, ?, ?, ?)`),
  getOrg: db.prepare(`SELECT * FROM organizations WHERE id = ?`),
  updateOrg: db.prepare(`UPDATE organizations SET name=?, email=?, phone=?, address=?, city=?, state=?, pincode=?, gstin=?, pan=?, currency=?, inv_prefix=?, next_inv_no=?, default_notes=?, default_terms=? WHERE id=?`),

  // Users
  insertUser: db.prepare(`INSERT INTO users (id, org_id, name, email, password, role) VALUES (?, ?, ?, ?, ?, ?)`),
  getUserByEmail: db.prepare(`SELECT * FROM users WHERE email = ?`),
  getUserById: db.prepare(`SELECT * FROM users WHERE id = ?`),
  updateLastLogin: db.prepare(`UPDATE users SET last_login = datetime('now') WHERE id = ?`),
  getOrgUsers: db.prepare(`SELECT id, name, email, role, is_active, last_login, created_at FROM users WHERE org_id = ?`),
  updateUser: db.prepare(`UPDATE users SET name=?, email=?, role=? WHERE id=? AND org_id=?`),
  deleteUser: db.prepare(`DELETE FROM users WHERE id=? AND org_id=? AND role != 'owner'`),
  updatePassword: db.prepare(`UPDATE users SET password=? WHERE id=?`),

  // Sessions
  insertSession: db.prepare(`INSERT INTO sessions (token, user_id, org_id, expires_at) VALUES (?, ?, ?, ?)`),
  getSession: db.prepare(`SELECT * FROM sessions WHERE token = ? AND expires_at > datetime('now')`),
  deleteSession: db.prepare(`DELETE FROM sessions WHERE token = ?`),
  cleanSessions: db.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`),

  // Customers
  insertCustomer: db.prepare(`INSERT INTO customers (id, org_id, name, email, phone, address, city, state, country, pincode, gstin, pan, currency, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getCustomers: db.prepare(`SELECT * FROM customers WHERE org_id = ? ORDER BY name`),
  getCustomer: db.prepare(`SELECT * FROM customers WHERE id = ? AND org_id = ?`),
  updateCustomer: db.prepare(`UPDATE customers SET name=?, email=?, phone=?, address=?, city=?, state=?, country=?, pincode=?, gstin=?, pan=?, currency=?, notes=? WHERE id=? AND org_id=?`),
  deleteCustomer: db.prepare(`DELETE FROM customers WHERE id=? AND org_id=?`),
  updateCustomerOutstanding: db.prepare(`UPDATE customers SET outstanding=? WHERE id=?`),

  // Vendors
  insertVendor: db.prepare(`INSERT INTO vendors (id, org_id, vendor_id, name, company_name, contact_person, email, phone, address, street, city, state, pincode, country, gstin, bank_account, ifsc, bank_name, bank_branch, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getVendors: db.prepare(`SELECT * FROM vendors WHERE org_id = ? ORDER BY name`),
  getVendor: db.prepare(`SELECT * FROM vendors WHERE id = ? AND org_id = ?`),
  updateVendor: db.prepare(`UPDATE vendors SET name=?, company_name=?, contact_person=?, email=?, phone=?, address=?, street=?, city=?, state=?, pincode=?, country=?, gstin=?, bank_account=?, ifsc=?, bank_name=?, bank_branch=?, status=?, notes=? WHERE id=? AND org_id=?`),
  deleteVendor: db.prepare(`DELETE FROM vendors WHERE id=? AND org_id=?`),
  getLastVendorId: db.prepare(`SELECT vendor_id FROM vendors WHERE org_id = ? AND vendor_id IS NOT NULL AND vendor_id != '' ORDER BY created_at DESC LIMIT 50`),

  // Vendor Documents
  insertVendorDoc: db.prepare(`INSERT INTO vendor_documents (id, org_id, vendor_id, name, doc_type, file_data, file_name, file_size, mime_type, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getVendorDocs: db.prepare(`SELECT id, org_id, vendor_id, name, doc_type, file_name, file_size, mime_type, notes, created_at FROM vendor_documents WHERE vendor_id = ? AND org_id = ? ORDER BY created_at DESC`),
  getVendorDoc: db.prepare(`SELECT * FROM vendor_documents WHERE id = ? AND org_id = ?`),
  deleteVendorDoc: db.prepare(`DELETE FROM vendor_documents WHERE id = ? AND org_id = ?`),

  // Product Vendors
  insertProductVendor: db.prepare(`INSERT INTO product_vendors (id, org_id, product_id, vendor_id, supply_price, is_primary, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`),
  getProductVendors: db.prepare(`SELECT pv.*, v.name as vendor_name, v.vendor_id as vendor_code, v.email as vendor_email, v.phone as vendor_phone FROM product_vendors pv LEFT JOIN vendors v ON pv.vendor_id = v.id WHERE pv.product_id = ? AND pv.org_id = ? ORDER BY pv.is_primary DESC, pv.created_at DESC`),
  deleteProductVendor: db.prepare(`DELETE FROM product_vendors WHERE id = ? AND org_id = ?`),
  updateProductVendor: db.prepare(`UPDATE product_vendors SET supply_price=?, is_primary=?, notes=? WHERE id=? AND org_id=?`),
  clearPrimaryVendor: db.prepare(`UPDATE product_vendors SET is_primary=0 WHERE product_id=? AND org_id=?`),

  // Invoices
  insertInvoice: db.prepare(`INSERT INTO invoices (id, org_id, number, customer_id, customer_name, customer_phone, customer_email, date, due_date, currency, place_of_supply, status, subtotal, discount_pct, discount_amount, tax, total, notes, terms, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getInvoices: db.prepare(`SELECT * FROM invoices WHERE org_id = ? ORDER BY date DESC`),
  getInvoice: db.prepare(`SELECT * FROM invoices WHERE id = ? AND org_id = ?`),
  updateInvoice: db.prepare(`UPDATE invoices SET customer_id=?, customer_name=?, customer_phone=?, customer_email=?, date=?, due_date=?, currency=?, place_of_supply=?, subtotal=?, discount_pct=?, discount_amount=?, tax=?, total=?, notes=?, terms=? WHERE id=? AND org_id=?`),
  updateInvoiceStatus: db.prepare(`UPDATE invoices SET status=? WHERE id=? AND org_id=?`),
  updateShipmentStatus: db.prepare(`UPDATE invoices SET shipment_status=?, shipment_confirmed_at=? WHERE id=? AND org_id=?`),
  deleteInvoice: db.prepare(`DELETE FROM invoices WHERE id=? AND org_id=?`),
  bumpInvNumber: db.prepare(`UPDATE organizations SET next_inv_no = next_inv_no + 1 WHERE id = ?`),

  // Invoice items
  insertItem: db.prepare(`INSERT INTO invoice_items (id, invoice_id, description, hsn_code, product_id, sku, vendor_id, vendor_name, quantity, unit_price, tax_rate, tax_amount, amount, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getItems: db.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order`),
  deleteItems: db.prepare(`DELETE FROM invoice_items WHERE invoice_id = ?`),
  updateItemVendorApproval: db.prepare(`UPDATE invoice_items SET vendor_approved=?, vendor_approved_at=? WHERE id=? AND invoice_id=?`),

  // Payments
  insertPayment: db.prepare(`INSERT INTO payments (id, org_id, invoice_id, amount, date, currency, method, reference, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getPayments: db.prepare(`SELECT p.*, i.number as invoice_number, i.customer_name FROM payments p LEFT JOIN invoices i ON p.invoice_id = i.id WHERE p.org_id = ? ORDER BY p.date DESC`),
  getPaymentsByInvoice: db.prepare(`SELECT * FROM payments WHERE invoice_id = ?`),
  deletePayment: db.prepare(`DELETE FROM payments WHERE id=? AND org_id=?`),

  // Expenses
  insertExpense: db.prepare(`INSERT INTO expenses (id, org_id, description, amount, date, category, vendor_id, vendor_name, reference, currency, gst_rate, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getExpenses: db.prepare(`SELECT * FROM expenses WHERE org_id = ? ORDER BY date DESC`),
  updateExpense: db.prepare(`UPDATE expenses SET description=?, amount=?, date=?, category=?, vendor_id=?, vendor_name=?, reference=?, currency=?, gst_rate=?, notes=? WHERE id=? AND org_id=?`),
  deleteExpense: db.prepare(`DELETE FROM expenses WHERE id=? AND org_id=?`),

  // Warranty Claims
  insertWarrantyClaim: db.prepare(`INSERT INTO warranty_claims (id, org_id, customer_id, invoice_id, invoice_number, product_name, model_number, issue_description, proof_filename, proof_data, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`),
  getWarrantyClaims: db.prepare(`SELECT * FROM warranty_claims WHERE org_id = ? ORDER BY created_at DESC`),
  getWarrantyClaimsByCustomer: db.prepare(`SELECT * FROM warranty_claims WHERE org_id = ? AND customer_id = ? ORDER BY created_at DESC`),
  updateWarrantyClaimStatus: db.prepare(`UPDATE warranty_claims SET status=?, notes=? WHERE id=? AND org_id=?`),
  deleteWarrantyClaim: db.prepare(`DELETE FROM warranty_claims WHERE id=? AND org_id=?`),

  // Products
  insertProduct: db.prepare(`INSERT INTO products (id, org_id, unique_id, name, sku, hsn_code, description, category, unit, unit_price, purchase_price, tax_rate, stock_qty, low_stock_alert, image_url, brand, model_number, warranty_type, warranty_duration, warranty_unit, warranty_terms, guarantee_type, guarantee_duration, guarantee_unit, guarantee_terms, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  getProducts: db.prepare(`SELECT * FROM products WHERE org_id = ? ORDER BY name`),
  getProduct: db.prepare(`SELECT * FROM products WHERE id = ? AND org_id = ?`),
  updateProduct: db.prepare(`UPDATE products SET name=?, sku=?, hsn_code=?, description=?, category=?, unit=?, unit_price=?, purchase_price=?, tax_rate=?, stock_qty=?, low_stock_alert=?, image_url=?, brand=?, model_number=?, warranty_type=?, warranty_duration=?, warranty_unit=?, warranty_terms=?, guarantee_type=?, guarantee_duration=?, guarantee_unit=?, guarantee_terms=?, is_active=? WHERE id=? AND org_id=?`),
  deleteProduct: db.prepare(`DELETE FROM products WHERE id=? AND org_id=?`),
  updateProductStock: db.prepare(`UPDATE products SET stock_qty=stock_qty+? WHERE id=? AND org_id=?`),
};

// Clean expired sessions periodically
setInterval(() => stmts.cleanSessions.run(), 60 * 60 * 1000);

module.exports = { db, stmts };
