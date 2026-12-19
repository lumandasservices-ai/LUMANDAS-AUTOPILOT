require('dotenv').config();
const {
  checkConnection,
  reconnectShopify,
  ShopifyAccessScopeError
} = require('./modules/shopify');
const express = require('express');
const helmet = require('helmet');
const path = require('path');
const { logError } = require('./modules/error-logger');
const {
  createShopifyWebhookService,
  WebhookError,
  SUPPORTED_TOPICS
} = require('./modules/shopify-webhooks');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());
const shopifyWebhookService = createShopifyWebhookService({
  backgroundProcessing: true,
  getAllowedShopDomains: async () => {
    const identity = await checkConnection();
    if (!identity.connected) {
      throw new Error('Unable to verify Shopify shop for webhook');
    }
    return [identity.domain, identity.primaryDomain, identity.configuredDomain];
  },
  getOrder: orderId => require('./modules/shopify').getOrderById(orderId),
  logger: logError
});

app.post(
  '/webhooks/shopify',
  express.raw({ type: 'application/json', limit: '2mb' }),
  async (req, res) => {
    try {
      const result = await shopifyWebhookService.receive({
        rawBody: req.body,
        signature: req.get('X-Shopify-Hmac-Sha256'),
        webhookId: req.get('X-Shopify-Webhook-Id'),
        topic: req.get('X-Shopify-Topic'),
        shopDomain: req.get('X-Shopify-Shop-Domain')
      });
      res.status(result.duplicate ? 200 : 202).json({
        received: true,
        duplicate: result.duplicate
      });
    } catch (error) {
      if (!(error instanceof WebhookError)) logError(error, req);
      res.status(error.statusCode || 503).json({
        received: false,
        error: error instanceof WebhookError
          ? error.message
          : 'Unable to accept Shopify webhook'
      });
    }
  }
);
app.use(express.json());

// Private owner authentication
const auth = require('./modules/auth');

app.set('trust proxy', 1);
app.use(express.urlencoded({extended: false}));
app.use(auth.sessionMiddleware);

app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (req.get('Sec-Fetch-Site') === 'cross-site') {
      return res.sendStatus(403);
    }
  }
  next();
});

app.get('/login', (req, res) => {
  if (auth.isAuthenticated(req.session)) {
    return res.redirect('/');
  }

  res.sendFile(path.resolve(__dirname, '../views/login.html'));
});

app.post('/login', auth.loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  const sessionVersion = auth.authenticateOwner(username, password);

  if (sessionVersion === null) {
    return res.status(401).send(
      'Invalid credentials. <a href="/login">Try again</a>'
    );
  }

  req.session.regenerate(error => {
    if (error) {
      logError(error, req);
      return res.sendStatus(500);
    }

    req.session.authenticated = true;
  req.session.ownerSessionVersion = sessionVersion;

    req.session.save(error => {
      if (error) {
        logError(error, req);
        return res.sendStatus(500);
      }
      res.redirect('/');
    });
  });
});

// Muse API uses scoped bearer authentication, independent of owner sessions.
app.use('/api/muse/v1', require('./modules/muse-api').createMuseRouter(express));

app.use(auth.requireOwner);

app.post('/logout', (req, res) => {
  req.session.destroy(error => {
    if (error) {
      logError(error, req);
      return res.sendStatus(500);
    }
    res.clearCookie('lumandas.sid', {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/'
    });
    res.redirect('/login');
  });
});



app.get('/api/status', (req, res) => {
  res.json({
    name: "LUMANDA'S AUTOPILOT AI",
    status: 'Online',
    mode: 'Testing',
    dailyProductLimit: 10,
    timezone: 'America/Los_Angeles',
    automaticSpending: false,
    automaticPublishing: false,
    departments: [
      'Shopify',
      'Product Research',
      'Product Management',
      'Marketing',
      'Finance',
      'Customers',
      'Orders',
      'Scheduling',
    ]
  });
});

app.get('/api/shopify/webhooks/status', async (req, res) => {
  try {
    const events = shopifyWebhookService.list();
    let subscriptions = null;
    let subscriptionStatus = 'unknown';
    try {
      subscriptions = await require('./modules/shopify')
        .getWebhookSubscriptions();
      subscriptionStatus = 'verified';
    } catch (error) {
      subscriptionStatus = error instanceof ShopifyAccessScopeError
        ? `missing scope: ${error.scope}`
        : 'unable to verify with Shopify';
    }
    const counts = events.reduce((summary, event) => {
      summary[event.status] = (summary[event.status] || 0) + 1;
      return summary;
    }, {});
    const host = req.get('x-forwarded-host') || req.get('host');
    const protocol = req.get('x-forwarded-proto') || req.protocol;
    res.json({
      success: true,
      configured: Boolean(process.env.SHOPIFY_CLIENT_SECRET),
      apiVersion: require('./modules/shopify').API_VERSION,
      endpoint: `${protocol}://${host}/webhooks/shopify`,
      topics: [...SUPPORTED_TOPICS],
      subscriptionStatus,
      subscriptions: subscriptions?.map(subscription => ({
        ...subscription,
        topic: String(subscription.topic).toLowerCase().replace(/_/g, '/')
      })) || null,
      counts,
      events: events.slice(-30).reverse().map(event => ({
        topic: event.topic,
        receivedAt: event.receivedAt,
        status: event.status,
        attempts: event.attempts,
        orderSnapshot: event.orderSnapshot || null,
        lastError: event.lastError || null
      }))
    });
  } catch (error) {
    logError(error, req);
    res.status(500).json({ success: false, error: 'Unable to read webhook status' });
  }
});

app.use(express.static(
  path.join(__dirname, '../public')
));
app.get('/api/shopify/status', async (req, res) => {
  const status = await checkConnection();
  res.json(status);
});
app.post('/api/shopify/reconnect', async (req, res) => {
  try {
    const result = await reconnectShopify();
    if (result.missingScopes.length) {
      return res.status(409).json({
        success: false,
        error: `Shopify access is still missing: ${result.missingScopes.join(', ')}.`,
        ...result
      });
    }
    res.json({ success: true, ...result });
  } catch (error) {
    logError(error, req);
    const missingScope = error instanceof ShopifyAccessScopeError;
    res.status(missingScope ? 403 : 500).json({
      success: false,
      error: missingScope
        ? error.message
        : 'Unable to verify Shopify authorization'
    });
  }
});
app.get('/api/shopify/products', async (req, res) => {
  try {
    const { getProducts } = require('./modules/shopify');
    const products = await getProducts();
    res.json({
      success: true,
      count: products.length,
      products
    });
  } catch (error) {
    logError(error, req);
    const missingScope = error instanceof ShopifyAccessScopeError;
    res.status(missingScope ? 403 : 500).json({
      success: false,
      error: missingScope
        ? error.message
        : 'Unable to retrieve products'
    });
  }
});
app.get('/api/shopify/audit', async (req, res) => {
  try {
    const { checkConnection, getProducts } = require('./modules/shopify');
    const { auditProducts } = require('./modules/product-audit');
    const identity = await checkConnection();
    if (!identity.connected) {
      return res.status(502).json({
        success: false,
        error: 'Unable to verify Shopify store identity'
      });
    }
    const products = await getProducts();
    res.json({
      success: true,
      report: auditProducts(identity, products)
    });
  } catch (error) {
    logError(error, req);
    res.status(502).json({
      success: false,
      error: 'Unable to complete the read-only Shopify product audit'
    });
  }
});
app.get('/api/shopify/repair-plan', (req, res) => {
  try {
    const { list } = require('./modules/product-repair-plan');
    res.json({ success: true, proposals: list() });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to retrieve product repair proposals'
    });
  }
});
app.post('/api/shopify/repair-plan', async (req, res) => {
  try {
    const { checkConnection, getProducts } = require('./modules/shopify');
    const { auditProducts } = require('./modules/product-audit');
    const { createFromAudit } = require('./modules/product-repair-plan');
    const identity = await checkConnection();
    if (!identity.connected) {
      return res.status(502).json({
        success: false,
        error: 'Unable to verify Shopify store identity'
      });
    }
    const report = auditProducts(identity, await getProducts());
    const result = createFromAudit(report);
    res.status(201).json({ success: true, ...result });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to prepare product repair proposals'
    });
  }
});
app.post('/api/shopify/repair-plan/:id/approve', (req, res) => {
  try {
    const { approveProposal } = require('./modules/product-repair-plan');
    const proposal = approveProposal(req.params.id);
    res.json({
      success: true,
      proposal,
      shopifyChangesApplied: false
    });
  } catch (error) {
    logError(error, req);
    res.status(400).json({ success: false, error: error.message });
  }
});
app.post('/api/shopify/repair-plan/:id/reject', (req, res) => {
  try {
    const { rejectProposal } = require('./modules/product-repair-plan');
    const proposal = rejectProposal(req.params.id);
    res.json({
      success: true,
      proposal,
      shopifyChangesApplied: false
    });
  } catch (error) {
    logError(error, req);
    res.status(400).json({ success: false, error: error.message });
  }
});
app.post('/api/shopify/products/:id/save', async (req, res) => {
  try {
    const {
      getProduct,
      updateProduct,
      validateProductChanges,
      ProductValidationError
    } = require('./modules/shopify');
    const changes = req.body || {};
    const currentProduct = await getProduct(req.params.id);
    validateProductChanges(changes, currentProduct);
    const currentPrices = new Map(
      currentProduct.variants.nodes.map(variant =>
        [variant.id, String(variant.price)]
      )
    );
    const hasPriceChanges = changes.variants.some(variant =>
      currentPrices.get(variant.id) !== String(variant.price)
    );

    if (hasPriceChanges) {
      const { requestPriceApproval } =
        require('./modules/product-approvals');
      const approval = await requestPriceApproval(
        req.params.id,
        changes
      );
      return res.status(202).json({
        success: true,
        approvalRequired: true,
        approval
      });
    }

    const product = await updateProduct(
      req.params.id,
      changes
    );
    res.json({ success: true, product });
  } catch (error) {
    logError(error, req);
    const isValidationError =
      error.name === 'ProductValidationError';
    res.status(isValidationError ? 400 : 500).json({
      success: false,
      error: isValidationError
        ? error.message
        : 'Unable to save all product changes. Reload and verify the product.'
    });
  }
});
app.post('/api/shopify/products/:id/publish', async (req, res) => {
  try {
    const { requestPublishApprovals } =
      require('./modules/product-approvals');
    const approvals = await requestPublishApprovals([req.params.id]);
    res.status(202).json({
      success: true,
      approvalRequired: true,
      approval: approvals[0]
    });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.name === 'ProductValidationError'
        ? error.message : 'Unable to request product publication approval.'
    });
  }
});
app.get('/api/approvals/products', (req, res) => {
  try {
    const { list } = require('./modules/product-approvals');
    const approvals = list();
    res.json({
      success: true,
      approvals: approvals.filter(item => item.status === 'pending')
    });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to retrieve product approvals'
    });
  }
});
app.post('/api/approvals/products', async (req, res) => {
  try {
    const { action, productIds } = req.body || {};
    if (action !== 'publish') {
      return res.status(400).json({
        success: false,
        error: 'Only product publication requests can be queued here.'
      });
    }
    const { requestPublishApprovals } =
      require('./modules/product-approvals');
    const approvals = await requestPublishApprovals(productIds);
    res.status(202).json({ success: true, approvals });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});
app.post('/api/approvals/products/approve-bulk', async (req, res) => {
  try {
    const { ids } = req.body || {};
    const { approveMany } = require('./modules/product-approvals');
    const result = await approveMany(ids);
    res.status(result.failed.length ? 207 : 200).json({
      success: result.failed.length === 0,
      ...result
    });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});
app.post('/api/approvals/products/:id/approve', async (req, res) => {
  try {
    const { approve } = require('./modules/product-approvals');
    const result = await approve(req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});
app.post('/api/approvals/products/:id/reject', (req, res) => {
  try {
    const { reject } = require('./modules/product-approvals');
    const approval = reject(req.params.id);
    res.json({ success: true, approval });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});
app.post('/api/research/products', async (req, res) => {
  try {
    const { discoverProducts } = require('./modules/research');
    const results = await discoverProducts();

    res.json({
      success: true,
      results
    });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Product research failed'
    });
  }
});

app.post('/api/products/profit', (req, res) => {
  try {
    const { calculateProfit } = require('./modules/products');
    const result = calculateProfit(req.body || {});
    res.json({ success: true, result });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.post('/api/suppliers/search', async (req, res) => {
  try {
    const { findSuppliers } = require('./modules/suppliers');
    const results = await findSuppliers(req.body?.productName);
    res.json({ success: true, results });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.post('/api/competitors/search', async (req, res) => {
  try {
    const { comparePrices } = require('./modules/competitors');
    const results = await comparePrices(req.body?.productName);
    res.json({ success: true, results });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.post('/api/pricing/recommend', (req, res) => {
  try {
    const { recommendPrice } = require('./modules/pricing');
    const result = recommendPrice(req.body || {});
    res.json({ success: true, result });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.post('/api/customers/hunt', async (req, res) => {
  try {
    const { huntCustomers } = require('./modules/customers');
    const results = await huntCustomers(req.body?.keyword);
    res.json({ success: true, results });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.get('/api/demand', (req, res) => {
  try {
    const { getDemand } = require('./modules/demand');
    const opportunities = getDemand();

    res.json({
      success: true,
      total: opportunities.length,
      opportunities
    });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to load demand records'
    });
  }
});


app.post('/api/demand/review', (req, res) => {
  try {
    const { reviewOpportunity } = require('./modules/approvals');
    const { id, decision } = req.body || {};

    const opportunity = reviewOpportunity(id, decision);

    res.json({
      success: true,
      opportunity
    });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.post('/api/marketing/create', (req, res) => {
  try {
    const { createMarketing } = require('./modules/marketing');
    const result = createMarketing(req.body || {});

    res.json({
      success: true,
      result
    });
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.get('/api/finance/summary', async (req, res) => {
  try {
    const { getFinancialSummary } = require('./modules/finance');
    const summary = await getFinancialSummary();

    res.json({success: true, summary});
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to retrieve financial information'
    });
  }
});


app.get('/api/expenses', (req, res) => {
  try {
    const { getExpenses, categories } = require('./modules/expenses');
    const expenses = getExpenses();

    const total = expenses.reduce(
      (sum, item) => sum + item.amount, 0
    );

    res.json({
      success: true,
      expenses,
      categories,
      total: Number(total.toFixed(2))
    });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to retrieve expenses'
    });
  }
});

app.post('/api/expenses', (req, res) => {
  try {
    const { addExpense } = require('./modules/expenses');
    const expense = addExpense(req.body || {});

    res.json({success: true, expense});
  } catch (error) {
    logError(error, req);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});


app.get('/api/orders/summary', async (req, res) => {
  try {
    const { getOrderSummary } = require('./modules/orders');
    const summary = await getOrderSummary();

    res.json({success: true, summary});
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to retrieve Shopify orders'
    });
  }
});


app.get('/api/reports/daily', async (req, res) => {
  try {
    const { generateDailyReport } = require('./modules/reports');
    const report = await generateDailyReport();

    res.json({success: true, report});
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: 'Unable to generate business report'
    });
  }
});

require('./modules/scheduler').startScheduler();

app.get('/api/inventory/summary', async (req, res) => {
  try {
    const report = await require('./modules/inventory').monitorInventory();
    res.json({ success: true, report });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

require('./modules/inventory-scheduler').startInventoryScheduler();

try {
  shopifyWebhookService.resumePending();
} catch (error) {
  logError(error, { method: 'SHOPIFY_WEBHOOK', path: '/startup-recovery' });
}


app.get('/api/inventory/history', (req, res) => {
  try {
    const fs = require('fs');
    const file = path.resolve(
      __dirname, '../data/inventory/latest.json'
    );

    if (!fs.existsSync(file)) {
      return res.json({
        success: true,
        report: null
      });
    }

    const report = JSON.parse(
      fs.readFileSync(file, 'utf8')
    );

    res.json({
      success: true,
      report: {
        checkedAt: report.checkedAt,
        variantsMonitored: report.variantsMonitored,
        changes: report.changes
      }
    });
  } catch (error) {
    logError(error, req);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.use((error, req, res, next) => {
  logError(error, req);
  if (res.headersSent) return next(error);
  res.status(500).json({
    success: false,
    error: 'An unexpected application error occurred.'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log("LUMANDA'S AUTOPILOT AI ONLINE");
  console.log(`Running on port ${PORT}`);
});
