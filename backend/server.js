// backend/server.js
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const { v4: uuid } = require('uuid');
const { stmts } = require('./db');
const { hashPassword, checkPassword, createSession, destroySession, requireAuth, requireAdmin, requireOwner } = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// MIDDLEWARE
// ============================================================
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '../frontend/public')));

// ============================================================
// AUTH ROUTES
// ============================================================

// Register (creates org + owner user)
app.post('/api/auth/register', (req, res) => {
  const { orgName, name, email, password } = req.body;
  if (!orgName || !name || !email || !password)
    return res.status(400).json({ error: 'All fields are required' });
  if (password.length < 8)
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (stmts.getUserByEmail.get(email))
    return res.status(409).json({ error: 'Email already registered' });

  const orgId = uuid();
  const userId = uuid();
  stmts.insertOrg.run(orgId, orgName, email, '', 'Tamil Nadu', 'INR', 'INV-');
  stmts.insertUser.run(userId, orgId, name, email, hashPassword(password), 'owner');
  const token = createSession(userId, orgId);
  res.cookie('bf_session', token, { httpOnly: true, maxAge: 7 * 24 * 3600 * 1000, sameSite: 'lax' });
  res.json({ success: true, user: { id: userId, name, email, role: 'owner' }, orgId });
});

// Login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  const user = stmts.getUserByEmail.get(email);
  if (!user || !checkPassword(password, user.password))
    return res.status(401).json({ error: 'Invalid email or password' });
  if (!user.is_active)
    return res.status(403).json({ error: 'Account has been deactivated' });

  stmts.updateLastLogin.run(user.id);
  const token = createSession(user.id, user.org_id);
  res.cookie('bf_session', token, { httpOnly: true, maxAge: 7 * 24 * 3600 * 1000, sameSite: 'lax' });
  res.json({ success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role }, orgId: user.org_id });
});

// Logout
app.post('/api/auth/logout', (req, res) => {
  destroySession(req.cookies?.bf_session);
  res.clearCookie('bf_session');
  res.json({ success: true });
});

// Session check
app.get('/api/auth/me', requireAuth, (req, res) => {
  const org = stmts.getOrg.get(req.orgId);
  res.json({ user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role }, org });
});

// Change password
app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!checkPassword(currentPassword, req.user.password))
    return res.status(400).json({ error: 'Current password incorrect' });
  if (newPassword.length < 8)
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  stmts.updatePassword.run(hashPassword(newPassword), req.user.id);
  res.json({ success: true });
});

// ============================================================
// ORGANIZATION
// ============================================================
app.get('/api/org', requireAuth, (req, res) => {
  res.json(stmts.getOrg.get(req.orgId));
});

app.put('/api/org', requireAuth, requireAdmin, (req, res) => {
  const { name, email, phone, address, city, state, pincode, gstin, pan, currency, inv_prefix, next_inv_no, default_notes, default_terms } = req.body;
  stmts.updateOrg.run(name, email, phone, address, city, state, pincode, gstin, pan, currency, inv_prefix, next_inv_no, default_notes, default_terms, req.orgId);
  res.json({ success: true });
});

// ============================================================
// TEAM MANAGEMENT
// ============================================================
app.get('/api/team', requireAuth, requireAdmin, (req, res) => {
  res.json(stmts.getOrgUsers.all(req.orgId));
});

app.post('/api/team', requireAuth, requireOwner, (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'All fields required' });
  if (stmts.getUserByEmail.get(email)) return res.status(409).json({ error: 'Email already registered' });
  const validRoles = ['admin', 'staff', 'member'];
  const assignedRole = validRoles.includes(role) ? role : 'member';
  const userId = uuid();
  stmts.insertUser.run(userId, req.orgId, name, email, hashPassword(password), assignedRole);
  res.json({ success: true, id: userId });
});

app.put('/api/team/:id', requireAuth, requireOwner, (req, res) => {
  const { name, email, role } = req.body;
  stmts.updateUser.run(name, email, role, req.params.id, req.orgId);
  res.json({ success: true });
});

app.delete('/api/team/:id', requireAuth, requireOwner, (req, res) => {
  if (req.params.id === req.user.id) return res.status(400).json({ error: 'Cannot delete yourself' });
  stmts.deleteUser.run(req.params.id, req.orgId);
  res.json({ success: true });
});

// ============================================================
// CUSTOMERS
// ============================================================
app.get('/api/customers', requireAuth, (req, res) => {
  res.json(stmts.getCustomers.all(req.orgId));
});

app.post('/api/customers', requireAuth, (req, res) => {
  const { name, email, phone, address, city, state, country, pincode, gstin, pan, currency, notes } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  const id = uuid();
  stmts.insertCustomer.run(id, req.orgId, name, email||'', phone||'', address||'', city||'', state||'', country||'India', pincode||'', gstin||'', pan||'', currency||'INR', notes||'');
  res.json({ success: true, id });
});

app.put('/api/customers/:id', requireAuth, (req, res) => {
  const { name, email, phone, address, city, state, country, pincode, gstin, pan, currency, notes } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  stmts.updateCustomer.run(name, email||'', phone||'', address||'', city||'', state||'', country||'India', pincode||'', gstin||'', pan||'', currency||'INR', notes||'', req.params.id, req.orgId);
  res.json({ success: true });
});

app.delete('/api/customers/:id', requireAuth, requireAdmin, (req, res) => {
  stmts.deleteCustomer.run(req.params.id, req.orgId);
  res.json({ success: true });
});

// Customer detail — purchased products with warranty info
app.get('/api/customers/:id/detail', requireAuth, (req, res) => {
  const db = require('./db').db;
  const customer = stmts.getCustomer.get(req.params.id, req.orgId);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  // Get all invoices for this customer
  const invoices = require('./db').db.prepare(`
    SELECT i.id, i.number, i.date, i.status, i.total, i.currency
    FROM invoices i
    WHERE i.customer_id = ? AND i.org_id = ?
    ORDER BY i.date DESC
  `).all(req.params.id, req.orgId);

  // Get all invoice items with product info
  const purchasedProducts = [];
  invoices.forEach(inv => {
    const items = require('./db').db.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order`).all(inv.id);
    items.forEach(item => {
      const prod = require('./db').db.prepare(`SELECT * FROM products WHERE org_id = ? AND (name = ? OR description = ?) LIMIT 1`).get(req.orgId, item.description, item.description);
      // Calculate warranty/guarantee expiry
      let warrantyStart = inv.date, warrantyExpiry = null, warrantyStatus = 'none';
      let guaranteeStart = inv.date, guaranteeExpiry = null, guaranteeStatus = 'none';
      if (prod && prod.warranty_type !== 'none' && prod.warranty_duration > 0) {
        const start = new Date(inv.date);
        const end = new Date(start);
        if (prod.warranty_unit === 'years') end.setFullYear(end.getFullYear() + prod.warranty_duration);
        else end.setMonth(end.getMonth() + prod.warranty_duration);
        warrantyExpiry = end.toISOString().slice(0, 10);
        warrantyStatus = end >= new Date() ? 'active' : 'expired';
      }
      if (prod && prod.guarantee_type !== 'none' && prod.guarantee_duration > 0) {
        const start = new Date(inv.date);
        const end = new Date(start);
        if (prod.guarantee_unit === 'months') end.setMonth(end.getMonth() + prod.guarantee_duration);
        else end.setDate(end.getDate() + prod.guarantee_duration);
        guaranteeExpiry = end.toISOString().slice(0, 10);
        guaranteeStatus = end >= new Date() ? 'active' : 'expired';
      }
      purchasedProducts.push({
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        invoiceDate: inv.date,
        invoiceStatus: inv.status,
        productName: item.description,
        modelNumber: prod?.model_number || '',
        brand: prod?.brand || '',
        price: item.amount,
        currency: inv.currency,
        quantity: item.quantity,
        warranty: prod && prod.warranty_type !== 'none' ? {
          type: prod.warranty_type,
          duration: prod.warranty_duration,
          unit: prod.warranty_unit,
          terms: prod.warranty_terms,
          startDate: warrantyStart,
          expiryDate: warrantyExpiry,
          status: warrantyStatus
        } : null,
        guarantee: prod && prod.guarantee_type !== 'none' ? {
          type: prod.guarantee_type,
          duration: prod.guarantee_duration,
          unit: prod.guarantee_unit,
          terms: prod.guarantee_terms,
          startDate: guaranteeStart,
          expiryDate: guaranteeExpiry,
          status: guaranteeStatus
        } : null,
      });
    });
  });

  const claims = stmts.getWarrantyClaimsByCustomer.all(req.orgId, req.params.id);
  res.json({ customer, invoices, purchasedProducts, claims });
});

// Warranty Claims
app.get('/api/warranty-claims', requireAuth, (req, res) => {
  res.json(stmts.getWarrantyClaims.all(req.orgId));
});

app.post('/api/warranty-claims', requireAuth, (req, res) => {
  const { customer_id, invoice_id, invoice_number, product_name, model_number, issue_description, proof_filename, proof_data, notes } = req.body;
  if (!customer_id || !product_name || !issue_description) return res.status(400).json({ error: 'Required fields missing' });
  const id = uuid();
  stmts.insertWarrantyClaim.run(id, req.orgId, customer_id, invoice_id||null, invoice_number||'', product_name, model_number||'', issue_description, proof_filename||'', proof_data||'', notes||'');
  res.json({ success: true, id });
});

app.patch('/api/warranty-claims/:id/status', requireAuth, requireAdmin, (req, res) => {
  const { status, notes } = req.body;
  if (!['pending','approved','rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  stmts.updateWarrantyClaimStatus.run(status, notes||'', req.params.id, req.orgId);
  res.json({ success: true });
});

app.delete('/api/warranty-claims/:id', requireAuth, requireAdmin, (req, res) => {
  stmts.deleteWarrantyClaim.run(req.params.id, req.orgId);
  res.json({ success: true });
});

// ============================================================
// VENDORS
// ============================================================
app.get('/api/vendors', requireAuth, (req, res) => {
  res.json(stmts.getVendors.all(req.orgId));
});

app.get('/api/vendors/:id', requireAuth, (req, res) => {
  const vendor = stmts.getVendor.get(req.params.id, req.orgId);
  if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
  res.json(vendor);
});

app.get('/api/vendors/:id/products', requireAuth, (req, res) => {
  try {
    const rows = require('./db').db.prepare(`
      SELECT p.*,
        pv.supply_price,
        pv.is_primary,
        pv.notes as vendor_notes,
        pv.created_at as linked_at
      FROM products p
      INNER JOIN product_vendors pv
        ON pv.product_id = p.id
        AND pv.vendor_id = ?
        AND pv.org_id = ?
      WHERE p.org_id = ?
      GROUP BY p.id
      ORDER BY pv.is_primary DESC, p.name
    `).all(req.params.id, req.orgId, req.orgId);
    res.json(rows);
  } catch(err) {
    console.error('getVendorProducts error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/vendors/:id/expenses', requireAuth, (req, res) => {
  const rows = require('./db').db.prepare(`SELECT * FROM expenses WHERE org_id = ? AND vendor_id = ? ORDER BY date DESC`).all(req.orgId, req.params.id);
  res.json(rows);
});

// Vendor purchase history — join through product_vendors so it works even when
// invoice_items.vendor_id was never populated (the common case)
app.get('/api/vendors/:id/purchase-history', requireAuth, (req, res) => {
  try {
    const rows = require('./db').db.prepare(`
      SELECT
        ii.id          as item_id,
        ii.invoice_id,
        ii.description,
        ii.product_id,
        ii.sku,
        ii.quantity,
        ii.unit_price,
        ii.amount,
        ii.tax_rate,
        ii.tax_amount,
        inv.number     as invoice_number,
        inv.date,
        inv.status     as invoice_status,
        inv.customer_name,
        p.name         as product_name,
        p.category     as product_category
      FROM invoice_items ii
      JOIN invoices inv ON ii.invoice_id = inv.id AND inv.org_id = ?
      LEFT JOIN products p ON ii.product_id = p.id
      WHERE
        -- match by product_vendors link (works for all invoices, old and new)
        ii.product_id IN (
          SELECT product_id FROM product_vendors
          WHERE vendor_id = ? AND org_id = ?
        )
        -- OR direct vendor_id tag on the item (forward-compat)
        OR ii.vendor_id = ?
      ORDER BY inv.date DESC, ii.sort_order
    `).all(req.orgId, req.params.id, req.orgId, req.params.id);
    res.json(rows);
  } catch(err) {
    console.error('getVendorPurchaseHistory error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Vendor supply summary stats
app.get('/api/vendors/:id/summary', requireAuth, (req, res) => {
  try {
    const vendorId = req.params.id;
    const orgId = req.orgId;

    // Products linked via product_vendors
    const productCount = require('./db').db.prepare(`
      SELECT COUNT(DISTINCT p.id) as cnt
      FROM products p
      INNER JOIN product_vendors pv
        ON pv.product_id = p.id AND pv.vendor_id = ? AND pv.org_id = ?
      WHERE p.org_id = ?
    `).get(vendorId, orgId, orgId);

    // Invoice items for this vendor's products (join through product_vendors OR direct tag)
    const invoiceSummary = require('./db').db.prepare(`
      SELECT
        COUNT(*)                       as transaction_count,
        COALESCE(SUM(ii.quantity), 0)  as total_qty,
        COALESCE(SUM(ii.amount),   0)  as total_invoice_amount
      FROM invoice_items ii
      JOIN invoices inv ON ii.invoice_id = inv.id AND inv.org_id = ?
      WHERE
        ii.product_id IN (
          SELECT product_id FROM product_vendors WHERE vendor_id = ? AND org_id = ?
        )
        OR ii.vendor_id = ?
    `).get(orgId, vendorId, orgId, vendorId);

    // Total expense spend for this vendor
    const expenseSummary = require('./db').db.prepare(`
      SELECT
        COUNT(*)                      as expense_count,
        COALESCE(SUM(amount), 0)      as total_expense_amount
      FROM expenses
      WHERE org_id = ? AND vendor_id = ?
    `).get(orgId, vendorId);

    res.json({
      product_count:        productCount?.cnt || 0,
      transaction_count:    (invoiceSummary?.transaction_count || 0) + (expenseSummary?.expense_count || 0),
      total_qty_supplied:   invoiceSummary?.total_qty || 0,
      total_invoice_amount: invoiceSummary?.total_invoice_amount || 0,
      total_expense_amount: expenseSummary?.total_expense_amount || 0,
      total_spend:          (invoiceSummary?.total_invoice_amount || 0) + (expenseSummary?.total_expense_amount || 0),
    });
  } catch(err) {
    console.error('getVendorSummary error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Helper: generate next vendor display ID like VEN-001
function generateVendorId(orgId) {
  const rows = stmts.getLastVendorId.all(orgId);
  let max = 0;
  rows.forEach(r => {
    const n = parseInt((r.vendor_id || '').replace('VEN-', ''), 10);
    if (!isNaN(n) && n > max) max = n;
  });
  return `VEN-${String(max + 1).padStart(3, '0')}`;
}

app.post('/api/vendors', requireAuth, (req, res) => {
  const { name, company_name, contact_person, email, phone, address, street, city, state, pincode, country, gstin, bank_account, ifsc, bank_name, bank_branch, status, notes } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  const id = uuid();
  const vendor_id = generateVendorId(req.orgId);
  stmts.insertVendor.run(
    id, req.orgId, vendor_id,
    name, company_name||'', contact_person||'',
    email||'', phone||'',
    address||'', street||'', city||'', state||'', pincode||'', country||'India',
    gstin||'',
    bank_account||'', ifsc||'', bank_name||'', bank_branch||'',
    status||'active', notes||''
  );
  res.json({ success: true, id, vendor_id });
});

app.put('/api/vendors/:id', requireAuth, (req, res) => {
  const { name, company_name, contact_person, email, phone, address, street, city, state, pincode, country, gstin, bank_account, ifsc, bank_name, bank_branch, status, notes } = req.body;
  stmts.updateVendor.run(
    name, company_name||'', contact_person||'',
    email||'', phone||'',
    address||'', street||'', city||'', state||'', pincode||'', country||'India',
    gstin||'',
    bank_account||'', ifsc||'', bank_name||'', bank_branch||'',
    status||'active', notes||'',
    req.params.id, req.orgId
  );
  res.json({ success: true });
});

app.delete('/api/vendors/:id', requireAuth, requireAdmin, (req, res) => {
  stmts.deleteVendor.run(req.params.id, req.orgId);
  res.json({ success: true });
});

// ── VENDOR DOCUMENTS ──────────────────────────────────────────
app.get('/api/vendors/:id/documents', requireAuth, (req, res) => {
  res.json(stmts.getVendorDocs.all(req.params.id, req.orgId));
});

app.post('/api/vendors/:id/documents', requireAuth, (req, res) => {
  const { name, doc_type, file_data, file_name, file_size, mime_type, notes } = req.body;
  if (!name) return res.status(400).json({ error: 'Document name required' });
  const id = uuid();
  stmts.insertVendorDoc.run(id, req.orgId, req.params.id, name, doc_type||'other', file_data||'', file_name||'', file_size||0, mime_type||'', notes||'');
  res.json({ success: true, id });
});

app.get('/api/vendors/:id/documents/:docId/download', requireAuth, (req, res) => {
  const doc = stmts.getVendorDoc.get(req.params.docId, req.orgId);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (!doc.file_data) return res.status(404).json({ error: 'No file data' });
  const buf = Buffer.from(doc.file_data, 'base64');
  res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${doc.file_name || doc.name}"`);
  res.send(buf);
});

app.delete('/api/vendors/:id/documents/:docId', requireAuth, (req, res) => {
  stmts.deleteVendorDoc.run(req.params.docId, req.orgId);
  res.json({ success: true });
});

// ── INVOICE ITEM VENDOR APPROVAL ─────────────────────────────
app.patch('/api/invoices/:invId/items/:itemId/vendor-approval', requireAuth, (req, res) => {
  const { approved } = req.body;
  const approvedAt = approved ? new Date().toISOString() : null;
  stmts.updateItemVendorApproval.run(approved ? 1 : 0, approvedAt, req.params.itemId, req.params.invId);
  res.json({ success: true });
});

// ── PRODUCT VENDORS ──────────────────────────────────────────
app.get('/api/products/:id/vendors', requireAuth, (req, res) => {
  res.json(stmts.getProductVendors.all(req.params.id, req.orgId));
});

app.post('/api/products/:id/vendors', requireAuth, (req, res) => {
  try {
    const _db = require('./db').db;
    const { vendor_id, supply_price, is_primary, notes } = req.body;
    if (!vendor_id) return res.status(400).json({ error: 'vendor_id required' });
    // Validate that the product belongs to this org
    const product = _db.prepare(`SELECT id FROM products WHERE id = ? AND org_id = ?`).get(req.params.id, req.orgId);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    // Validate that the vendor belongs to this org
    const vendor = _db.prepare(`SELECT id FROM vendors WHERE id = ? AND org_id = ?`).get(vendor_id, req.orgId);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    // Prevent duplicate — check if this vendor is already linked to this product
    const existing = _db.prepare(`SELECT id FROM product_vendors WHERE product_id = ? AND vendor_id = ? AND org_id = ?`).get(req.params.id, vendor_id, req.orgId);
    if (existing) return res.json({ success: true, id: existing.id, duplicate: true });
    const vid = require('uuid').v4();
    if (is_primary) stmts.clearPrimaryVendor.run(req.params.id, req.orgId);
    stmts.insertProductVendor.run(vid, req.orgId, req.params.id, vendor_id, supply_price||0, is_primary?1:0, notes||'');
    res.json({ success: true, id: vid });
  } catch(err) {
    console.error('addProductVendor error:', err);
    res.status(500).json({ error: err.message || 'Failed to link vendor to product' });
  }
});

app.put('/api/products/:id/vendors/:pvid', requireAuth, (req, res) => {
  const { supply_price, is_primary, notes } = req.body;
  if (is_primary) stmts.clearPrimaryVendor.run(req.params.id, req.orgId);
  stmts.updateProductVendor.run(supply_price||0, is_primary?1:0, notes||'', req.params.pvid, req.orgId);
  res.json({ success: true });
});

app.delete('/api/products/:id/vendors/:pvid', requireAuth, (req, res) => {
  stmts.deleteProductVendor.run(req.params.pvid, req.orgId);
  res.json({ success: true });
});

// ============================================================
// INVOICES
// ============================================================
function recalcOutstanding(customerId) {
  if (!customerId) return;
  const invs = stmts.getInvoices.all('').filter ? null : null; // handled below
  const rows = require('./db').db.prepare(`
    SELECT i.id, i.total FROM invoices i
    WHERE i.customer_id = ? AND i.status IN ('sent','overdue')
  `).all(customerId);
  let outstanding = 0;
  rows.forEach(inv => {
    const paid = stmts.getPaymentsByInvoice.all(inv.id).reduce((s, p) => s + p.amount, 0);
    outstanding += Math.max(0, inv.total - paid);
  });
  stmts.updateCustomerOutstanding.run(outstanding, customerId);
}

function checkAndUpdateOverdue() {
  const today = new Date().toISOString().slice(0, 10);
  require('./db').db.prepare(`UPDATE invoices SET status='overdue' WHERE status='sent' AND due_date < ?`).run(today);
}

app.get('/api/invoices', requireAuth, (req, res) => {
  checkAndUpdateOverdue();
  const invoices = stmts.getInvoices.all(req.orgId);
  res.json(invoices);
});

app.get('/api/invoices/:id', requireAuth, (req, res) => {
  const inv = stmts.getInvoice.get(req.params.id, req.orgId);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  const rawItems = stmts.getItems.all(req.params.id);
  // Enrich items with product SKU + vendor if not already stored
  const items = rawItems.map(item => {
    if (item.product_id && !item.sku) {
      const prod = require('./db').db.prepare(`SELECT sku FROM products WHERE id=?`).get(item.product_id);
      if (prod) item.sku = prod.sku || '';
    }
    if (item.product_id && !item.vendor_name) {
      const pv = require('./db').db.prepare(`SELECT v.name as vendor_name FROM product_vendors pv LEFT JOIN vendors v ON pv.vendor_id=v.id WHERE pv.product_id=? AND pv.is_primary=1 LIMIT 1`).get(item.product_id);
      if (pv) item.vendor_name = pv.vendor_name || '';
    }
    return item;
  });
  // Fetch payments for this invoice
  const payments = stmts.getPaymentsByInvoice.all(req.params.id);
  const customer = inv.customer_id ? require('./db').db.prepare(`SELECT phone, email FROM customers WHERE id=?`).get(inv.customer_id) : null;
  if (customer) {
    if (!inv.customer_phone) inv.customer_phone = customer.phone || '';
    if (!inv.customer_email) inv.customer_email = customer.email || '';
  }
  res.json({ ...inv, items, payments });
});

app.post('/api/invoices', requireAuth, (req, res) => {
  const { customer_id, customer_name, customer_phone, customer_email, date, due_date, currency, place_of_supply, items, subtotal, discount_pct, discount_amount, tax, total, notes, terms } = req.body;
  if (!customer_id || !date || !due_date) return res.status(400).json({ error: 'Required fields missing' });

  const org = stmts.getOrg.get(req.orgId);
  const number = (org.inv_prefix || 'INV-') + String(org.next_inv_no || 1).padStart(4, '0');
  const id = uuid();

  stmts.insertInvoice.run(id, req.orgId, number, customer_id, customer_name, customer_phone||'', customer_email||'', date, due_date, currency||'INR', place_of_supply||'', 'draft', subtotal||0, discount_pct||0, discount_amount||0, tax||0, total||0, notes||'', terms||'', req.user.id);
  stmts.bumpInvNumber.run(req.orgId);

  (items || []).forEach((item, idx) => {
    const base = (item.quantity || 0) * (item.unit_price || 0);
    const taxAmt = base * (item.tax_rate || 0) / 100;
    // Fetch SKU and primary vendor from product if product_id given
    let sku = item.sku || '';
    let vendorId = item.vendor_id || null;
    let vendorName = item.vendor_name || '';
    if (item.product_id && !sku) {
      const prod = require('./db').db.prepare(`SELECT sku FROM products WHERE id=?`).get(item.product_id);
      if (prod) sku = prod.sku || '';
    }
    if (item.product_id && !vendorId) {
      const pv = require('./db').db.prepare(`SELECT pv.vendor_id, v.name as vendor_name FROM product_vendors pv LEFT JOIN vendors v ON pv.vendor_id=v.id WHERE pv.product_id=? AND pv.is_primary=1 LIMIT 1`).get(item.product_id);
      if (pv) { vendorId = pv.vendor_id; vendorName = pv.vendor_name || ''; }
    }
    stmts.insertItem.run(uuid(), id, item.description || '', item.hsn_code || '', item.product_id || null, sku, vendorId, vendorName, item.quantity || 1, item.unit_price || 0, item.tax_rate || 18, taxAmt, base + taxAmt, idx);
    if (item.product_id) {
      stmts.updateProductStock.run(-(item.quantity || 0), item.product_id, req.orgId);
    }
  });

  res.json({ success: true, id, number });
});

app.put('/api/invoices/:id', requireAuth, (req, res) => {
  const inv = stmts.getInvoice.get(req.params.id, req.orgId);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  if (inv.status !== 'draft') return res.status(400).json({ error: 'Only draft invoices can be edited' });

  const { customer_id, customer_name, customer_phone, customer_email, date, due_date, currency, place_of_supply, items, subtotal, discount_pct, discount_amount, tax, total, notes, terms } = req.body;
  stmts.updateInvoice.run(customer_id, customer_name, customer_phone||'', customer_email||'', date, due_date, currency, place_of_supply, subtotal||0, discount_pct||0, discount_amount||0, tax||0, total||0, notes||'', terms||'', req.params.id, req.orgId);

  // Restore stock for old items before replacing them
  const oldItems = stmts.getItems.all(req.params.id);
  oldItems.forEach(old => {
    if (old.product_id) {
      stmts.updateProductStock.run(old.quantity, old.product_id, req.orgId);
    }
  });

  stmts.deleteItems.run(req.params.id);
  (items || []).forEach((item, idx) => {
    const base = (item.quantity || 0) * (item.unit_price || 0);
    const taxAmt = base * (item.tax_rate || 0) / 100;
    let sku2 = item.sku || '';
    let vendorId2 = item.vendor_id || null;
    let vendorName2 = item.vendor_name || '';
    if (item.product_id && !sku2) {
      const prod2 = require('./db').db.prepare(`SELECT sku FROM products WHERE id=?`).get(item.product_id);
      if (prod2) sku2 = prod2.sku || '';
    }
    if (item.product_id && !vendorId2) {
      const pv2 = require('./db').db.prepare(`SELECT pv.vendor_id, v.name as vendor_name FROM product_vendors pv LEFT JOIN vendors v ON pv.vendor_id=v.id WHERE pv.product_id=? AND pv.is_primary=1 LIMIT 1`).get(item.product_id);
      if (pv2) { vendorId2 = pv2.vendor_id; vendorName2 = pv2.vendor_name || ''; }
    }
    stmts.insertItem.run(uuid(), req.params.id, item.description || '', item.hsn_code || '', item.product_id || null, sku2, vendorId2, vendorName2, item.quantity || 1, item.unit_price || 0, item.tax_rate || 18, taxAmt, base + taxAmt, idx);
    if (item.product_id) {
      stmts.updateProductStock.run(-(item.quantity || 0), item.product_id, req.orgId);
    }
  });

  res.json({ success: true });
});

app.patch('/api/invoices/:id/status', requireAuth, (req, res) => {
  const { status } = req.body;
  const validStatuses = ['draft', 'sent', 'paid', 'overdue', 'cancelled'];
  if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const inv = stmts.getInvoice.get(req.params.id, req.orgId);
  if (!inv) return res.status(404).json({ error: 'Not found' });
  stmts.updateInvoiceStatus.run(status, req.params.id, req.orgId);
  recalcOutstanding(inv.customer_id);
  res.json({ success: true });
});

app.patch('/api/invoices/:id/shipment', requireAuth, (req, res) => {
  const { shipment_status } = req.body;
  const valid = ['not_shipped','processing','shipped','delivered'];
  if (!valid.includes(shipment_status)) return res.status(400).json({ error: 'Invalid shipment status' });
  const inv = stmts.getInvoice.get(req.params.id, req.orgId);
  if (!inv) return res.status(404).json({ error: 'Not found' });
  const confirmedAt = (shipment_status === 'shipped' || shipment_status === 'delivered') ? new Date().toISOString() : null;
  stmts.updateShipmentStatus.run(shipment_status, confirmedAt, req.params.id, req.orgId);
  res.json({ success: true });
});

// GET receipt by transaction ID
app.get('/api/receipt/search', requireAuth, (req, res) => {
  const { txn_id } = req.query;
  if (!txn_id) return res.status(400).json({ error: 'txn_id required' });
  const clean = txn_id.replace('TXN-','').toLowerCase();
  const payments = require('./db').db.prepare(`SELECT p.*, i.number as invoice_number, i.customer_name, i.customer_phone, i.customer_email, i.total as invoice_total, i.id as invoice_id FROM payments p LEFT JOIN invoices i ON p.invoice_id = i.id WHERE p.org_id=?`).all(req.orgId);
  const match = payments.find(p => p.id.replace(/-/g,'').slice(-8).toUpperCase() === clean.toUpperCase() || ('TXN-'+p.id.replace(/-/g,'').slice(-8).toUpperCase()) === txn_id.toUpperCase());
  if (!match) return res.status(404).json({ error: 'Transaction not found' });
  const items = stmts.getItems.all(match.invoice_id);
  res.json({ payment: match, items });
});

app.delete('/api/invoices/:id', requireAuth, requireAdmin, (req, res) => {
  const inv = stmts.getInvoice.get(req.params.id, req.orgId);
  // Restore stock for all items before deleting
  const oldItems = stmts.getItems.all(req.params.id);
  oldItems.forEach(old => {
    if (old.product_id) {
      stmts.updateProductStock.run(old.quantity, old.product_id, req.orgId);
    }
  });
  stmts.deleteInvoice.run(req.params.id, req.orgId);
  if (inv) recalcOutstanding(inv.customer_id);
  res.json({ success: true });
});

// ============================================================
// PAYMENTS
// ============================================================
app.get('/api/payments', requireAuth, (req, res) => {
  res.json(stmts.getPayments.all(req.orgId));
});

app.post('/api/payments', requireAuth, (req, res) => {
  const { invoice_id, amount, date, currency, method, reference, notes } = req.body;
  if (!amount || amount <= 0) return res.status(400).json({ error: 'Valid amount required' });
  if (!date) return res.status(400).json({ error: 'Date required' });

  const id = uuid();
  stmts.insertPayment.run(id, req.orgId, invoice_id||null, amount, date, currency||'INR', method||'bank_transfer', reference||'', notes||'');

  // Update invoice status
  if (invoice_id) {
    const inv = stmts.getInvoice.get(invoice_id, req.orgId);
    if (inv) {
      const totalPaid = stmts.getPaymentsByInvoice.all(invoice_id).reduce((s, p) => s + p.amount, 0);
      const newStatus = totalPaid >= inv.total ? 'paid' : 'sent';
      stmts.updateInvoiceStatus.run(newStatus, invoice_id, req.orgId);
      recalcOutstanding(inv.customer_id);
    }
  }
  res.json({ success: true, id });
});

app.delete('/api/payments/:id', requireAuth, requireAdmin, (req, res) => {
  const pay = require('./db').db.prepare(`SELECT * FROM payments WHERE id=? AND org_id=?`).get(req.params.id, req.orgId);
  stmts.deletePayment.run(req.params.id, req.orgId);
  if (pay?.invoice_id) {
    const inv = stmts.getInvoice.get(pay.invoice_id, req.orgId);
    if (inv) {
      const totalPaid = stmts.getPaymentsByInvoice.all(pay.invoice_id).reduce((s, p) => s + p.amount, 0);
      stmts.updateInvoiceStatus.run(totalPaid >= inv.total ? 'paid' : inv.due_date < new Date().toISOString().slice(0,10) ? 'overdue' : 'sent', pay.invoice_id, req.orgId);
      recalcOutstanding(inv.customer_id);
    }
  }
  res.json({ success: true });
});

// ============================================================
// EXPENSES
// ============================================================
app.get('/api/expenses', requireAuth, (req, res) => {
  res.json(stmts.getExpenses.all(req.orgId));
});

app.post('/api/expenses', requireAuth, (req, res) => {
  const { description, amount, date, category, vendor_id, vendor_name, reference, currency, gst_rate, notes } = req.body;
  if (!description || !amount || !date) return res.status(400).json({ error: 'Required fields missing' });
  const id = uuid();
  stmts.insertExpense.run(id, req.orgId, description, amount, date, category||'other', vendor_id||null, vendor_name||'', reference||'', currency||'INR', gst_rate||0, notes||'');
  res.json({ success: true, id });
});

app.put('/api/expenses/:id', requireAuth, (req, res) => {
  const { description, amount, date, category, vendor_id, vendor_name, reference, currency, gst_rate, notes } = req.body;
  stmts.updateExpense.run(description, amount, date, category||'other', vendor_id||null, vendor_name||'', reference||'', currency||'INR', gst_rate||0, notes||'', req.params.id, req.orgId);
  res.json({ success: true });
});

app.delete('/api/expenses/:id', requireAuth, requireAdmin, (req, res) => {
  stmts.deleteExpense.run(req.params.id, req.orgId);
  res.json({ success: true });
});

// ============================================================
// PRODUCTS
// ============================================================
app.get('/api/products', requireAuth, (req, res) => {
  res.json(stmts.getProducts.all(req.orgId));
});

// Auto-generate next SKU for a brand (must be before /:id to avoid conflict)
app.get('/api/products/sku/generate', requireAuth, (req, res) => {
  const brand = (req.query.brand || 'PROD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  const prefix = `SKU-${brand}-`;
  const rows = require('./db').db.prepare(`SELECT sku FROM products WHERE org_id = ? AND sku LIKE ?`).all(req.orgId, prefix + '%');
  let maxSerial = 0;
  rows.forEach(r => {
    const parts = (r.sku || '').split('-');
    const num = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(num) && num > maxSerial) maxSerial = num;
  });
  const serial = String(maxSerial + 1).padStart(4, '0');
  res.json({ sku: `${prefix}${serial}` });
});

app.get('/api/products/:id', requireAuth, (req, res) => {
  const p = stmts.getProduct.get(req.params.id, req.orgId);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  res.json(p);
});

// Helper: generate unique product display ID like PROD-20240001
function generateUniqueProductId(orgId) {
  const db = require('./db').db;
  const year = new Date().getFullYear();
  const prefix = `PROD-${year}`;
  const rows = require('./db').db.prepare(`SELECT unique_id FROM products WHERE org_id = ? AND unique_id LIKE ?`).all(orgId, prefix + '%');
  let max = 0;
  rows.forEach(r => {
    const n = parseInt((r.unique_id || '').replace(prefix, ''), 10);
    if (!isNaN(n) && n > max) max = n;
  });
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

app.post('/api/products', requireAuth, (req, res) => {
  const {
    name, sku, hsn_code, description, category, unit, unit_price, purchase_price,
    tax_rate, stock_qty, low_stock_alert, image_url, brand, model_number,
    warranty_type, warranty_duration, warranty_unit, warranty_terms,
    guarantee_type, guarantee_duration, guarantee_unit, guarantee_terms, is_active
  } = req.body;
  if (!name) return res.status(400).json({ error: 'Product name is required' });
  const id = require('uuid').v4();
  const unique_id = generateUniqueProductId(req.orgId);
  stmts.insertProduct.run(
    id, req.orgId, unique_id, name, sku||'', hsn_code||'', description||'',
    category||'general', unit||'pcs', unit_price||0, purchase_price||0,
    tax_rate??18, stock_qty||0, low_stock_alert||5, image_url||'',
    brand||'', model_number||'',
    warranty_type||'none', warranty_duration||0, warranty_unit||'months', warranty_terms||'',
    guarantee_type||'none', guarantee_duration||0, guarantee_unit||'days', guarantee_terms||'',
    is_active !== false ? 1 : 0
  );
  res.json({ success: true, id, unique_id });
});

// Bulk upload products
app.post('/api/products/bulk', requireAuth, (req, res) => {
  const { products } = req.body;
  if (!Array.isArray(products) || products.length === 0)
    return res.status(400).json({ error: 'No products provided' });

  const succeeded = [], failed = [];

  // Get all existing SKUs for duplicate check
  const existingSkus = new Set(
    require('./db').db.prepare(`SELECT sku FROM products WHERE org_id = ? AND sku != ''`).all(req.orgId).map(r => r.sku.toLowerCase())
  );

  products.forEach((p, idx) => {
    try {
      if (!p.name) throw new Error('Product name is required');
      const id = require('uuid').v4();
      const unique_id = generateUniqueProductId(req.orgId);

      // Auto-generate SKU if not provided
      let sku = (p.sku || '').trim();
      if (!sku) {
        const b = (p.brand || 'PROD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'PROD';
        const prefix = `SKU-${b}-`;
        const rows = require('./db').db.prepare(`SELECT sku FROM products WHERE org_id = ? AND sku LIKE ?`).all(req.orgId, prefix + '%');
        let maxSerial = 0;
        rows.forEach(r => {
          const parts = (r.sku || '').split('-');
          const num = parseInt(parts[parts.length - 1], 10);
          if (!isNaN(num) && num > maxSerial) maxSerial = num;
        });
        sku = `${prefix}${String(maxSerial + 1).padStart(4, '0')}`;
      }

      if (existingSkus.has(sku.toLowerCase()))
        throw new Error(`Duplicate SKU: ${sku}`);

      stmts.insertProduct.run(
        id, req.orgId, unique_id, p.name, sku, p.hsn_code||'', p.description||'',
        p.category||'general', p.unit||'pcs',
        parseFloat(p.unit_price)||0, parseFloat(p.purchase_price)||0,
        parseFloat(p.tax_rate)||18, parseFloat(p.stock_qty)||0, 5, '',
        p.brand||'', p.model_number||'',
        'none', 0, 'months', '',
        'none', 0, 'days', '', 1
      );
      existingSkus.add(sku.toLowerCase());
      succeeded.push({ row: idx + 1, name: p.name, sku, unique_id });
    } catch(e) {
      failed.push({ row: idx + 1, name: p.name||'(unnamed)', error: e.message });
    }
  });

  res.json({ success: true, succeeded: succeeded.length, failed: failed.length, failedRows: failed });
});

app.put('/api/products/:id', requireAuth, (req, res) => {
  const {
    name, sku, hsn_code, description, category, unit, unit_price, purchase_price,
    tax_rate, stock_qty, low_stock_alert, image_url, brand, model_number,
    warranty_type, warranty_duration, warranty_unit, warranty_terms,
    guarantee_type, guarantee_duration, guarantee_unit, guarantee_terms, is_active
  } = req.body;
  if (!name) return res.status(400).json({ error: 'Product name is required' });
  stmts.updateProduct.run(
    name, sku||'', hsn_code||'', description||'',
    category||'general', unit||'pcs', unit_price||0, purchase_price||0,
    tax_rate??18, stock_qty||0, low_stock_alert||5, image_url||'',
    brand||'', model_number||'',
    warranty_type||'none', warranty_duration||0, warranty_unit||'months', warranty_terms||'',
    guarantee_type||'none', guarantee_duration||0, guarantee_unit||'days', guarantee_terms||'',
    is_active !== false ? 1 : 0,
    req.params.id, req.orgId
  );
  res.json({ success: true });
});

app.patch('/api/products/:id/stock', requireAuth, (req, res) => {
  const { delta } = req.body; // positive = add, negative = deduct
  if (delta === undefined) return res.status(400).json({ error: 'delta required' });
  stmts.updateProductStock.run(delta, req.params.id, req.orgId);
  res.json({ success: true });
});

app.delete('/api/products/:id', requireAuth, requireAdmin, (req, res) => {
  stmts.deleteProduct.run(req.params.id, req.orgId);
  res.json({ success: true });
});

// ============================================================
// PUBLIC QR INVOICE LOOKUP (no auth — used by QR code scan)
// Supports lookup by invoice number (e.g. INV-0042) or by UUID
// ============================================================
app.get('/api/qr/invoice/:id', (req, res) => {
  const db = require('./db').db;
  const param = req.params.id;
  // Try by invoice number first, then fall back to UUID id
  const inv = require('./db').db.prepare(`SELECT * FROM invoices WHERE number = ? OR id = ?`).get(param, param);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  const items = require('./db').db.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order`).all(inv.id);
  const payments = require('./db').db.prepare(`SELECT * FROM payments WHERE invoice_id = ?`).all(inv.id);
  const paidTotal = payments.reduce((s, p) => s + p.amount, 0);

  // For each item, look up product by description match to get warranty/guarantee
  const itemsWithWarranty = items.map(item => {
    const prod = require('./db').db.prepare(
      `SELECT * FROM products WHERE org_id = ? AND (name = ? OR description = ?) LIMIT 1`
    ).get(inv.org_id, item.description, item.description);
    return {
      ...item,
      product: prod ? {
        brand: prod.brand,
        model_number: prod.model_number,
        sku: prod.sku,
        warranty_type: prod.warranty_type,
        warranty_duration: prod.warranty_duration,
        warranty_unit: prod.warranty_unit,
        warranty_terms: prod.warranty_terms,
        guarantee_type: prod.guarantee_type,
        guarantee_duration: prod.guarantee_duration,
        guarantee_unit: prod.guarantee_unit,
        guarantee_terms: prod.guarantee_terms,
      } : null
    };
  });

  const org = require('./db').db.prepare(`SELECT name, address, email, phone, gstin FROM organizations WHERE id = ?`).get(inv.org_id);

  res.json({
    invoice: { ...inv, items: itemsWithWarranty },
    payments,
    paid_total: paidTotal,
    balance: Math.max(0, (inv.total || 0) - paidTotal),
    org
  });
});

// ============================================================
// REPORTS (aggregate data)
// ============================================================
app.get('/api/reports/summary', requireAuth, (req, res) => {
  checkAndUpdateOverdue();
  const db = require('./db').db;
  const orgId = req.orgId;
  const summary = {
    totalRevenue: require('./db').db.prepare(`SELECT COALESCE(SUM(amount),0) as v FROM payments WHERE org_id=?`).get(orgId).v,
    outstanding: require('./db').db.prepare(`SELECT COALESCE(SUM(total),0) as v FROM invoices WHERE org_id=? AND status='sent'`).get(orgId).v,
    overdue: require('./db').db.prepare(`SELECT COALESCE(SUM(total),0) as v FROM invoices WHERE org_id=? AND status='overdue'`).get(orgId).v,
    totalExpenses: require('./db').db.prepare(`SELECT COALESCE(SUM(amount),0) as v FROM expenses WHERE org_id=?`).get(orgId).v,
    invoiceCount: require('./db').db.prepare(`SELECT COUNT(*) as v FROM invoices WHERE org_id=?`).get(orgId).v,
    customerCount: require('./db').db.prepare(`SELECT COUNT(*) as v FROM customers WHERE org_id=?`).get(orgId).v,
    invoicesByStatus: require('./db').db.prepare(`SELECT status, COUNT(*) as count, COALESCE(SUM(total),0) as total FROM invoices WHERE org_id=? GROUP BY status`).all(orgId),
    monthlyRevenue: require('./db').db.prepare(`SELECT strftime('%Y-%m', date) as month, COALESCE(SUM(amount),0) as revenue FROM payments WHERE org_id=? GROUP BY month ORDER BY month DESC LIMIT 12`).all(orgId),
    monthlyExpenses: require('./db').db.prepare(`SELECT strftime('%Y-%m', date) as month, COALESCE(SUM(amount),0) as expenses FROM expenses WHERE org_id=? GROUP BY month ORDER BY month DESC LIMIT 12`).all(orgId),
    expenseByCategory: require('./db').db.prepare(`SELECT category, COALESCE(SUM(amount),0) as total FROM expenses WHERE org_id=? GROUP BY category ORDER BY total DESC`).all(orgId),
    topCustomers: require('./db').db.prepare(`SELECT c.name, COALESCE(SUM(p.amount),0) as revenue FROM customers c LEFT JOIN invoices i ON i.customer_id=c.id LEFT JOIN payments p ON p.invoice_id=i.id WHERE c.org_id=? GROUP BY c.id ORDER BY revenue DESC LIMIT 5`).all(orgId),
  };
  res.json(summary);
});

// ============================================================
// CHART DATA — filtered by day / month / year / custom range
// GET /api/reports/chart?mode=day|month|year&from=YYYY-MM-DD&to=YYYY-MM-DD
// ============================================================
app.get('/api/reports/chart', requireAuth, (req, res) => {
  const db = require('./db').db;
  const orgId = req.orgId;
  const { mode = 'month', from, to } = req.query;

  const now = new Date();
  let fromDate, toDate;

  if (from && to) {
    fromDate = from;
    toDate   = to;
  } else {
    toDate = now.toISOString().slice(0, 10);
    if (mode === 'day') {
      const d = new Date(now); d.setDate(d.getDate() - 29);
      fromDate = d.toISOString().slice(0, 10);
    } else if (mode === 'year') {
      const d = new Date(now); d.setFullYear(d.getFullYear() - 4); d.setMonth(0); d.setDate(1);
      fromDate = d.toISOString().slice(0, 10);
    } else {
      const d = new Date(now); d.setMonth(d.getMonth() - 11); d.setDate(1);
      fromDate = d.toISOString().slice(0, 10);
    }
  }

  let revRows, expRows;
  if (mode === 'day') {
    revRows = require('./db').db.prepare(`SELECT date as period, COALESCE(SUM(amount),0) as revenue FROM payments WHERE org_id=? AND date>=? AND date<=? GROUP BY date ORDER BY date ASC`).all(orgId, fromDate, toDate);
    expRows = require('./db').db.prepare(`SELECT date as period, COALESCE(SUM(amount),0) as expenses FROM expenses WHERE org_id=? AND date>=? AND date<=? GROUP BY date ORDER BY date ASC`).all(orgId, fromDate, toDate);
  } else if (mode === 'year') {
    revRows = require('./db').db.prepare(`SELECT strftime('%Y', date) as period, COALESCE(SUM(amount),0) as revenue FROM payments WHERE org_id=? AND date>=? AND date<=? GROUP BY period ORDER BY period ASC`).all(orgId, fromDate, toDate);
    expRows = require('./db').db.prepare(`SELECT strftime('%Y', date) as period, COALESCE(SUM(amount),0) as expenses FROM expenses WHERE org_id=? AND date>=? AND date<=? GROUP BY period ORDER BY period ASC`).all(orgId, fromDate, toDate);
  } else {
    revRows = require('./db').db.prepare(`SELECT strftime('%Y-%m', date) as period, COALESCE(SUM(amount),0) as revenue FROM payments WHERE org_id=? AND date>=? AND date<=? GROUP BY period ORDER BY period ASC`).all(orgId, fromDate, toDate);
    expRows = require('./db').db.prepare(`SELECT strftime('%Y-%m', date) as period, COALESCE(SUM(amount),0) as expenses FROM expenses WHERE org_id=? AND date>=? AND date<=? GROUP BY period ORDER BY period ASC`).all(orgId, fromDate, toDate);
  }

  // Build full range of periods (so gaps appear as 0)
  const allPeriods = [];
  if (mode === 'day') {
    const cur = new Date(fromDate + 'T00:00:00'), end = new Date(toDate + 'T00:00:00');
    while (cur <= end) { allPeriods.push(cur.toISOString().slice(0, 10)); cur.setDate(cur.getDate() + 1); }
  } else if (mode === 'month') {
    const cur = new Date(fromDate.slice(0,7) + '-01T00:00:00'), end = new Date(toDate.slice(0,7) + '-01T00:00:00');
    while (cur <= end) { allPeriods.push(cur.toISOString().slice(0, 7)); cur.setMonth(cur.getMonth() + 1); }
  } else {
    const sy = parseInt(fromDate.slice(0,4)), ey = parseInt(toDate.slice(0,4));
    for (let y = sy; y <= ey; y++) allPeriods.push(String(y));
  }

  const revMap = Object.fromEntries(revRows.map(r => [r.period, r.revenue]));
  const expMap = Object.fromEntries(expRows.map(r => [r.period, r.expenses]));

  const points = allPeriods.map(p => {
    let label = p;
    if (mode === 'day') {
      const d = new Date(p + 'T00:00:00');
      label = d.toLocaleDateString('en-IN', { day:'2-digit', month:'short' });
    } else if (mode === 'month') {
      const d = new Date(p + '-01T00:00:00');
      label = d.toLocaleDateString('en-IN', { month:'short', year:'2-digit' });
    }
    return { period: p, label, revenue: revMap[p] || 0, expenses: expMap[p] || 0 };
  });

  res.json({ mode, from: fromDate, to: toDate, points });
});

// ============================================================
// SPA FALLBACK
// ============================================================
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, '../frontend/public/index.html'));
});

// ============================================================
// START
// ============================================================
app.listen(PORT, () => {
  console.log(`\n✅ BillFlow Pro running at http://localhost:${PORT}\n`);
});
// ============================================================
// ROLES & PERMISSIONS API
// ============================================================

const orgRolesCache = {};
function getOrgRoles(orgId) {
  if (!orgRolesCache[orgId]) {
    orgRolesCache[orgId] = [
      { id:'role_owner', name:'Owner', description:'Full system access', isSystem:true, color:'#7c3aed',
        permissions:{ dashboard:['view'], products:['view','add','edit','delete'], invoices:['view','create','edit','delete'], vendors:['view','add','edit','delete'], customers:['view','add','edit','delete'], expenses:['view','add','edit','delete'], reports:['view','export'], settings:['view','manage_roles','system_config'] }, createdAt:new Date().toISOString().slice(0,10) },
      { id:'role_admin', name:'Admin', description:'Full access except system config', isSystem:true, color:'#2563eb',
        permissions:{ dashboard:['view'], products:['view','add','edit','delete'], invoices:['view','create','edit','delete'], vendors:['view','add','edit','delete'], customers:['view','add','edit','delete'], expenses:['view','add','edit','delete'], reports:['view','export'], settings:['view','manage_roles'] }, createdAt:new Date().toISOString().slice(0,10) },
      { id:'role_staff', name:'Staff', description:'View and create only', isSystem:true, color:'#059669',
        permissions:{ dashboard:['view'], products:['view','add'], invoices:['view','create'], vendors:['view'], customers:['view','add'], expenses:['view','add'], reports:['view'], settings:[] }, createdAt:new Date().toISOString().slice(0,10) },
    ];
  }
  return orgRolesCache[orgId];
}

app.get('/api/roles', requireAuth, (req, res) => {
  res.json(getOrgRoles(req.orgId));
});

app.post('/api/roles', requireAuth, requireAdmin, (req, res) => {
  const { name, description, permissions, color } = req.body;
  if (!name) return res.status(400).json({ error: 'Role name is required' });
  const roles = getOrgRoles(req.orgId);
  if (roles.find(r => r.name.toLowerCase() === name.toLowerCase()))
    return res.status(409).json({ error: 'A role with this name already exists' });
  const newRole = { id:'role_'+uuid(), name, description:description||'', isSystem:false, color:color||'#2563eb', permissions:permissions||{}, createdAt:new Date().toISOString().slice(0,10) };
  roles.push(newRole);
  res.json(newRole);
});

app.put('/api/roles/:id', requireAuth, requireAdmin, (req, res) => {
  const roles = getOrgRoles(req.orgId);
  const idx = roles.findIndex(r => r.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Role not found' });
  const role = roles[idx];
  const { name, description, permissions, color } = req.body;
  roles[idx] = { ...role, name:role.isSystem?role.name:(name||role.name), description:description??role.description, permissions:permissions||role.permissions, color:color||role.color };
  res.json(roles[idx]);
});

app.delete('/api/roles/:id', requireAuth, requireAdmin, (req, res) => {
  const roles = getOrgRoles(req.orgId);
  const role = roles.find(r => r.id === req.params.id);
  if (!role) return res.status(404).json({ error: 'Role not found' });
  if (role.isSystem) return res.status(403).json({ error: 'System roles cannot be deleted' });
  orgRolesCache[req.orgId] = roles.filter(r => r.id !== req.params.id);
  res.json({ success: true });
});

app.patch('/api/team/:id/status', requireAuth, requireAdmin, (req, res) => {
  const { is_active } = req.body;
  const users = stmts.getOrgUsers.all(req.orgId);
  const target = users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.role === 'owner') return res.status(403).json({ error: 'Cannot change owner status' });
  require('./db').db.prepare('UPDATE users SET is_active=? WHERE id=? AND org_id=?').run(is_active ? 1 : 0, req.params.id, req.orgId);
  res.json({ success: true });
});

app.patch('/api/team/:id/role', requireAuth, requireAdmin, (req, res) => {
  const { role } = req.body;
  if (!['admin', 'staff', 'member'].includes(role)) return res.status(400).json({ error: 'Invalid role' });
  const users = stmts.getOrgUsers.all(req.orgId);
  const target = users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.role === 'owner') return res.status(403).json({ error: 'Cannot change owner role' });
  require('./db').db.prepare('UPDATE users SET role=? WHERE id=? AND org_id=?').run(role, req.params.id, req.orgId);
  res.json({ success: true });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email is required' });
  // Always respond 200 to prevent email enumeration
  res.json({ success: true, message: 'If this email is registered, a reset link has been sent.' });
});
