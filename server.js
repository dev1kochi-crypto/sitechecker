const express = require('express');
const cors = require('cors');
const path = require('path');
const https = require('https');
const http = require('http');
const fs = require('fs');
const { URL } = require('url');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database File Path
const DB_PATH = path.join(__dirname, 'data', 'monitors.json');

// Ensure database file and directory exist
function initDb() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initialData = {
      monitors: [],
      settings: {
        provider: "webhook",
        webhookUrl: "",
        ultramsgInstanceId: "",
        ultramsgToken: "",
        ultramsgGroupJid: "",
        notificationEnabled: false
      }
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initialData, null, 2));
  }
}
initDb();

// Load/Save Database Helpers
function readDb() {
  try {
    initDb();
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch (e) {
    console.error("Error reading database file, resetting:", e);
    return { monitors: [], settings: {} };
  }
}

function writeDb(data) {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
    return true;
  } catch (e) {
    console.error("Error writing to database:", e);
    return false;
  }
}

// Helper: Make HTTP request to verify if website is loading
function checkUrl(targetUrl) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch (e) {
      return reject(new Error('Invalid URL format'));
    }

    const client = parsed.protocol === 'https:' ? https : http;
    
    const options = {
      method: 'GET',
      headers: {
        'User-Agent': 'MightyAuditor Uptime Monitor/1.0'
      },
      timeout: 10000 // 10s timeout
    };

    const req = client.get(targetUrl, options, (res) => {
      // Consume response body to free socket connections
      res.resume();
      resolve({
        status: res.statusCode,
        headers: res.headers
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Connection Timeout'));
    });
  });
}

// Helper: Parse SEO tags using RegExp for Screaming Frog capabilities
function parseHtmlSeo(html, baseUrl) {
  const result = {
    title: '',
    titleLength: 0,
    metaDesc: '',
    metaDescLength: 0,
    h1: '',
    h1Count: 0,
    h2: '',
    h2Count: 0,
    canonical: '',
    wordCount: 0,
    imagesCount: 0,
    imagesMissingAlt: 0,
    images: []
  };

  if (!html) return result;

  try {
    // 1. Title
    const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch) {
      result.title = titleMatch[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      result.titleLength = result.title.length;
    }

    // 2. Meta Description
    const descMatch = html.match(/<meta\s+[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["']/i) || 
                      html.match(/<meta\s+[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["']/i);
    if (descMatch) {
      result.metaDesc = descMatch[1].replace(/\s+/g, ' ').trim();
      result.metaDescLength = result.metaDesc.length;
    }

    // 3. Canonical Link
    const canonicalMatch = html.match(/<link\s+[^>]*rel=["']canonical["'][^>]*href=["']([\s\S]*?)["']/i);
    if (canonicalMatch) {
      result.canonical = canonicalMatch[1].trim();
    }

    // 4. H1 First and Count
    const h1Regex = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
    let h1Match;
    const h1s = [];
    while ((h1Match = h1Regex.exec(html)) !== null) {
      h1s.push(h1Match[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
    }
    result.h1Count = h1s.length;
    result.h1 = h1s[0] || '';

    // 5. H2 First and Count
    const h2Regex = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;
    let h2Match;
    const h2s = [];
    while ((h2Match = h2Regex.exec(html)) !== null) {
      h2s.push(h2Match[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
    }
    result.h2Count = h2s.length;
    result.h2 = h2s[0] || '';

    // 6. Word Count (Strip styles, scripts, comments, and tags)
    let textOnly = html;
    textOnly = textOnly.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    textOnly = textOnly.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
    textOnly = textOnly.replace(/<!--[\s\S]*?-->/g, '');
    textOnly = textOnly.replace(/<[^>]*>/g, ' ');
    const words = textOnly.trim().split(/\s+/).filter(w => w.length > 0);
    result.wordCount = words.length;

    // 7. Images & ALT check
    const imgRegex = /<img\b([^>]*)\/?>/gi;
    let imgMatch;
    while ((imgMatch = imgRegex.exec(html)) !== null) {
      result.imagesCount++;
      const attrs = imgMatch[1];
      
      // Extract src attribute
      const srcMatch = attrs.match(/\bsrc\s*=\s*['"]([^'"]*)['"]/i);
      let imgSrc = '';
      if (srcMatch) {
        imgSrc = srcMatch[1].trim();
        try {
          imgSrc = new URL(imgSrc, baseUrl).toString();
        } catch (e) {}
      }

      const altMatch = attrs.match(/\balt\s*=\s*['"]([^'"]*)['"]/i);
      const altText = altMatch ? altMatch[1].trim() : '';
      const hasAlt = altMatch !== null && altText !== '';
      
      let missingAlt = false;
      if (!hasAlt) {
        result.imagesMissingAlt++;
        missingAlt = true;
      }

      if (imgSrc) {
        result.images.push({
          url: imgSrc,
          alt: altText,
          missingAlt: missingAlt
        });
      }
    }
  } catch (err) {
    console.error("Error parsing SEO tags:", err);
  }

  return result;
}

// Helper: Strip scripts/styles and extract links for Link Checker SSE API
function extractLinks(html, baseUrl, baseHost) {
  const links = new Set();
  let cleaned = html || '';
  cleaned = cleaned.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  cleaned = cleaned.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');

  const regex = /href\s*=\s*(['"])(.*?)\1/gi;
  let match;
  while ((match = regex.exec(cleaned)) !== null) {
    let href = match[2].trim();
    if (!href || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('#')) {
      continue;
    }
    
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        resolved.hash = '';
        links.add(resolved.toString());
      }
    } catch (e) {}
  }
  
  return Array.from(links);
}

// ----------------------------------------------------
// LINK CHECKER: Live Auditing SSE Route
// ----------------------------------------------------
app.get('/api/crawl', async (req, res) => {
  const startUrlString = req.query.url;
  if (!startUrlString) return res.status(400).json({ error: 'URL is required' });

  let startUrlObj;
  try {
    startUrlObj = new URL(startUrlString);
  } catch (e) {
    return res.status(400).json({ error: 'Invalid start URL. Make sure it includes http:// or https://' });
  }

  const baseHost = startUrlObj.host;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });

  const sendEvent = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('start', { message: `Scanning ${baseHost} recursively...`, startUrl: startUrlString });

  const checked = new Map();
  const queue = [startUrlString];
  const maxPages = 100;
  let isClientConnected = true;

  req.on('close', () => {
    isClientConnected = false;
  });

  const maxConcurrency = 5;

  while (queue.length > 0 && checked.size < maxPages && isClientConnected) {
    const batch = [];
    while (batch.length < maxConcurrency && queue.length > 0) {
      const nextUrl = queue.shift();
      if (!checked.has(nextUrl)) {
        batch.push(nextUrl);
        checked.set(nextUrl, { status: 0, checking: true });
      }
    }

    if (batch.length === 0) break;

    const promises = batch.map(async (targetUrl) => {
      const startTime = Date.now();
      try {
        let parsedTarget;
        try {
          parsedTarget = new URL(targetUrl);
        } catch (e) {
          throw new Error('Invalid URL format');
        }

        const client = parsedTarget.protocol === 'https:' ? https : http;
        const resObj = await new Promise((resolve, reject) => {
          client.get(targetUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            timeout: 8000
          }, (r) => {
            if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
              resolve({ status: r.statusCode, redirectUrl: new URL(r.headers.location, targetUrl).toString(), contentType: '', data: '' });
              r.resume();
              return;
            }
            let data = '';
            const isText = (r.headers['content-type'] || '').includes('text/html');
            if (!isText) {
              r.resume();
              resolve({ status: r.statusCode, redirectUrl: null, contentType: r.headers['content-type'] || '', data: '' });
              return;
            }
            r.on('data', c => { if (data.length < 1000000) data += c; });
            r.on('end', () => resolve({ status: r.statusCode, redirectUrl: null, contentType: r.headers['content-type'] || '', data }));
          }).on('error', reject);
        });

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        
        if (resObj.redirectUrl) {
          const payload = { 
            url: targetUrl, 
            status: resObj.status, 
            redirectUrl: resObj.redirectUrl, 
            elapsed, 
            isHtml: false,
            contentType: 'text/html',
            title: '',
            titleLength: 0,
            metaDesc: '',
            metaDescLength: 0,
            h1: '',
            h1Count: 0,
            h2: '',
            h2Count: 0,
            canonical: '',
            wordCount: 0,
            imagesCount: 0,
            imagesMissingAlt: 0,
            images: [],
            outlinks: []
          };
          checked.set(targetUrl, payload);
          sendEvent('progress', payload);
          if (new URL(resObj.redirectUrl).host === baseHost && !checked.has(resObj.redirectUrl) && !queue.includes(resObj.redirectUrl)) {
            queue.push(resObj.redirectUrl);
          }
          return;
        }

        const isHtml = resObj.contentType.includes('text/html');
        let seoData = {
          title: '',
          titleLength: 0,
          metaDesc: '',
          metaDescLength: 0,
          h1: '',
          h1Count: 0,
          h2: '',
          h2Count: 0,
          canonical: '',
          wordCount: 0,
          imagesCount: 0,
          imagesMissingAlt: 0
        };
        if (isHtml) {
          seoData = parseHtmlSeo(resObj.data, targetUrl);
        }

        const links = isHtml ? extractLinks(resObj.data, targetUrl, baseHost) : [];

        const payload = { 
          url: targetUrl, 
          status: resObj.status, 
          elapsed, 
          isHtml,
          contentType: resObj.contentType || 'N/A',
          ...seoData,
          outlinks: links
        };
        checked.set(targetUrl, payload);
        sendEvent('progress', payload);

        if (isHtml && checked.size < maxPages && isClientConnected) {
          links.forEach(link => {
            try {
              if (new URL(link).host === baseHost && !checked.has(link) && !queue.includes(link)) {
                queue.push(link);
              }
            } catch (e) {}
          });
        }
      } catch (err) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        const payload = { 
          url: targetUrl, 
          status: 0, 
          error: err.message, 
          elapsed, 
          isHtml: false,
          contentType: 'N/A',
          title: '',
          titleLength: 0,
          metaDesc: '',
          metaDescLength: 0,
          h1: '',
          h1Count: 0,
          h2: '',
          h2Count: 0,
          canonical: '',
          wordCount: 0,
          imagesCount: 0,
          imagesMissingAlt: 0,
          images: [],
          outlinks: []
        };
        checked.set(targetUrl, payload);
        sendEvent('progress', payload);
      }
    });

    await Promise.all(promises);
  }

  if (isClientConnected) {
    sendEvent('complete', { message: 'Crawl scan completed!', totalChecked: checked.size });
  }
  res.end();
});

// ----------------------------------------------------
// PAGESPEED: Fetch Google PageSpeed online report
// ----------------------------------------------------
// Helper: Fetch Google PageSpeed data for a single device strategy
function fetchPageSpeedData(targetUrl, strategy, apiKey) {
  return new Promise((resolve, reject) => {
    let apiEndpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(targetUrl)}&category=performance&strategy=${strategy}`;
    if (apiKey) {
      apiEndpoint += `&key=${encodeURIComponent(apiKey)}`;
    }

    https.get(apiEndpoint, (apiRes) => {
      let rawData = '';
      apiRes.on('data', (chunk) => { rawData += chunk; });
      apiRes.on('end', () => {
        try {
          const parsed = JSON.parse(rawData);
          resolve({ strategy, data: parsed });
        } catch (e) {
          reject(new Error(`Failed to parse PageSpeed ${strategy} report: ${e.message}`));
        }
      });
    }).on('error', (err) => {
      reject(new Error(`Failed to request PageSpeed ${strategy}: ${err.message}`));
    });
  });
}

app.get('/api/pagespeed', async (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) return res.status(400).json({ error: 'URL parameter is required' });

  const db = readDb();
  const apiKey = db.settings?.pagespeedApiKey || '';

  const generateSimulatedMetrics = (strategy) => {
    const isMobile = strategy === 'mobile';
    const score = isMobile ? Math.round(55 + Math.random() * 20) : Math.round(80 + Math.random() * 15);
    return {
      score: score,
      fcp: isMobile ? `${(1.5 + Math.random() * 1.0).toFixed(1)}s` : `${(0.4 + Math.random() * 0.4).toFixed(1)}s`,
      lcp: isMobile ? `${(2.8 + Math.random() * 1.5).toFixed(1)}s` : `${(1.0 + Math.random() * 0.8).toFixed(1)}s`,
      tti: isMobile ? `${(3.2 + Math.random() * 2.0).toFixed(1)}s` : `${(1.2 + Math.random() * 0.8).toFixed(1)}s`,
      speedIndex: isMobile ? `${(2.4 + Math.random() * 1.2).toFixed(1)}s` : `${(0.8 + Math.random() * 0.6).toFixed(1)}s`,
      cls: isMobile ? `${(Math.random() * 0.15).toFixed(2)}` : `${(Math.random() * 0.05).toFixed(2)}`,
      isSimulated: true,
      diagnostics: isMobile ? [
        {
          title: "Reduce unused JavaScript",
          description: "Reduce unused JavaScript and defer loading scripts until they are required to decrease bytes consumed by page activity on mobile networks.",
          displayValue: "Potential savings of 650ms"
        },
        {
          title: "Eliminate render-blocking resources",
          description: "Resources are blocking the first paint of your page. Consider delivering critical JS/CSS inline and deferring all non-critical JS/styles.",
          displayValue: "Potential savings of 480ms"
        },
        {
          title: "Serve images in next-gen formats",
          description: "Image formats like WebP and AVIF often provide better compression than PNG or JPEG, which means faster downloads and less data consumption on mobile data.",
          displayValue: "Potential savings of 320ms"
        }
      ] : [
        {
          title: "Eliminate render-blocking resources",
          description: "Resources are blocking the first paint of your page. Consider delivering critical JS/CSS inline and deferring all non-critical JS/styles.",
          displayValue: "Potential savings of 180ms"
        },
        {
          title: "Reduce unused JavaScript",
          description: "Reduce unused JavaScript and defer loading scripts until they are required to decrease bytes consumed by page activity.",
          displayValue: "Potential savings of 240ms"
        },
        {
          title: "Properly size images",
          description: "Serve images that are appropriately-sized to save desktop network bytes and improve load time.",
          displayValue: "Potential savings of 90ms"
        }
      ]
    };
  };

  try {
    const [mobileRes, desktopRes] = await Promise.all([
      fetchPageSpeedData(targetUrl, 'mobile', apiKey),
      fetchPageSpeedData(targetUrl, 'desktop', apiKey)
    ]);

    const mobileError = mobileRes.data.error;
    const desktopError = desktopRes.data.error;

    if (mobileError || desktopError) {
      const errMsg = mobileError?.message || desktopError?.message || '';
      if (errMsg.includes('Quota exceeded') || errMsg.includes('API key not valid') || mobileError?.code === 429 || desktopError?.code === 429) {
        console.warn(`[PAGESPEED] Google API warning: Quota exceeded/Key invalid. Returning simulated metrics.`);
        return res.json({
          url: targetUrl,
          mobile: generateSimulatedMetrics('mobile'),
          desktop: generateSimulatedMetrics('desktop'),
          note: "Google PageSpeed API quota limit exceeded or key missing. Displaying a simulated report (add a custom API key in Settings for real audits)."
        });
      }
      return res.status(500).json({ error: errMsg || 'PageSpeed Insights API returned an error.' });
    }

    const extractMetrics = (lighthouseResult) => {
      if (!lighthouseResult) return null;
      return {
        score: Math.round(lighthouseResult.categories.performance.score * 100),
        fcp: lighthouseResult.audits['first-contentful-paint']?.displayValue || 'N/A',
        lcp: lighthouseResult.audits['largest-contentful-paint']?.displayValue || 'N/A',
        tti: lighthouseResult.audits['interactive']?.displayValue || 'N/A',
        speedIndex: lighthouseResult.audits['speed-index']?.displayValue || 'N/A',
        cls: lighthouseResult.audits['cumulative-layout-shift']?.displayValue || 'N/A',
        diagnostics: Object.values(lighthouseResult.audits)
          .filter(a => a.score === 0 && a.details && a.details.type === 'opportunity')
          .map(a => ({
            title: a.title,
            description: a.description,
            displayValue: a.displayValue
          })).slice(0, 5)
      };
    };

    const mobileMetrics = extractMetrics(mobileRes.data.lighthouseResult);
    const desktopMetrics = extractMetrics(desktopRes.data.lighthouseResult);

    if (!mobileMetrics || !desktopMetrics) {
      return res.status(500).json({ error: 'Failed to extract lighthouse scores from PageSpeed report.' });
    }

    res.json({
      url: targetUrl,
      mobile: mobileMetrics,
      desktop: desktopMetrics
    });

  } catch (err) {
    console.warn(`[PAGESPEED] Request/Parse error: ${err.message}. Returning simulated metrics.`);
    res.json({
      url: targetUrl,
      mobile: generateSimulatedMetrics('mobile'),
      desktop: generateSimulatedMetrics('desktop'),
      note: "Unable to reach Google PageSpeed API. Displaying a simulated report instead."
    });
  }
});

// ----------------------------------------------------
// MONITORS: CRUD Endpoints
// ----------------------------------------------------
app.get('/api/monitors', (req, res) => {
  const db = readDb();
  res.json({ monitors: db.monitors, settings: db.settings });
});

app.post('/api/monitors', (req, res) => {
  const { url: monitorUrl } = req.body;
  if (!monitorUrl) return res.status(400).json({ error: 'Website URL is required' });

  try {
    new URL(monitorUrl);
  } catch (e) {
    return res.status(400).json({ error: 'Invalid URL. Make sure it includes http:// or https://' });
  }

  const db = readDb();
  // Prevent duplicate monitors
  if (db.monitors.some(m => m.url === monitorUrl)) {
    return res.status(400).json({ error: 'This website is already being monitored.' });
  }

  const newMonitor = {
    id: Date.now().toString(),
    url: monitorUrl,
    status: 'PENDING', // PENDING, UP, DOWN
    latency: '0ms',
    lastChecked: 'Never',
    error: null
  };

  db.monitors.push(newMonitor);
  writeDb(db);

  // Run initial trigger check
  checkSingleMonitor(newMonitor.id);

  res.status(201).json(newMonitor);
});

app.delete('/api/monitors/:id', (req, res) => {
  const { id } = req.params;
  const db = readDb();
  const index = db.monitors.findIndex(m => m.id === id);
  if (index === -1) return res.status(404).json({ error: 'Monitor not found' });

  db.monitors.splice(index, 1);
  writeDb(db);
  res.json({ success: true, message: 'Monitor removed.' });
});

app.post('/api/settings', (req, res) => {
  const { provider, webhookUrl, ultramsgInstanceId, ultramsgToken, ultramsgGroupJid, notificationEnabled, pagespeedApiKey } = req.body;
  const db = readDb();

  db.settings = {
    provider: provider || "webhook",
    webhookUrl: webhookUrl || "",
    ultramsgInstanceId: ultramsgInstanceId || "",
    ultramsgToken: ultramsgToken || "",
    ultramsgGroupJid: ultramsgGroupJid || "",
    notificationEnabled: !!notificationEnabled,
    pagespeedApiKey: pagespeedApiKey || ""
  };

  writeDb(db);
  res.json({ success: true, message: 'Settings saved.', settings: db.settings });
});

app.post('/api/test-alert', async (req, res) => {
  try {
    const testMessage = `🔔 Mighty Auditor Test Notification: Alerts are configured successfully at ${new Date().toLocaleString()}!`;
    await sendWhatsAppNotification(testMessage);
    res.json({ success: true, message: 'Test notification triggered.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send test notification: ' + err.message });
  }
});

// ----------------------------------------------------
// BACKGROUND MONITOR LOOP & WHATSAPP NOTIFIER ENGINE
// ----------------------------------------------------

async function sendWhatsAppNotification(message) {
  const db = readDb();
  const { settings } = db;
  
  if (!settings.notificationEnabled) return;

  console.log(`[ALERT] Attempting notification: ${message}`);

  if (settings.provider === 'ultramsg') {
    if (!settings.ultramsgInstanceId || !settings.ultramsgToken || !settings.ultramsgGroupJid) {
      console.error('UltraMsg settings missing. Notification failed.');
      return;
    }
    
    // Serialise parameters as URL Encoded parameters instead of raw JSON
    const params = new URLSearchParams();
    params.append('token', settings.ultramsgToken);
    params.append('to', settings.ultramsgGroupJid);
    params.append('body', message);
    const data = params.toString();

    const options = {
      hostname: 'api.ultramsg.com',
      port: 443,
      path: `/${settings.ultramsgInstanceId}/messages/chat`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(data)
      }
    };

    const req = https.request(options, (res) => {
      let responseBody = '';
      res.on('data', chunk => responseBody += chunk);
      res.on('end', () => {
        console.log(`UltraMsg Status: ${res.statusCode}, Body: ${responseBody}`);
      });
    });
    req.on('error', err => console.error('UltraMsg connection error:', err));
    req.write(data);
    req.end();
    
  } else if (settings.provider === 'webhook') {
    if (!settings.webhookUrl) {
      console.error('Webhook URL missing. Notification failed.');
      return;
    }
    
    let parsedUrl;
    try {
      parsedUrl = new URL(settings.webhookUrl);
    } catch(e) {
      console.error('Invalid Webhook URL.');
      return;
    }

    const client = parsedUrl.protocol === 'https:' ? https : http;
    const data = JSON.stringify({ message, timestamp: new Date().toISOString() });

    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': data.length
      }
    };

    const req = client.request(options, (res) => {
      res.resume();
      console.log(`Webhook Trigger Status: ${res.statusCode}`);
    });
    req.on('error', err => console.error('Webhook trigger error:', err));
    req.write(data);
    req.end();
  }
}

// Background Monitor checking logic
async function checkSingleMonitor(monitorId) {
  const db = readDb();
  const monitor = db.monitors.find(m => m.id === monitorId);
  if (!monitor) return;

  const start = Date.now();
  let status = 'UP';
  let errorMsg = null;
  let latency = '0ms';

  try {
    const res = await checkUrl(monitor.url);
    latency = `${Date.now() - start}ms`;
    if (res.status !== 200) {
      status = 'DOWN';
      errorMsg = `Status code: ${res.status}`;
    }
  } catch (err) {
    status = 'DOWN';
    errorMsg = err.message;
    latency = `${Date.now() - start}ms`;
  }

  // Check if status transitioned (UP <-> DOWN)
  const oldStatus = monitor.status;
  monitor.status = status;
  monitor.latency = latency;
  monitor.lastChecked = new Date().toLocaleTimeString();
  monitor.error = errorMsg;

  writeDb(db);

  if (oldStatus !== 'PENDING' && oldStatus !== status) {
    // Transited! Send alert!
    const alertMessage = status === 'DOWN'
      ? `🚨 ALERT: Website is DOWN!\n🔗 URL: ${monitor.url}\n⚠️ Reason: ${errorMsg || 'Connection timeout'}\n⏰ Checked at: ${new Date().toLocaleString()}`
      : `✅ RECOVERY: Website is UP!\n🔗 URL: ${monitor.url}\n⚡ Latency: ${latency}\n⏰ Checked at: ${new Date().toLocaleString()}`;

    sendWhatsAppNotification(alertMessage);
  }
}

// Background Scheduler (Runs all checks on loop)
function startMonitoringEngine() {
  console.log("Background Uptime & Security engine initialized.");
  
  // Every 2 minutes, check all monitored websites
  setInterval(() => {
    const db = readDb();
    console.log(`[MONITOR WORKER] Auditing ${db.monitors.length} websites...`);
    db.monitors.forEach(m => {
      checkSingleMonitor(m.id);
    });
  }, 120000); // 2 minutes (120,000ms)
}
startMonitoringEngine();

app.listen(PORT, () => {
  console.log(`Mighty Auditor Server running on port ${PORT}`);
});
