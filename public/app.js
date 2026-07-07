// State Management
let scanResults = [];
let eventSource = null;
let currentFilter = 'all';
let searchQuery = '';
let activeTab = 'link-checker';
let monitorsList = [];
let monitorSettings = {};
let pagespeedMobileDiagnostics = [];
let pagespeedDesktopDiagnostics = [];
let activeDiagnosticsDevice = 'mobile';

// DOM Elements
const scanForm = document.getElementById('scan-form');
const targetUrlInput = document.getElementById('target-url');
const submitBtn = document.getElementById('submit-btn');
const progressPanel = document.getElementById('progress-panel');
const progressBar = document.getElementById('progress-bar');
const statusText = document.getElementById('status-text');
const cancelBtn = document.getElementById('cancel-btn');

const valTotal = document.getElementById('val-total');
const valOk = document.getElementById('val-ok');
const valRedirect = document.getElementById('val-redirect');
const valFailed = document.getElementById('val-failed');

const logConsole = document.getElementById('log-console');
const clearLogBtn = document.getElementById('clear-log-btn');
const searchInput = document.getElementById('search-input');
const filterTabs = document.querySelectorAll('.filter-tab');
const resultsTbody = document.getElementById('results-tbody');
const seoViewSelect = document.getElementById('seo-view-select');
const exportCsvBtn = document.getElementById('export-csv-btn');
let seoView = 'overview';

const headersConfig = {
  overview: ['Status', 'Target URL', 'Content Type', 'Word Count', 'Inlinks', 'Outlinks', 'Time'],
  titles: ['Status', 'Target URL', 'Page Title', 'Title Length'],
  descriptions: ['Status', 'Target URL', 'Meta Description', 'Description Length'],
  headings: ['Target URL', 'H1 Heading', 'H1 Count', 'H2 Heading', 'H2 Count'],
  images: ['Status', 'Image URL', 'Alt Text', 'Source Page']
};

// Tab Navigation Elements
const navTabs = document.querySelectorAll('.nav-tab');
const tabPanels = {
  'link-checker': document.getElementById('tab-link-checker'),
  'pagespeed': document.getElementById('tab-pagespeed'),
  'uptime-monitor': document.getElementById('tab-uptime-monitor')
};

// PageSpeed Elements
const pagespeedForm = document.getElementById('pagespeed-form');
const pagespeedUrlInput = document.getElementById('pagespeed-url');
const pagespeedBtn = document.getElementById('pagespeed-btn');
const pagespeedResults = document.getElementById('pagespeed-results');
const pagespeedLoading = document.getElementById('pagespeed-loading');
const speedMeterCircleMobile = document.getElementById('speed-meter-circle-mobile');
const speedScoreValueMobile = document.getElementById('speed-score-value-mobile');
const speedMeterCircleDesktop = document.getElementById('speed-meter-circle-desktop');
const speedScoreValueDesktop = document.getElementById('speed-score-value-desktop');

const speedValFcpMobile = document.getElementById('speed-val-fcp-mobile');
const speedValFcpDesktop = document.getElementById('speed-val-fcp-desktop');
const speedValLcpMobile = document.getElementById('speed-val-lcp-mobile');
const speedValLcpDesktop = document.getElementById('speed-val-lcp-desktop');
const speedValTtiMobile = document.getElementById('speed-val-tti-mobile');
const speedValTtiDesktop = document.getElementById('speed-val-tti-desktop');
const speedValSpeedindexMobile = document.getElementById('speed-val-speedindex-mobile');
const speedValSpeedindexDesktop = document.getElementById('speed-val-speedindex-desktop');

const speedDiagnosticsList = document.getElementById('speed-diagnostics-list');

// Uptime Monitor Elements
const addMonitorForm = document.getElementById('add-monitor-form');
const monitorUrlInput = document.getElementById('monitor-url');
const monitorsTbody = document.getElementById('monitors-tbody');
const whatsappStatusLabel = document.getElementById('whatsapp-status-label');
const openSettingsBtn = document.getElementById('open-settings-btn');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const settingsModal = document.getElementById('settings-modal');
const settingsForm = document.getElementById('settings-form');
const settingsEnabled = document.getElementById('settings-enabled');
const settingsPagespeedKey = document.getElementById('settings-pagespeed-key');
const settingsProvider = document.getElementById('settings-provider');
const providerFieldsWebhook = document.getElementById('provider-fields-webhook');
const providerFieldsUltramsg = document.getElementById('provider-fields-ultramsg');
const settingsWebhookUrl = document.getElementById('settings-webhook-url');
const settingsInstanceId = document.getElementById('settings-instance-id');
const settingsToken = document.getElementById('settings-token');
const settingsGroupJid = document.getElementById('settings-group-jid');
const testAlertBtn = document.getElementById('test-alert-btn');

// Initialize Lucide Icons on start
lucide.createIcons();

// Form Submit Handler
scanForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const url = targetUrlInput.value.trim();
  if (!url) return;

  startScan(url);
});

// Start Crawling Scan
function startScan(websiteUrl) {
  // Reset state
  scanResults = [];
  logConsole.innerHTML = '';
  updateMetrics();
  renderTable();
  
  // Update UI Elements
  submitBtn.disabled = true;
  submitBtn.querySelector('span').textContent = 'Scanning...';
  progressPanel.classList.remove('hidden');
  progressBar.style.width = '0%';
  statusText.textContent = 'Initializing scan...';
  
  // Append log entry
  appendLog(`Starting scan on: ${websiteUrl}`, 'info');

  // Open SSE connection
  const sseUrl = `/api/crawl?url=${encodeURIComponent(websiteUrl)}`;
  eventSource = new EventSource(sseUrl);

  eventSource.addEventListener('start', (event) => {
    const data = JSON.parse(event.data);
    appendLog(data.message, 'info');
    statusText.textContent = 'Scanning website pages...';
  });

  eventSource.addEventListener('progress', (event) => {
    const data = JSON.parse(event.data);
    
    // Add to state results
    scanResults.push(data);
    
    // Update metric cards
    updateMetrics();
    
    // Append to log console
    if (data.status >= 200 && data.status < 300) {
      appendLog(`[${data.status}] ${data.url} - (OK, ${data.elapsed}s)`, 'ok');
    } else if (data.status >= 300 && data.status < 400) {
      appendLog(`[${data.status}] ${data.url} -> ${data.redirectUrl} (Redirect, ${data.elapsed}s)`, 'redirect');
    } else {
      const errMsg = data.error ? ` (${data.error})` : '';
      appendLog(`[FAIL - Status ${data.status}] ${data.url}${errMsg}`, 'failed');
    }

    // Update progress bar width dynamically (based on max limit 100 pages)
    const progressPercent = Math.min((scanResults.length / 100) * 100, 95);
    progressBar.style.width = `${progressPercent}%`;

    // Append to table UI
    addTableRow(data);
  });

  eventSource.addEventListener('complete', (event) => {
    const data = JSON.parse(event.data);
    appendLog(data.message, 'info');
    appendLog(`Scan summary: checked ${data.totalChecked} pages.`, 'info');
    
    endScan(true);
  });

  eventSource.onerror = (err) => {
    appendLog('Connection to crawler server lost or completed.', 'info');
    endScan(false);
  };
}

// Stop/Cancel Scan Handler
cancelBtn.addEventListener('click', () => {
  if (eventSource) {
    appendLog('Crawl scan cancelled by user.', 'failed');
    endScan(false);
  }
});

// Clean up scan state
function endScan(success = true) {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }

  submitBtn.disabled = false;
  submitBtn.querySelector('span').textContent = 'Start Scan';
  
  if (success) {
    progressBar.style.width = '100%';
    statusText.textContent = 'Scan Completed';
    progressBar.style.background = 'var(--color-ok)';
  } else {
    statusText.textContent = 'Scan Terminated';
    progressBar.style.background = 'var(--color-failed)';
  }

  // Refresh table at the end of crawl to update final inlinks/outlinks and tags rendering
  renderTable();
}

// Metrics Display Controller
function updateMetrics() {
  const total = scanResults.length;
  const ok = scanResults.filter(r => r.status >= 200 && r.status < 300).length;
  const redirect = scanResults.filter(r => r.status >= 300 && r.status < 400).length;
  const failed = scanResults.filter(r => r.status < 200 || r.status >= 400).length;

  valTotal.textContent = total;
  valOk.textContent = ok;
  valRedirect.textContent = redirect;
  valFailed.textContent = failed;
}

// Render logging entries
function appendLog(message, type = 'info') {
  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
  logConsole.appendChild(entry);
  
  // Auto scroll console
  logConsole.scrollTop = logConsole.scrollHeight;
}

// Table UI Row Generator
function addTableRow(item) {
  if (seoView === 'images') {
    renderTable();
    return;
  }

  // If it doesn't match active filter/search, don't show it immediately
  if (!matchesFilters(item)) return;

  // Filter out non-HTML files for titles, descriptions, and headings views
  if ((seoView === 'titles' || seoView === 'descriptions' || seoView === 'headings') && !item.isHtml) {
    return;
  }

  // Remove placeholder if present
  const placeholder = resultsTbody.querySelector('.table-placeholder-row');
  if (placeholder) {
    placeholder.remove();
  }

  const row = createRowElement(item);
  resultsTbody.appendChild(row);
  
  // Initialize newly added icons
  lucide.createIcons();
}

function getInlinksCount(url) {
  let count = 0;
  scanResults.forEach(item => {
    if (item.outlinks && item.outlinks.includes(url)) {
      count++;
    }
  });
  return count;
}

function createRowElement(item) {
  const tr = document.createElement('tr');
  
  if (seoView === 'images') {
    const badgeHtml = `<td><span class="badge status-2xx">200</span></td>`;
    const imgUrlCell = `<td><div class="url-cell"><a href="${item.url}" target="_blank" class="url-link">${item.url}</a></div></td>`;
    const altCell = item.missingAlt 
      ? `<td><span class="badge-status-val text-failed">Missing Alt Text</span></td>`
      : `<td><span class="text-light">${item.alt || '<span class="text-muted">Empty Alt</span>'}</span></td>`;
    const pageCell = `<td><div class="url-cell"><a href="${item.pageUrl}" target="_blank" class="url-link">${item.pageUrl}</a></div></td>`;
    
    tr.innerHTML = `
      ${badgeHtml}
      ${imgUrlCell}
      ${altCell}
      ${pageCell}
    `;
    return tr;
  }

  let statusBadgeClass = 'status-2xx';
  let statusText = item.status || 'ERR';
  if (item.status >= 300 && item.status < 400) {
    statusBadgeClass = 'status-3xx';
    statusText = item.status;
  } else if (item.status < 200 || item.status >= 400) {
    statusBadgeClass = 'status-failed';
  }

  const badgeHtml = `<td><span class="badge ${statusBadgeClass}">${statusText}</span></td>`;
  
  let urlContent = `<a href="${item.url}" target="_blank" class="url-link">${item.url}</a>`;
  if (item.redirectUrl) {
    urlContent += `
      <div class="redirect-dest">
        <i data-lucide="corner-down-right"></i>
        <span>Redirects to: <a href="${item.redirectUrl}" target="_blank" class="url-link">${item.redirectUrl}</a></span>
      </div>
    `;
  } else if (item.error) {
    urlContent += `
      <div class="redirect-dest text-failed">
        <i data-lucide="alert-triangle"></i>
        <span>Error: ${item.error}</span>
      </div>
    `;
  }
  const urlCellHtml = `<td><div class="url-cell">${urlContent}</div></td>`;

  if (seoView === 'overview') {
    tr.innerHTML = `
      ${badgeHtml}
      ${urlCellHtml}
      <td><span class="text-light">${item.contentType || 'N/A'}</span></td>
      <td><span class="time-val">${item.wordCount || 0}</span></td>
      <td><span class="latency-val text-ok font-bold">${getInlinksCount(item.url)}</span></td>
      <td><span class="latency-val text-light">${item.outlinks ? item.outlinks.length : 0}</span></td>
      <td><span class="time-val">${item.elapsed || '0.00'}s</span></td>
    `;
  } else if (seoView === 'titles') {
    const titleClass = !item.titleLength ? 'text-failed font-bold' : (item.titleLength > 60 ? 'text-redirect' : 'text-ok');
    tr.innerHTML = `
      ${badgeHtml}
      ${urlCellHtml}
      <td><span class="text-light">${item.title || '<span class="text-failed">Missing Title</span>'}</span></td>
      <td><span class="badge-status-val ${titleClass}">${item.titleLength || 0} ch</span></td>
    `;
  } else if (seoView === 'descriptions') {
    const descClass = !item.metaDescLength ? 'text-failed font-bold' : (item.metaDescLength > 160 ? 'text-redirect' : 'text-ok');
    tr.innerHTML = `
      ${badgeHtml}
      ${urlCellHtml}
      <td><span class="text-light">${item.metaDesc || '<span class="text-failed">Missing Description</span>'}</span></td>
      <td><span class="badge-status-val ${descClass}">${item.metaDescLength || 0} ch</span></td>
    `;
  } else if (seoView === 'headings') {
    const h1Class = item.h1Count === 0 ? 'text-failed font-bold' : (item.h1Count > 1 ? 'text-redirect' : 'text-ok');
    tr.innerHTML = `
      ${urlCellHtml}
      <td><span class="text-light">${item.h1 || '<span class="text-muted">N/A</span>'}</span></td>
      <td><span class="badge-status-val ${h1Class}">${item.h1Count || 0}</span></td>
      <td><span class="text-light">${item.h2 || '<span class="text-muted">N/A</span>'}</span></td>
      <td><span class="badge-status-val text-light">${item.h2Count || 0}</span></td>
    `;
  }

  return tr;
}

// Client filtering matching logic
function matchesFilters(item) {
  if (seoView === 'images') {
    if (searchQuery && !item.url.toLowerCase().includes(searchQuery.toLowerCase()) && !item.pageUrl.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }
    if (currentFilter === 'ok') {
      return item.missingAlt === false;
    }
    if (currentFilter === 'failed') {
      return item.missingAlt === true;
    }
    return true;
  }

  // Search Query match
  if (searchQuery && !item.url.toLowerCase().includes(searchQuery.toLowerCase())) {
    return false;
  }

  // Tab filter match
  if (currentFilter === 'ok') {
    return item.status >= 200 && item.status < 300;
  }
  if (currentFilter === 'redirect') {
    return item.status >= 300 && item.status < 400;
  }
  if (currentFilter === 'failed') {
    return item.status < 200 || item.status >= 400;
  }

  return true;
}

function renderTableHeader() {
  const thead = document.querySelector('#results-table thead tr');
  if (!thead) return;

  const cols = headersConfig[seoView];
  let html = '';
  cols.forEach(col => {
    if (col === 'Target URL' || col === 'Image URL' || col === 'Source Page') {
      html += `<th>${col}</th>`;
    } else if (col === 'Status' || col === 'H1 Count' || col === 'H2 Count' || col === 'Title Length' || col === 'Description Length' || col === 'Total Images' || col === 'Missing Alt Text') {
      html += `<th style="width: 120px;">${col}</th>`;
    } else if (col === 'Time') {
      html += `<th style="width: 90px;">${col}</th>`;
    } else {
      html += `<th>${col}</th>`;
    }
  });
  thead.innerHTML = html;
}

// Render table from scratch
function renderTable() {
  renderTableHeader();
  resultsTbody.innerHTML = '';
  
  let dataList = [];
  
  if (seoView === 'images') {
    scanResults.forEach(page => {
      if (page.images) {
        page.images.forEach(img => {
          dataList.push({
            url: img.url,
            alt: img.alt,
            missingAlt: img.missingAlt,
            pageUrl: page.url,
            status: 200
          });
        });
      }
    });
  } else if (seoView === 'titles' || seoView === 'descriptions' || seoView === 'headings') {
    // Only show HTML pages
    dataList = scanResults.filter(item => item.isHtml === true);
  } else {
    // Overview shows everything
    dataList = scanResults;
  }
  
  const filtered = dataList.filter(matchesFilters);
  
  if (filtered.length === 0) {
    resultsTbody.innerHTML = `
      <tr class="table-placeholder-row">
        <td colspan="${headersConfig[seoView].length}" class="table-placeholder">No matching results to display.</td>
      </tr>
    `;
    return;
  }

  filtered.forEach(item => {
    const row = createRowElement(item);
    resultsTbody.appendChild(row);
  });
  
  lucide.createIcons();
}

// Bind SEO dropdown selection and export events
if (seoViewSelect) {
  seoViewSelect.addEventListener('change', (e) => {
    seoView = e.target.value;
    renderTable();
  });
}

if (exportCsvBtn) {
  exportCsvBtn.addEventListener('click', exportToCSV);
}

function exportToCSV() {
  if (scanResults.length === 0) {
    alert("No scan results to export.");
    return;
  }

  const csvRows = [];
  let filename = "seo_spider_report.csv";
  
  try {
    const urlObj = new URL(scanResults[0].url);
    filename = `seo_spider_${seoView}_${urlObj.hostname}_${new Date().toISOString().slice(0, 10)}.csv`;
  } catch (e) {}

  if (seoView === 'images') {
    const headers = ["Image URL", "Status Code", "Alt Text", "Missing Alt Text", "Source Page"];
    csvRows.push(headers.join(","));

    const imagesList = [];
    scanResults.forEach(page => {
      if (page.images) {
        page.images.forEach(img => {
          imagesList.push({
            url: img.url,
            alt: img.alt,
            missingAlt: img.missingAlt,
            pageUrl: page.url
          });
        });
      }
    });

    imagesList.forEach(item => {
      const rowValues = [
        escapeCSVValue(item.url),
        "200",
        escapeCSVValue(item.alt || ""),
        item.missingAlt ? "True" : "False",
        escapeCSVValue(item.pageUrl)
      ];
      csvRows.push(rowValues.join(","));
    });
  } else {
    const headers = [
      "Address",
      "Status Code",
      "Content Type",
      "Title",
      "Title Length",
      "Meta Description",
      "Meta Description Length",
      "H1-1",
      "H1 Count",
      "H2-1",
      "H2 Count",
      "Canonical Link",
      "Word Count",
      "Total Images",
      "Images Missing Alt",
      "Inlinks Count",
      "Outlinks Count",
      "Response Time (s)",
      "Error"
    ];
    csvRows.push(headers.join(","));

    const pagesList = (seoView === 'titles' || seoView === 'descriptions' || seoView === 'headings')
      ? scanResults.filter(p => p.isHtml)
      : scanResults;

    pagesList.forEach(item => {
      const rowValues = [
        escapeCSVValue(item.url),
        item.status || "0",
        escapeCSVValue(item.contentType || "N/A"),
        escapeCSVValue(item.title || ""),
        item.titleLength || 0,
        escapeCSVValue(item.metaDesc || ""),
        item.metaDescLength || 0,
        escapeCSVValue(item.h1 || ""),
        item.h1Count || 0,
        escapeCSVValue(item.h2 || ""),
        item.h2Count || 0,
        escapeCSVValue(item.canonical || ""),
        item.wordCount || 0,
        item.imagesCount || 0,
        item.imagesMissingAlt || 0,
        getInlinksCount(item.url),
        item.outlinks ? item.outlinks.length : 0,
        item.elapsed || "0.00",
        escapeCSVValue(item.error || "")
      ];
      csvRows.push(rowValues.join(","));
    });
  }

  const csvContent = "data:text/csv;charset=utf-8," + csvRows.join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function escapeCSVValue(val) {
  if (val === undefined || val === null) return '""';
  const str = String(val);
  const escaped = str.replace(/"/g, '""');
  if (escaped.includes(',') || escaped.includes('\n') || escaped.includes('\r') || escaped.includes('"')) {
    return `"${escaped}"`;
  }
  return `"${escaped}"`;
}

// Search and Filter Events
searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value.trim();
  renderTable();
});

filterTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    filterTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    
    currentFilter = tab.getAttribute('data-filter');
    renderTable();
  });
});

clearLogBtn.addEventListener('click', () => {
  logConsole.innerHTML = '';
  appendLog('Logs cleared.', 'info');
});

// ==============================================
// TAB SWITCHING MANAGEMENT
// ==============================================
navTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    navTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');

    const targetTab = tab.getAttribute('data-tab');
    activeTab = targetTab;

    Object.keys(tabPanels).forEach(key => {
      if (key === targetTab) {
        tabPanels[key].classList.remove('hidden');
      } else {
        tabPanels[key].classList.add('hidden');
      }
    });

    if (activeTab === 'uptime-monitor') {
      fetchMonitors();
    }
  });
});

// ==============================================
// PAGESPEED ANALYTICS REPORTING
// ==============================================
pagespeedForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = pagespeedUrlInput.value.trim();
  if (!url) return;

  // Show loading spinner
  pagespeedLoading.classList.remove('hidden');
  pagespeedResults.classList.add('hidden');
  pagespeedBtn.disabled = true;
  pagespeedBtn.querySelector('span').textContent = 'Analyzing...';

  try {
    const res = await fetch(`/api/pagespeed?url=${encodeURIComponent(url)}`);
    const data = await res.json();

    if (data.error) {
      alert(`Error auditing page speed: ${data.error}`);
    } else {
      renderPageSpeedReport(data.mobile, data.desktop, data.note);
    }
  } catch (err) {
    console.error(err);
    alert('Failed to connect to PageSpeed API server.');
  } finally {
    pagespeedLoading.classList.add('hidden');
    pagespeedBtn.disabled = false;
    pagespeedBtn.querySelector('span').textContent = 'Audit Performance';
  }
});

function renderPageSpeedReport(mobile, desktop, note) {
  pagespeedResults.classList.remove('hidden');

  const warningBanner = document.getElementById('pagespeed-warning-banner');
  const warningText = document.getElementById('pagespeed-warning-text');
  
  if (note || (mobile && mobile.isSimulated) || (desktop && desktop.isSimulated)) {
    warningText.textContent = note || "Displaying a simulated report (add a custom API key in Settings for real audits).";
    warningBanner.classList.remove('hidden');
  } else {
    warningBanner.classList.add('hidden');
  }

  // Render Mobile Performance score
  if (mobile) {
    const mobileScore = mobile.score || 0;
    speedScoreValueMobile.textContent = mobileScore;
    const mobileOffset = 327 - (mobileScore / 100) * 327;
    speedMeterCircleMobile.style.strokeDashoffset = mobileOffset;

    speedMeterCircleMobile.classList.remove('score-pass', 'score-warn', 'score-fail');
    speedScoreValueMobile.classList.remove('text-score-pass', 'text-score-warn', 'text-score-fail');

    if (mobileScore >= 90) {
      speedMeterCircleMobile.classList.add('score-pass');
      speedScoreValueMobile.classList.add('text-score-pass');
    } else if (mobileScore >= 50) {
      speedMeterCircleMobile.classList.add('score-warn');
      speedScoreValueMobile.classList.add('text-score-warn');
    } else {
      speedMeterCircleMobile.classList.add('score-fail');
      speedScoreValueMobile.classList.add('text-score-fail');
    }

    // Set individual stats
    speedValFcpMobile.textContent = mobile.fcp || '--';
    speedValLcpMobile.textContent = mobile.lcp || '--';
    speedValTtiMobile.textContent = mobile.tti || '--';
    speedValSpeedindexMobile.textContent = mobile.speedIndex || '--';

    pagespeedMobileDiagnostics = mobile.diagnostics || [];
  }

  // Render Desktop Performance score
  if (desktop) {
    const desktopScore = desktop.score || 0;
    speedScoreValueDesktop.textContent = desktopScore;
    const desktopOffset = 327 - (desktopScore / 100) * 327;
    speedMeterCircleDesktop.style.strokeDashoffset = desktopOffset;

    speedMeterCircleDesktop.classList.remove('score-pass', 'score-warn', 'score-fail');
    speedScoreValueDesktop.classList.remove('text-score-pass', 'text-score-warn', 'text-score-fail');

    if (desktopScore >= 90) {
      speedMeterCircleDesktop.classList.add('score-pass');
      speedScoreValueDesktop.classList.add('text-score-pass');
    } else if (desktopScore >= 50) {
      speedMeterCircleDesktop.classList.add('score-warn');
      speedScoreValueDesktop.classList.add('text-score-warn');
    } else {
      speedMeterCircleDesktop.classList.add('score-fail');
      speedScoreValueDesktop.classList.add('text-score-fail');
    }

    // Set individual stats
    speedValFcpDesktop.textContent = desktop.fcp || '--';
    speedValLcpDesktop.textContent = desktop.lcp || '--';
    speedValTtiDesktop.textContent = desktop.tti || '--';
    speedValSpeedindexDesktop.textContent = desktop.speedIndex || '--';

    pagespeedDesktopDiagnostics = desktop.diagnostics || [];
  }

  // Render diagnostics list based on current active toggle
  renderPageSpeedDiagnostics();
}

function renderPageSpeedDiagnostics() {
  speedDiagnosticsList.innerHTML = '';
  const currentDiagnostics = activeDiagnosticsDevice === 'mobile' ? pagespeedMobileDiagnostics : pagespeedDesktopDiagnostics;

  if (currentDiagnostics && currentDiagnostics.length > 0) {
    currentDiagnostics.forEach(diag => {
      const li = document.createElement('li');
      li.className = 'diagnostic-item';
      li.innerHTML = `
        <div class="diagnostic-info">
          <span class="diagnostic-title">${diag.title}</span>
          <span class="diagnostic-desc">${diag.description}</span>
        </div>
        ${diag.displayValue ? `<span class="diagnostic-value">${diag.displayValue}</span>` : ''}
      `;
      speedDiagnosticsList.appendChild(li);
    });
  } else {
    speedDiagnosticsList.innerHTML = `<li class="placeholder-diagnostic">Everything looks great! No critical performance issues detected.</li>`;
  }
}

// Bind Device Toggle button listeners
const deviceToggleBtns = document.querySelectorAll('.device-toggle-btn');
deviceToggleBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    deviceToggleBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeDiagnosticsDevice = btn.getAttribute('data-device');
    renderPageSpeedDiagnostics();
  });
});

// ==============================================
// UPTIME MONITOR LOGIC
// ==============================================
async function fetchMonitors() {
  try {
    const res = await fetch('/api/monitors');
    const data = await res.json();
    monitorsList = data.monitors || [];
    monitorSettings = data.settings || {};

    updateUptimeBadgeUI();
    renderMonitorsTable();
  } catch (e) {
    console.error('Error fetching monitors:', e);
  }
}

function updateUptimeBadgeUI() {
  if (monitorSettings.notificationEnabled) {
    whatsappStatusLabel.textContent = 'Active';
    whatsappStatusLabel.className = 'badge badge-active';
  } else {
    whatsappStatusLabel.textContent = 'Disabled';
    whatsappStatusLabel.className = 'badge badge-inactive';
  }
}

function populateSettingsInputs() {
  settingsEnabled.checked = !!monitorSettings.notificationEnabled;
  settingsPagespeedKey.value = monitorSettings.pagespeedApiKey || '';
  settingsProvider.value = monitorSettings.provider || 'webhook';
  settingsWebhookUrl.value = monitorSettings.webhookUrl || '';
  settingsInstanceId.value = monitorSettings.ultramsgInstanceId || '';
  settingsToken.value = monitorSettings.ultramsgToken || '';
  settingsGroupJid.value = monitorSettings.ultramsgGroupJid || '';

  toggleProviderFields();
}

function toggleProviderFields() {
  const provider = settingsProvider.value;
  if (provider === 'webhook') {
    providerFieldsWebhook.classList.remove('hidden');
    providerFieldsUltramsg.classList.add('hidden');
  } else {
    providerFieldsWebhook.classList.add('hidden');
    providerFieldsUltramsg.classList.remove('hidden');
  }
}

settingsProvider.addEventListener('change', toggleProviderFields);

function renderMonitorsTable() {
  monitorsTbody.innerHTML = '';

  if (monitorsList.length === 0) {
    monitorsTbody.innerHTML = `
      <tr class="table-placeholder-row">
        <td colspan="5" class="table-placeholder">No websites configured for monitoring. Add one above!</td>
      </tr>
    `;
    return;
  }

  monitorsList.forEach(mon => {
    const tr = document.createElement('tr');

    let statusHtml = '';
    if (mon.status === 'UP') {
      statusHtml = `
        <div class="status-indicator-inline text-ok">
          <span class="beacon-dot up"></span> UP
        </div>
      `;
    } else if (mon.status === 'DOWN') {
      statusHtml = `
        <div class="status-indicator-inline text-failed">
          <span class="beacon-dot down"></span> DOWN
        </div>
      `;
    } else {
      statusHtml = `
        <div class="status-indicator-inline text-muted">
          <span class="beacon-dot pending"></span> PENDING
        </div>
      `;
    }

    const urlCell = `
      <div class="url-cell">
        <a href="${mon.url}" target="_blank" class="url-link">${mon.url}</a>
        ${mon.error ? `<div class="redirect-dest text-failed"><i data-lucide="alert-triangle"></i> <span>Reason: ${mon.error}</span></div>` : ''}
      </div>
    `;

    tr.innerHTML = `
      <td>${statusHtml}</td>
      <td>${urlCell}</td>
      <td><span class="latency-val text-light">${mon.latency || '0ms'}</span></td>
      <td><span class="time-val">${mon.lastChecked || 'Never'}</span></td>
      <td style="text-align: center;">
        <button class="btn-delete" data-id="${mon.id}">
          <i data-lucide="trash-2"></i> Delete
        </button>
      </td>
    `;

    tr.querySelector('.btn-delete').addEventListener('click', () => {
      deleteMonitor(mon.id);
    });

    monitorsTbody.appendChild(tr);
  });

  lucide.createIcons();
}

addMonitorForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = monitorUrlInput.value.trim();
  if (!url) return;

  try {
    const res = await fetch('/api/monitors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    const data = await res.json();

    if (data.error) {
      alert(data.error);
    } else {
      monitorUrlInput.value = '';
      fetchMonitors();
    }
  } catch (e) {
    console.error(e);
    alert('Failed to add monitored site.');
  }
});

async function deleteMonitor(monitorId) {
  if (!confirm('Are you sure you want to stop monitoring this website?')) return;

  try {
    const res = await fetch(`/api/monitors/${monitorId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      fetchMonitors();
    } else {
      alert(data.error || 'Failed to remove monitor.');
    }
  } catch (e) {
    console.error(e);
    alert('Error occurred while deleting monitor.');
  }
}

// Modal open/close handlers
openSettingsBtn.addEventListener('click', () => {
  populateSettingsInputs();
  settingsModal.classList.remove('hidden');
});

closeSettingsBtn.addEventListener('click', () => {
  settingsModal.classList.add('hidden');
});

settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) {
    settingsModal.classList.add('hidden');
  }
});

settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const payload = {
    provider: settingsProvider.value,
    webhookUrl: settingsWebhookUrl.value.trim(),
    ultramsgInstanceId: settingsInstanceId.value.trim(),
    ultramsgToken: settingsToken.value.trim(),
    ultramsgGroupJid: settingsGroupJid.value.trim(),
    notificationEnabled: settingsEnabled.checked,
    pagespeedApiKey: settingsPagespeedKey.value.trim()
  };

  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      monitorSettings = data.settings;
      updateUptimeBadgeUI();
      settingsModal.classList.add('hidden');
      alert('Alert settings saved successfully!');
    } else {
      alert(data.error || 'Failed to save settings.');
    }
  } catch (err) {
    console.error(err);
    alert('Failed to save settings to server.');
  }
});

testAlertBtn.addEventListener('click', async () => {
  const payload = {
    provider: settingsProvider.value,
    webhookUrl: settingsWebhookUrl.value.trim(),
    ultramsgInstanceId: settingsInstanceId.value.trim(),
    ultramsgToken: settingsToken.value.trim(),
    ultramsgGroupJid: settingsGroupJid.value.trim(),
    notificationEnabled: true,
    pagespeedApiKey: settingsPagespeedKey.value.trim()
  };

  testAlertBtn.disabled = true;
  testAlertBtn.textContent = 'Sending...';

  try {
    // Save settings first
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const res = await fetch('/api/test-alert', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      alert('Test alert triggered successfully! Check your WhatsApp Group or Webhook logs.');
    } else {
      alert(`Failed to send test alert: ${data.error}`);
    }
  } catch (err) {
    console.error(err);
    alert('Failed to trigger test notification. Server connection error.');
  } finally {
    testAlertBtn.disabled = false;
    testAlertBtn.textContent = 'Test Notification';
    fetchMonitors();
  }
});

// Sync Uptime monitors list and WhatsApp badge UI on page load
fetchMonitors();
