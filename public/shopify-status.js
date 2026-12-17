async function updateShopifyStatus() {
  const status = document.getElementById('shopify-status');

  if (!status) return;

  try {
    const response = await fetch('/api/shopify/status', {
      cache: 'no-store'
    });

    if (!response.ok) {
      throw new Error('Connection check failed');
    }

    const data = await response.json();

    if (data.connected === true) {
      const missing = data.missingScopes || [];
      const domainMismatch = data.domainMatches === false;
      const identity = data.store && data.domain
        ? `${data.store} (${data.storeId}; ${data.domain})`
        : 'Shopify';
      const warnings = [];
      if (domainMismatch) {
        warnings.push(`configured domain is ${data.configuredDomain}`);
      }
      if (missing.length) {
        warnings.push(`access update needed: ${missing.join(', ')}`);
      }
      status.textContent = warnings.length
        ? `Connected to ${identity}; ${warnings.join('; ')}`
        : `Connected to ${identity}`;
      status.style.color = warnings.length ? '#fbbf24' : '#22c55e';
    } else {
      status.textContent = 'Not connected';
      status.style.color = '#ef4444';
    }
  } catch (error) {
    status.textContent = 'Connection check failed';
    status.style.color = '#ef4444';
  }
}

updateShopifyStatus();
setInterval(updateShopifyStatus, 30000);

async function loadShopifyProducts() {
  const button = document.getElementById('load-products');
  const container = document.getElementById('shopify-products');
  const selectedProductIds = new Set();

  if (!button || !container) return;

  function addLabelledField(parent, labelText, control) {
    const label = document.createElement('label');
    label.textContent = labelText;
    label.style.display = 'block';
    label.style.margin = '10px 0';
    control.style.display = 'block';
    control.style.width = '100%';
    control.style.padding = '8px';
    control.style.marginTop = '4px';
    label.appendChild(control);
    parent.appendChild(label);
  }

  function renderProduct(product, message = '') {
    const card = document.createElement('article');
    card.style.padding = '12px';
    card.style.margin = '10px 0';
    card.style.border = '1px solid #38bdf8';
    card.style.borderRadius = '8px';

    const publication = (product.resourcePublications?.nodes || [])
      .find(item =>
        item.publication?.name?.toLowerCase() === 'online store'
      );
    const heading = document.createElement('h3');
    heading.textContent = product.title;
    if (!publication?.isPublished) {
      const select = document.createElement('input');
      select.type = 'checkbox';
      select.setAttribute(
        'aria-label',
        `Select ${product.title} for publication approval`
      );
      select.addEventListener('change', () => {
        if (select.checked) selectedProductIds.add(product.id);
        else selectedProductIds.delete(product.id);
        updateBulkButton();
      });
      heading.prepend(select, document.createTextNode(' '));
    }
    card.appendChild(heading);

    if (product.featuredImage?.url) {
      const image = document.createElement('img');
      image.src = product.featuredImage.url;
      image.alt = product.featuredImage.altText || product.title;
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.style.maxWidth = '180px';
      image.style.maxHeight = '180px';
      image.style.objectFit = 'contain';
      card.appendChild(image);
    } else {
      const noImage = document.createElement('p');
      noImage.textContent = 'No product image';
      card.appendChild(noImage);
    }

    const details = document.createElement('p');
    details.textContent =
      `Status: ${product.status} | Online Store: ${
        publication?.isPublished ? 'Published' : 'Not published'
      } | Inventory: ${product.totalInventory}`;
    card.appendChild(details);

    const editor = document.createElement('div');
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.maxLength = 255;
    titleInput.value = product.title || '';
    addLabelledField(editor, 'Product title', titleInput);

    const descriptionInput = document.createElement('textarea');
    descriptionInput.rows = 5;
    descriptionInput.value = product.descriptionHtml || '';
    addLabelledField(editor, 'Description (HTML)', descriptionInput);

    const variants = product.variants?.nodes || [];
    const priceInputs = new Map();
    variants.forEach(variant => {
      const priceInput = document.createElement('input');
      priceInput.type = 'number';
      priceInput.min = '0.01';
      priceInput.step = '0.01';
      priceInput.value = variant.price;
      priceInputs.set(variant.id, priceInput);
      addLabelledField(
        editor,
        `${variant.title}: price | Stock: ${variant.inventoryQuantity}`,
        priceInput
      );
    });

    const buttons = document.createElement('div');
    buttons.style.display = 'flex';
    buttons.style.flexWrap = 'wrap';
    buttons.style.gap = '8px';

    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.textContent = 'Edit Product';

    const saveButton = document.createElement('button');
    saveButton.type = 'button';
    saveButton.textContent = 'Save Changes';

    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.textContent = 'Cancel';

    const publishButton = document.createElement('button');
    publishButton.type = 'button';
    publishButton.textContent = publication?.isPublished
      ? 'Already Published' : 'Request Publish Approval';
    publishButton.disabled = Boolean(publication?.isPublished);

    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    feedback.textContent = message;

    editor.hidden = true;
    saveButton.hidden = true;
    cancelButton.hidden = true;
    editButton.addEventListener('click', () => {
      editor.hidden = false;
      saveButton.hidden = false;
      cancelButton.hidden = false;
      editButton.hidden = true;
      titleInput.focus();
    });
    cancelButton.addEventListener('click', () => {
      renderProduct(product);
    });

    saveButton.addEventListener('click', async () => {
      const submittedVariants = variants.map(variant => ({
        id: variant.id,
        price: priceInputs.get(variant.id).value
      }));
      if (!titleInput.value.trim()) {
        feedback.textContent = 'Product title is required.';
        return;
      }
      if (submittedVariants.some(variant =>
        !Number.isFinite(Number(variant.price)) ||
        Number(variant.price) <= 0
      )) {
        feedback.textContent =
          'Every variant price must be greater than $0.';
        return;
      }

      saveButton.disabled = true;
      feedback.textContent = 'Saving approved non-price changes...';
      try {
        const response = await fetch(
          `/api/shopify/products/${encodeURIComponent(product.id)}/save`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: titleInput.value,
              descriptionHtml: descriptionInput.value,
              variants: submittedVariants
            })
          }
        );
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.error || 'Unable to save product changes.');
        }
        if (data.approvalRequired) {
          feedback.textContent =
            'Price changes queued. An owner must approve them before Shopify is changed.';
          await loadProductApprovals();
          return;
        }
        renderProduct(data.product, 'Changes saved to Shopify.');
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        saveButton.disabled = false;
      }
    });

    publishButton.addEventListener('click', async () => {
      publishButton.disabled = true;
      feedback.textContent = 'Requesting owner approval to publish...';
      try {
        const response = await fetch(
          `/api/shopify/products/${encodeURIComponent(product.id)}/publish`,
          { method: 'POST' }
        );
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.error || 'Unable to publish product.');
        }
        feedback.textContent =
          'Publication queued. No live change occurs until an owner approves it.';
        await loadProductApprovals();
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        publishButton.disabled = false;
      }
    });

    buttons.append(editButton, saveButton, cancelButton, publishButton);
    card.append(editor, buttons, feedback);
    container.appendChild(card);
  }

  function updateBulkButton() {
    const bulkButton = container.querySelector('#bulk-publish-request');
    if (bulkButton) {
      bulkButton.textContent =
        `Request approval for ${selectedProductIds.size} selected products`;
      bulkButton.disabled = selectedProductIds.size === 0;
    }
  }

  button.addEventListener('click', async () => {
    button.textContent = 'Loading products...';
    button.disabled = true;

    try {
      const response = await fetch('/api/shopify/products', {
        cache: 'no-store'
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Product loading failed');
      }

      container.replaceChildren();
      const heading = document.createElement('h3');
      heading.textContent = `Shopify Products: ${data.count}`;
      container.appendChild(heading);
      selectedProductIds.clear();
      const bulkButton = document.createElement('button');
      bulkButton.id = 'bulk-publish-request';
      bulkButton.type = 'button';
      bulkButton.textContent = 'Request approval for 0 selected products';
      bulkButton.disabled = true;
      bulkButton.addEventListener('click', async () => {
        bulkButton.disabled = true;
        try {
          const response = await fetch('/api/approvals/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'publish',
              productIds: Array.from(selectedProductIds)
            })
          });
          const result = await response.json();
          if (!response.ok || !result.success) {
            throw new Error(result.error || 'Unable to queue products.');
          }
          selectedProductIds.clear();
          await loadProductApprovals();
          button.click();
        } catch (error) {
          window.alert(error.message);
          updateBulkButton();
        } finally {
          bulkButton.disabled = selectedProductIds.size === 0;
        }
      });
      container.appendChild(bulkButton);
      data.products.forEach(product => renderProduct(product));
      button.textContent = 'Refresh Shopify Products';
    } catch (error) {
      container.textContent = 'Error: ' + error.message;
      button.textContent = 'Try Again';
    } finally {
      button.disabled = false;
    }
  });
}

loadShopifyProducts();

function setupShopifyReconnect() {
  const reconnect = document.getElementById('reconnect-shopify');
  const verify = document.getElementById('verify-shopify-reconnect');
  const status = document.getElementById('shopify-reconnect-status');
  if (!reconnect || !verify || !status) return;

  reconnect.addEventListener('click', () => {
    window.open(
      'https://admin.shopify.com/store/lumandas/apps',
      '_blank',
      'noopener,noreferrer'
    );
    verify.hidden = false;
    status.textContent =
      'In Shopify Admin, open the installed Autopilot app and approve its access update. Return here and verify.';
  });

  verify.addEventListener('click', async () => {
    verify.disabled = true;
    status.textContent =
      'Refreshing Shopify authorization and checking read-only access...';
    try {
      const response = await fetch('/api/shopify/reconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const missing = result.missingScopes || [];
        status.textContent = missing.length
          ? `Shopify still needs these approved scopes: ${missing.join(', ')}.`
          : result.error || 'Unable to verify Shopify authorization.';
        return;
      }
      status.textContent =
        `Authorization verified. Read-only checks: ${result.productsCount} products and ${result.ordersCount} orders.`;
      await updateShopifyStatus();
      document.getElementById('load-products')?.click();
    } catch (error) {
      status.textContent = 'Unable to verify Shopify authorization.';
    } finally {
      verify.disabled = false;
    }
  });
}

setupShopifyReconnect();

async function loadProductApprovals() {
  const container = document.getElementById('product-approval-results');
  if (!container) return;

  try {
    const response = await fetch('/api/approvals/products', {
      cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Unable to load owner approvals.');
    }

    container.replaceChildren();
    const approvals = data.approvals || [];
    const publishApprovals = approvals.filter(item =>
      item.action === 'publish'
    );
    if (!approvals.length) {
      container.textContent = 'No pending product approvals.';
      return;
    }

    const approveAll = document.createElement('button');
    approveAll.type = 'button';
    approveAll.textContent =
      `Approve all ${publishApprovals.length} pending publications`;
    approveAll.disabled = publishApprovals.length === 0;
    approveAll.addEventListener('click', async () => {
      const titles = publishApprovals.map(item => item.productTitle);
      if (!window.confirm(
        `Owner approval required: publish ${titles.length} products to the live Online Store?\n\n${titles.join('\n')}`
      )) return;
      approveAll.disabled = true;
      try {
        const response = await fetch(
          '/api/approvals/products/approve-bulk',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ids: publishApprovals.map(item => item.id)
            })
          }
        );
        const result = await response.json();
        if (!response.ok && response.status !== 207) {
          throw new Error(result.error || 'Bulk approval failed.');
        }
        const completed = result.approved?.length || 0;
        const failed = result.failed?.length || 0;
        window.alert(
          `${completed} publication(s) approved and ${failed} failed.`
        );
        await loadProductApprovals();
        document.getElementById('load-products')?.click();
      } catch (error) {
        window.alert(error.message);
      } finally {
        approveAll.disabled = false;
      }
    });
    container.appendChild(approveAll);

    approvals.forEach(approval => {
      const item = document.createElement('article');
      item.style.padding = '12px';
      item.style.margin = '10px 0';
      item.style.border = '1px solid #263750';
      const title = document.createElement('strong');
      title.textContent = approval.productTitle;
      const description = document.createElement('p');
      description.textContent = approval.action === 'publish'
        ? 'Publish to Online Store'
        : `Save product details; proposed title: ${approval.proposedTitle}`;
      if (approval.action === 'update') {
        const priceList = document.createElement('ul');
        (approval.priceChanges || []).forEach(change => {
          const row = document.createElement('li');
          row.textContent =
            `${change.variant}: $${change.from} to $${change.to}`;
          priceList.appendChild(row);
        });
        item.appendChild(priceList);
      }
      const status = document.createElement('p');
      status.textContent = approval.lastError
        ? `Previous attempt failed: ${approval.lastError}`
        : `Requested ${new Date(approval.requestedAt).toLocaleString()}`;
      const controls = document.createElement('div');
      const approve = document.createElement('button');
      approve.type = 'button';
      approve.textContent = approval.action === 'publish'
        ? 'Approve & Publish' : 'Approve & Save Changes';
      approve.addEventListener('click', async () => {
        const action = approval.action === 'publish'
          ? 'publish this product live' : 'change this product’s live prices';
        const priceSummary = approval.action === 'update'
          ? '\n\n' + (approval.priceChanges || []).map(change =>
            `${change.variant}: $${change.from} to $${change.to}`
          ).join('\n')
          : '';
        if (!window.confirm(
          `Owner approval required: ${action} for "${approval.productTitle}"?${priceSummary}`
        )) return;
        approve.disabled = true;
        try {
          const response = await fetch(
            `/api/approvals/products/${encodeURIComponent(approval.id)}/approve`,
            { method: 'POST' }
          );
          const result = await response.json();
          if (!response.ok || !result.success) {
            throw new Error(result.error || 'Approval failed.');
          }
          await loadProductApprovals();
          document.getElementById('load-products')?.click();
        } catch (error) {
          status.textContent = error.message;
        } finally {
          approve.disabled = false;
        }
      });
      const reject = document.createElement('button');
      reject.type = 'button';
      reject.textContent = 'Reject';
      reject.addEventListener('click', async () => {
        reject.disabled = true;
        try {
          const response = await fetch(
            `/api/approvals/products/${encodeURIComponent(approval.id)}/reject`,
            { method: 'POST' }
          );
          const result = await response.json();
          if (!response.ok || !result.success) {
            throw new Error(result.error || 'Unable to reject approval.');
          }
          await loadProductApprovals();
        } catch (error) {
          status.textContent = error.message;
        } finally {
          reject.disabled = false;
        }
      });
      controls.append(approve, reject);
      item.append(title, description, status, controls);
      container.appendChild(item);
    });
  } catch (error) {
    container.textContent = `Approval queue failed: ${error.message}`;
  }
}

document.getElementById('refresh-product-approvals')
  ?.addEventListener('click', loadProductApprovals);
document.getElementById('review-approvals')
  ?.addEventListener('click', () => {
    document.getElementById('product-approvals')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    loadProductApprovals();
  });
loadProductApprovals();

async function runProductAudit() {
  const button = document.getElementById('audit-products');
  const report = document.getElementById('product-audit');

  if (!button || !report) return;

  button.addEventListener('click', async () => {
    button.textContent = 'Auditing products...';
    button.disabled = true;
    report.textContent = 'Checking Shopify catalog...';

    try {
      const response = await fetch('/api/shopify/audit', {
        cache: 'no-store'
      });

      if (!response.ok) {
        throw new Error('Shopify audit request failed');
      }

      const data = await response.json();

      if (!data.success || !data.report?.counts ||
          !Array.isArray(data.report.products)) {
        throw new Error('Invalid audit report');
      }

      report.replaceChildren();
      const summary = document.createElement('h3');
      summary.textContent = `Read-only audit: ${data.report.counts.total} products`;
      report.appendChild(summary);

      const shop = document.createElement('p');
      shop.textContent = `${data.report.shop.name} | ${data.report.shop.id} | Canonical: ${data.report.shop.canonicalDomain} | Primary: ${data.report.shop.primaryDomain}`;
      report.appendChild(shop);

      const overview = document.createElement('p');
      const counts = data.report.counts;
      overview.textContent = `${counts.readyToSell} ready to sell; ${counts.needsAttention} need attention. Missing images: ${counts.missingImages}; descriptions: ${counts.missingDescriptions}; zero/missing prices: ${counts.missingOrZeroPrices}; inactive: ${counts.inactiveListings}; inventory: ${counts.inventoryIssues}; shipping: ${counts.shippingIssues}; missing vendor: ${counts.missingSupplierInfo}; unpublished: ${counts.unpublished}.`;
      report.appendChild(overview);

      const note = document.createElement('p');
      note.textContent = `${data.report.supplierNote} ${data.report.shippingNote}`;
      report.appendChild(note);

      const tableWrap = document.createElement('div');
      tableWrap.style.overflowX = 'auto';
      const table = document.createElement('table');
      table.style.width = '100%';
      table.style.minWidth = '760px';
      table.style.borderCollapse = 'collapse';
      const head = document.createElement('tr');
      ['Product', 'Verdict', 'Status', 'Supplier/vendor', 'Inventory', 'Shipping', 'Findings']
        .forEach(label => {
          const cell = document.createElement('th');
          cell.textContent = label;
          cell.style.textAlign = 'left';
          cell.style.padding = '6px';
          head.appendChild(cell);
        });
      const thead = document.createElement('thead');
      thead.appendChild(head);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      data.report.products.forEach(product => {
        const row = document.createElement('tr');
        const values = [
          product.title,
          product.verdict,
          product.status,
          product.vendor || 'Not provided',
          `${product.inventory} (${product.variantCount} variants)`,
          product.shipping,
          product.issues.join('; ') || 'No audit flags'
        ];
        values.forEach(value => {
          const cell = document.createElement('td');
          cell.textContent = value;
          cell.style.padding = '6px';
          cell.style.borderTop = '1px solid #263750';
          row.appendChild(cell);
        });
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      report.appendChild(tableWrap);

      const timestamp = document.createElement('small');
      timestamp.textContent = `Audited ${new Date(data.report.auditedAt).toLocaleString()}. No Shopify changes were made.`;
      report.appendChild(timestamp);

      button.textContent = 'Run Audit Again';

    } catch (error) {
      report.textContent = 'Audit failed: ' + error.message;
      button.textContent = 'Try Again';

    } finally {
      button.disabled = false;
    }
  });
}

runProductAudit();

function setupProductRepairPlan() {
  const prepare = document.getElementById('prepare-repair-plan');
  const refresh = document.getElementById('refresh-repair-plan');
  const container = document.getElementById('product-repair-plan-results');
  if (!prepare || !refresh || !container) return;

  function renderProposals(proposals) {
    container.replaceChildren();
    if (!proposals.length) {
      container.textContent = 'No repair proposals are queued.';
      return;
    }

    proposals.forEach(proposal => {
      const section = document.createElement('section');
      section.style.borderTop = '1px solid #263750';
      section.style.padding = '10px 0';
      const heading = document.createElement('h4');
      heading.textContent = `${proposal.productTitle} | ${proposal.status}`;
      section.appendChild(heading);
      const evidence = document.createElement('p');
      evidence.textContent = `Listing: ${proposal.productStatus || 'Unknown'} | Vendor label: ${proposal.vendor || 'Not provided'} | Shopify product ID: ${proposal.productId}`;
      section.appendChild(evidence);

      const recommendations = document.createElement('ol');
      proposal.recommendations.forEach(item => {
        const line = document.createElement('li');
        line.textContent = `${item.priority}: ${item.area} - ${item.action}`;
        recommendations.appendChild(line);
      });
      section.appendChild(recommendations);

      if (proposal.status === 'pending') {
        for (const [action, label] of [
          ['approve', 'Approve proposal'],
          ['reject', 'Dismiss proposal']
        ]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = label;
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              const response = await fetch(
                `/api/shopify/repair-plan/${encodeURIComponent(proposal.id)}/${action}`,
                { method: 'POST' }
              );
              const result = await response.json();
              if (!response.ok || !result.success ||
                  result.shopifyChangesApplied !== false) {
                throw new Error(result.error || 'Proposal review failed');
              }
              await loadProposals();
            } catch (error) {
              button.disabled = false;
              window.alert('Unable to review this proposal.');
            }
          });
          section.appendChild(button);
        }
      } else if (proposal.status === 'approved') {
        const note = document.createElement('p');
        note.textContent = 'Approved by owner; Shopify changes were not applied.';
        section.appendChild(note);
      }
      container.appendChild(section);
    });
  }

  async function loadProposals() {
    container.textContent = 'Loading repair proposals...';
    try {
      const response = await fetch('/api/shopify/repair-plan', {
        cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || !result.success ||
          !Array.isArray(result.proposals)) {
        throw new Error('Repair proposal request failed');
      }
      renderProposals(result.proposals);
    } catch (error) {
      container.textContent = 'Unable to load repair proposals.';
    }
  }

  prepare.addEventListener('click', async () => {
    prepare.disabled = true;
    prepare.textContent = 'Preparing proposals...';
    try {
      const response = await fetch('/api/shopify/repair-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Could not prepare proposals');
      }
      await loadProposals();
    } catch (error) {
      container.textContent = 'Unable to prepare repair proposals.';
    } finally {
      prepare.disabled = false;
      prepare.textContent = 'Prepare Repair Plan';
    }
  });
  refresh.addEventListener('click', loadProposals);
}

setupProductRepairPlan();

function setupProductDiscovery() {
  const button = document.getElementById('discover-products');
  const status = document.getElementById('research-status');
  const results = document.getElementById('research-results');

  if (!button || !status || !results) return;

  button.addEventListener('click', async () => {
    if (!window.confirm(
      'Product discovery may incur paid API charges. Proceed?'
    )) return;
    button.disabled = true;
    status.textContent = 'Researching products...';
    results.replaceChildren();

    try {
      const response = await fetch('/api/research/products', {
        method: 'POST'
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error('Research failed');
      }

      const items = data.results.products || [];
      status.textContent = items.length + ' product candidates found';

      items.forEach(item => {
        const section = document.createElement('div');
        const title = document.createElement('h3');
        title.textContent = item.name || 'Product candidate';
        section.appendChild(title);

        if (/^https?:\/\//i.test(item.sourceUrl || '')) {
          const link = document.createElement('a');
          link.href = item.sourceUrl;
          link.textContent = 'View source';
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          section.appendChild(link);
        }

        const details = document.createElement('p');
        details.textContent = 'Reported prices: ' + item.reportedPrices.join(' / ') + ' | Source: ' + item.source + ' | Status: ' + item.status;
        section.appendChild(details);
        results.appendChild(section);
      });
    } catch (error) {
      status.textContent = 'Research failed. Please try again.';
    } finally {
      button.disabled = false;
    }
  });
}

setupProductDiscovery();
