import { Router } from 'express';
import { openApiSpec } from './openapi.js';

const router = Router();

// Raw OpenAPI JSON (can also be imported directly into Postman / Insomnia!)
router.get('/docs.json', (_req, res) => {
  res.json(openApiSpec);
});

// High-contrast, ultra-legible dark OLED Swagger UI
router.get('/docs', (_req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self' https://unpkg.com https://fonts.googleapis.com https://fonts.gstatic.com 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'self' http://localhost:* https://*;"
  );
  res.type('html').send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>DRC Secure Chat — API Docs</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui.css" />
    <style>
      :root {
        --bg: #0b0d14;
        --surface: #131722;
        --surface-2: #1a2030;
        --border: #2a3248;
        --text: #f3f4f6;
        --text-muted: #b3bdd1;
        --accent: #8b5cf6;
        --accent-2: #6366f1;
        --get: #10b981;
        --post: #3b82f6;
        --put: #f59e0b;
        --patch: #a855f7;
        --delete: #f43f5e;
      }

      * { box-sizing: border-box; }

      body {
        margin: 0;
        background: var(--bg);
        color: var(--text);
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        -webkit-font-smoothing: antialiased;
      }

      /* Custom Brand Header */
      .drc-header {
        background: linear-gradient(135deg, #11162a 0%, #17122b 100%);
        border-bottom: 1px solid var(--border);
        padding: 18px 28px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .drc-brand {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .drc-logo {
        width: 40px;
        height: 40px;
        border-radius: 12px;
        background: linear-gradient(135deg, var(--accent-2), var(--accent));
        display: grid;
        place-items: center;
        font-size: 20px;
        box-shadow: 0 6px 20px rgba(99, 102, 241, 0.35);
      }
      .drc-brand h1 {
        margin: 0;
        font-size: 18px;
        font-weight: 700;
        color: #ffffff;
        letter-spacing: -0.01em;
      }
      .drc-brand p {
        margin: 2px 0 0;
        font-size: 12.5px;
        color: var(--text-muted);
      }
      .drc-actions {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .drc-pill {
        font-size: 12px;
        font-weight: 600;
        padding: 6px 12px;
        border-radius: 999px;
        border: 1px solid var(--border);
        background: rgba(255, 255, 255, 0.04);
        color: var(--text);
        text-decoration: none;
        transition: all 0.15s ease;
      }
      .drc-pill:hover {
        border-color: var(--accent);
        background: rgba(139, 92, 246, 0.14);
      }
      .drc-pill.green {
        color: #34d399;
        border-color: rgba(16, 185, 129, 0.4);
        background: rgba(16, 185, 129, 0.1);
      }

      /* Swagger UI Dark High-Contrast Overrides */
      .swagger-ui .topbar { display: none !important; }
      .swagger-ui {
        color: var(--text);
        font-family: 'Inter', sans-serif;
        max-width: 1280px;
        margin: 0 auto;
        padding: 12px 20px 60px;
      }

      .swagger-ui .info { margin: 22px 0 26px; }
      .swagger-ui .info .title {
        color: #ffffff !important;
        font-weight: 700;
        font-size: 28px;
      }
      .swagger-ui .info .title small {
        background: var(--accent-2) !important;
        color: #fff !important;
        border-radius: 999px;
        padding: 4px 10px;
      }
      .swagger-ui .info p,
      .swagger-ui .info li,
      .swagger-ui .info .base-url {
        color: var(--text-muted) !important;
        font-size: 14px;
        line-height: 1.6;
      }

      /* Scheme / Authorize bar */
      .swagger-ui .scheme-container {
        background: var(--surface) !important;
        border: 1px solid var(--border);
        border-radius: 14px;
        box-shadow: none !important;
        padding: 16px 20px;
        margin-bottom: 22px;
      }
      .swagger-ui .servers > label {
        color: var(--text) !important;
        font-weight: 600;
      }
      .swagger-ui select {
        background: var(--surface-2) !important;
        color: #ffffff !important;
        border: 1px solid var(--border) !important;
        border-radius: 8px;
        box-shadow: none !important;
        padding: 8px 12px;
      }

      .swagger-ui .btn {
        border-radius: 8px !important;
        font-weight: 600 !important;
        box-shadow: none !important;
        transition: all 0.15s ease;
      }
      .swagger-ui .btn.authorize {
        color: #34d399 !important;
        border: 1.5px solid #10b981 !important;
        background: rgba(16, 185, 129, 0.12) !important;
      }
      .swagger-ui .btn.authorize svg { fill: #34d399 !important; }
      .swagger-ui .btn.execute {
        background: linear-gradient(135deg, var(--accent-2), var(--accent)) !important;
        border: none !important;
        color: #fff !important;
      }
      .swagger-ui .btn.cancel {
        color: #fda4af !important;
        border-color: var(--delete) !important;
      }
      .swagger-ui .btn.try-out__btn {
        color: #e5e7eb !important;
        border: 1px solid var(--border) !important;
        background: var(--surface-2) !important;
      }

      /* Filter Input */
      .swagger-ui .filter-container {
        margin: 0 0 20px;
      }
      .swagger-ui .filter-container .operation-filter-input {
        background: var(--surface) !important;
        color: #ffffff !important;
        border: 1.5px solid var(--border) !important;
        border-radius: 10px !important;
        padding: 10px 14px !important;
        font-size: 14px !important;
      }
      .swagger-ui .filter-container .operation-filter-input::placeholder {
        color: #7c8aa5 !important;
      }

      /* Section Tag Headers */
      .swagger-ui .opblock-tag-section {
        margin-bottom: 18px;
      }
      .swagger-ui .opblock-tag {
        color: #ffffff !important;
        border-bottom: 1px solid var(--border) !important;
        font-size: 19px !important;
        font-weight: 700 !important;
        padding: 12px 10px !important;
      }
      .swagger-ui .opblock-tag small {
        color: var(--text-muted) !important;
        font-weight: 400 !important;
        font-size: 13px !important;
      }
      .swagger-ui .opblock-tag svg {
        fill: var(--text-muted) !important;
      }

      /* Endpoint Cards */
      .swagger-ui .opblock {
        border-radius: 12px !important;
        border-width: 1px !important;
        box-shadow: none !important;
        margin: 0 0 12px !important;
        background: var(--surface) !important;
      }
      .swagger-ui .opblock .opblock-summary {
        padding: 10px 14px !important;
        border-bottom-color: var(--border) !important;
      }
      .swagger-ui .opblock .opblock-summary-path,
      .swagger-ui .opblock .opblock-summary-path__deprecated {
        color: #ffffff !important;
        font-family: 'JetBrains Mono', monospace !important;
        font-size: 14px !important;
        font-weight: 600 !important;
      }
      .swagger-ui .opblock .opblock-summary-description {
        color: var(--text-muted) !important;
        font-size: 13px !important;
      }
      .swagger-ui .opblock .opblock-summary-method {
        border-radius: 8px !important;
        font-weight: 700 !important;
        font-size: 12px !important;
        min-width: 78px !important;
        padding: 6px 0 !important;
        color: #ffffff !important;
      }
      .swagger-ui .opblock-summary-control svg,
      .swagger-ui .authorization__btn svg {
        fill: #cbd5e1 !important;
      }

      .swagger-ui .opblock.opblock-get { border-color: rgba(16, 185, 129, 0.45) !important; background: rgba(16, 185, 129, 0.06) !important; }
      .swagger-ui .opblock.opblock-get .opblock-summary-method { background: var(--get) !important; }

      .swagger-ui .opblock.opblock-post { border-color: rgba(59, 130, 246, 0.45) !important; background: rgba(59, 130, 246, 0.06) !important; }
      .swagger-ui .opblock.opblock-post .opblock-summary-method { background: var(--post) !important; }

      .swagger-ui .opblock.opblock-put { border-color: rgba(245, 158, 11, 0.45) !important; background: rgba(245, 158, 11, 0.06) !important; }
      .swagger-ui .opblock.opblock-put .opblock-summary-method { background: var(--put) !important; color: #111827 !important; }

      .swagger-ui .opblock.opblock-patch { border-color: rgba(168, 85, 247, 0.45) !important; background: rgba(168, 85, 247, 0.06) !important; }
      .swagger-ui .opblock.opblock-patch .opblock-summary-method { background: var(--patch) !important; }

      .swagger-ui .opblock.opblock-delete { border-color: rgba(244, 63, 94, 0.45) !important; background: rgba(244, 63, 94, 0.06) !important; }
      .swagger-ui .opblock.opblock-delete .opblock-summary-method { background: var(--delete) !important; }

      /* Expanded Body */
      .swagger-ui .opblock-body {
        background: var(--surface) !important;
        border-radius: 0 0 12px 12px;
      }
      .swagger-ui .opblock-section-header {
        background: var(--surface-2) !important;
        border-bottom: 1px solid var(--border) !important;
        box-shadow: none !important;
      }
      .swagger-ui .opblock-section-header h4,
      .swagger-ui .opblock-section-header label,
      .swagger-ui .opblock-description-wrapper p,
      .swagger-ui .parameter__name,
      .swagger-ui .parameter__type,
      .swagger-ui .parameter__in,
      .swagger-ui .response-col_status,
      .swagger-ui .response-col_description,
      .swagger-ui .response-col_links,
      .swagger-ui table thead tr th,
      .swagger-ui table thead tr td,
      .swagger-ui .tab li button.tablinks,
      .swagger-ui .model-title,
      .swagger-ui .model,
      .swagger-ui .prop-type,
      .swagger-ui .prop-format {
        color: var(--text) !important;
      }
      .swagger-ui .parameter__type { color: #93c5fd !important; font-family: 'JetBrains Mono', monospace; }
      .swagger-ui .parameter__in { color: var(--text-muted) !important; }
      .swagger-ui .parameter__name.required::after { color: #fb7185 !important; }
      .swagger-ui .opblock-description-wrapper p,
      .swagger-ui .renderedMarkdown p {
        color: #d1d5db !important;
      }

      /* Inputs & Textareas */
      .swagger-ui input[type="text"],
      .swagger-ui input[type="password"],
      .swagger-ui input[type="email"],
      .swagger-ui textarea,
      .swagger-ui .body-param__text {
        background: #0d1018 !important;
        color: #f9fafb !important;
        border: 1px solid #334155 !important;
        border-radius: 8px !important;
        font-family: 'JetBrains Mono', monospace !important;
        font-size: 13px !important;
      }
      .swagger-ui input::placeholder,
      .swagger-ui textarea::placeholder {
        color: #64748b !important;
      }

      /* Code / Response Blocks */
      .swagger-ui .microlight,
      .swagger-ui pre.microlight,
      .swagger-ui .highlight-code pre {
        background: #090b10 !important;
        color: #e2e8f0 !important;
        border: 1px solid var(--border) !important;
        border-radius: 10px !important;
        font-family: 'JetBrains Mono', monospace !important;
        font-size: 12.5px !important;
        line-height: 1.55 !important;
        padding: 14px !important;
      }
      .swagger-ui .responses-inner h4,
      .swagger-ui .responses-inner h5 {
        color: #e5e7eb !important;
      }

      /* Schemas Box */
      .swagger-ui section.models {
        background: var(--surface) !important;
        border: 1px solid var(--border) !important;
        border-radius: 12px !important;
      }
      .swagger-ui section.models h4 {
        color: #ffffff !important;
        border-bottom-color: var(--border) !important;
      }
      .swagger-ui section.models .model-container {
        background: var(--surface-2) !important;
        border-radius: 8px !important;
        margin: 8px 14px !important;
      }
      .swagger-ui .model-box {
        background: transparent !important;
      }

      /* Authorize Modal */
      .swagger-ui .dialog-ux .modal-ux {
        background: var(--surface) !important;
        border: 1px solid var(--border) !important;
        border-radius: 14px !important;
        color: var(--text) !important;
      }
      .swagger-ui .dialog-ux .modal-ux-header {
        border-bottom-color: var(--border) !important;
      }
      .swagger-ui .dialog-ux .modal-ux-header h3,
      .swagger-ui .dialog-ux .modal-ux-content h4,
      .swagger-ui .dialog-ux .modal-ux-content p,
      .swagger-ui .dialog-ux .modal-ux-content label {
        color: var(--text) !important;
      }
      .swagger-ui .dialog-ux .modal-ux-header .close-modal svg {
        fill: var(--text) !important;
      }
    </style>
  </head>
  <body>
    <header class="drc-header">
      <div class="drc-brand">
        <div class="drc-logo">🔒</div>
        <div>
          <h1>DRC Secure Chat — API Explorer</h1>
          <p>Zero-Knowledge E2EE Chat · 24h Stories · Daily Snaps · Neon PostgreSQL</p>
        </div>
      </div>
      <div class="drc-actions">
        <span class="drc-pill green">● Live v${openApiSpec.info.version}</span>
        <a class="drc-pill" href="/api/health" target="_blank">Health Check</a>
        <a class="drc-pill" href="/api/docs.json" target="_blank">OpenAPI JSON</a>
      </div>
    </header>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => {
        window.ui = SwaggerUIBundle({
          url: '/api/docs.json',
          dom_id: '#swagger-ui',
          deepLinking: true,
          filter: true,
          docExpansion: 'list',
          defaultModelsExpandDepth: 1,
          displayRequestDuration: true,
          tryItOutEnabled: true,
          persistAuthorization: true,
        });
      };
    </script>
  </body>
</html>`);
});

export default router;
