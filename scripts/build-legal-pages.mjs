/*
 * Builds the static legal, account-help, about, contact and extension pages.
 * Run: node scripts/build-legal-pages.mjs
 * Generated HTML is committed so the Express server can serve it directly.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'backend', 'public');
const EFFECTIVE = '10 December 2026';
const CONTACT = 'futurexlab1@gmail.com';

const nav = `
      <nav class="nav-links" aria-label="Main navigation">
        <a class="nav-link" href="/#tools">Trust analyzers</a>
        <a class="nav-link" href="/tools/message">Message scanner</a>
        <a class="nav-link" href="/tools/provenance">Authenticity</a>
        <a class="nav-link" href="/extension">Extension</a>
        <a class="nav-link" href="/about">About</a>
        <a class="nav-link" href="/contact">Support</a>
      </nav>`;

const footer = `
  <footer class="site-footer">
    <div class="container footer-main">
      <div class="footer-brand">
        <a class="brand" href="/"><img src="/brand/logo-mark.svg" alt="" width="34" height="34" /><span><b>Future<em>X</em></b><small>Lab</small></span></a>
        <p>Trust intelligence and provenance tools for people making decisions inside complex systems. Built to show evidence, not certainty.</p>
      </div>
      <div class="footer-col">
        <h3>Tools</h3>
        <a href="/#tools">Trust analyzers</a>
        <a href="/tools/message">Message scanner</a>
        <a href="/tools/provenance">Authenticity</a>
        <a href="/extension">Browser extension</a>
      </div>
      <div class="footer-col">
        <h3>Account</h3>
        <a href="/dashboard">Dashboard</a>
        <a href="/data-controls">Data controls</a>
        <a href="/contact">Support</a>
        <a href="/api/health">Service status</a>
      </div>
      <div class="footer-col">
        <h3>Trust</h3>
        <a href="/privacy">Privacy policy</a>
        <a href="/terms">Terms &amp; conditions</a>
        <a href="/cookies">Cookies &amp; storage</a>
        <a href="/ai-disclaimer">AI &amp; analysis disclaimer</a>
        <a href="/about">About FutureX</a>
        <a href="/licenses">Licences &amp; credits</a>
      </div>
    </div>
    <div class="container footer-bottom">
      <span>&copy; 2026 FutureX Lab. Independent research and product studio.</span>
      <div>
        <button class="cookie-settings-link" type="button" data-cookie-settings>Cookie settings</button>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="#top">Back to top &uarr;</a>
      </div>
    </div>
  </footer>`;

function shell({ slug, title, description, body, scripts = '', styles = '', bodyClass = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#f2efe6" />
  <meta name="description" content="${description}" />
  <title>${title} &middot; FutureX Lab</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/brand/favicon-32.png" sizes="32x32" type="image/png" />
  <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=IBM+Plex+Mono:wght@400;500&family=Instrument+Serif:ital@0;1&family=Public+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/brand.css?v=1" />
  <link rel="stylesheet" href="/account.css?v=5" />
  ${styles}
</head>
<body id="top"${bodyClass ? ` class="${bodyClass}"` : ''}>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header" id="navbar">
    <div class="container header-inner">
      <a class="brand" href="/" aria-label="FutureX Lab home">
        <img src="/brand/logo-mark.svg" alt="" width="34" height="34" />
        <span><b>Future<em>X</em></b><small>Lab</small></span>
      </a>${nav}
      <div class="nav-actions">
        <button class="icon-button" type="button" data-cookie-settings aria-label="Cookie settings" title="Cookie settings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="9.5" cy="15" r="1" fill="currentColor"/></svg>
        </button>
        <a class="btn btn-small" href="/dashboard" data-auth-link>Account</a>
        <a class="btn btn-primary btn-small" href="/sign-in" data-auth-link>Sign in</a>
        <button class="menu-button" id="menuToggle" type="button" aria-expanded="false" aria-controls="mobileMenu" aria-label="Open navigation"><span></span><span></span></button>
      </div>
    </div>
  </header>
  <div class="mobile-menu" id="mobileMenu">
    <div class="container">
      <a href="/#tools">Trust analyzers <span>01</span></a>
      <a href="/tools/message">Message scanner <span>02</span></a>
      <a href="/tools/provenance">Authenticity <span>03</span></a>
      <a href="/extension">Browser extension <span>04</span></a>
      <a href="/about">About <span>05</span></a>
      <a href="/contact">Support <span>06</span></a>
    </div>
  </div>
  <main id="main">
${body}
  </main>
${footer}
  <script src="/site.js?v=3"></script>
  ${scripts}
</body>
</html>
`;
}

function legalDoc({ eyebrow, heading, lede, meta = EFFECTIVE, toc = [], content, reviewNote = false }) {
  return `
    <section class="legal-hero">
      <div class="container">
        <p class="eyebrow">${eyebrow}</p>
        <h1>${heading}</h1>
        <p class="lede">${lede}</p>
        <div class="legal-meta"><span>Effective ${meta}</span><span>FutureX Lab</span><span>Plain-language notice</span></div>
      </div>
    </section>
    <section class="section legal-section">
      <div class="container legal-layout">
        <nav class="legal-nav" aria-label="On this page">
          <h2>On this page</h2>
          ${toc.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('\n          ')}
        </nav>
        <article class="legal-doc">
          ${
            reviewNote
              ? `<p class="legal-note"><strong>Review status.</strong> This page describes the shipped software in plain language. It is not legal advice. The operator of a public deployment must have it reviewed by a qualified lawyer for the hosting region, consumer-law obligations and provider contracts before relying on it.</p>`
              : ''
          }
          ${content}
        </article>
      </div>
    </section>`;
}

const privacy = legalDoc({
  eyebrow: 'Trust / Privacy',
  heading: 'Privacy, <em>without the fog.</em>',
  lede:
    'What FutureX Lab collects when you use the analyzers, the extension or an account; where it goes; how long it stays; and how to get it back or delete it.',
  toc: [
    ['scope', 'Scope and operator'],
    ['data', 'What we collect'],
    ['ai', 'AI processing'],
    ['cookies', 'Cookies and local storage'],
    ['why', 'Why we process it'],
    ['sharing', 'Sharing and providers'],
    ['retention', 'Retention'],
    ['security', 'Security'],
    ['rights', 'Your choices and rights'],
    ['children', 'Age and children'],
    ['changes', 'Changes and contact']
  ],
  reviewNote: true,
  content: `
    <h2 id="scope">1. Scope and operator</h2>
    <p>This notice applies to the FutureX Lab website, message and link scanners, trust analyzers, content-provenance checks, account area, browser extension and Windows desktop app. The service is operated by the FutureX Lab project. Privacy and support enquiries go to <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
    <p>This repository can be self-hosted. If you use a deployment run by someone else, that operator is responsible for the deployment and may add its own notices. A public operator must replace the contact and jurisdiction details on this page with its own.</p>

    <h2 id="data">2. What we collect</h2>
    <h3>Account information</h3>
    <ul>
      <li>Your name, email address, a bcrypt password hash, account role and status, email-verification state and timestamps.</li>
      <li>Optional profile fields you choose to add: role, company or school, location, website, timezone, avatar colour and a short bio.</li>
      <li>Preferences: account email, sign-in alerts and product updates.</li>
    </ul>
    <h3>Security information</h3>
    <ul>
      <li>Sign-in time, a keyed hash of the IP address (not the raw address in the database), coarse location derived from hosting headers where available, and a browser and operating-system label from the user-agent.</li>
      <li>Security events such as suspicious sign-ins, password changes and extension token creation. These are used for account protection and are not sold or used for advertising.</li>
    </ul>
    <h3>Analyses and history</h3>
    <ul>
      <li>For each signed-in analysis: the tool used, title, score, verdict, confidence, summary, takeaways, signals, metrics, AI provider and model, timestamps, and source metadata.</li>
      <li>A short preview of submitted source material is stored with the result: up to 300 characters of pasted policy, terms, platform or text-provenance content, the analysed URL and page title, or file name and size. Uploaded image, video and document bytes are processed in memory and are not stored.</li>
      <li>Desktop checks run locally. Their history is kept in the app's own user-data folder and is uploaded only when you explicitly choose to save a result or load account history. Saved results follow the same server-side retention rules described here.</li>
    </ul>
    <h3>Usage and consent</h3>
    <ul>
      <li>If you accept optional analytics: first-party event names, page paths without query strings, coarse country code, device type and a small set of numeric or boolean metadata. No advertising identifiers, cross-site tracking, precise location or raw analysis content.</li>
      <li>Your cookie and storage choices, including a server-side consent record when you are signed in.</li>
    </ul>
    <h3>Support and feedback</h3>
    <ul>
      <li>Your name, email address, topic, message, the page you came from and any rating you give. Contact-form messages are also delivered by email to the support inbox.</li>
    </ul>
    <h3>Extension data</h3>
    <ul>
      <li>Extension access tokens are stored only as SHA-256 hashes with a label, creation time, last-use time and revocation time.</li>
      <li>Site-specific settings and your token are stored in the extension's own browser storage. Page text or selected text leaves your browser only after you explicitly confirm an analysis. The extension does not collect your browsing history.</li>
    </ul>

    <h2 id="ai">3. AI processing</h2>
    <p>X Lab AI explains reports saved to your account using their FutureX evidence. This runs on FutureX without sending the report to an AI provider. When you opt in for a general guidance topic, the service sends the published question to the configured AI provider. The assistant does not retain a chat history.</p>
    <p>The deterministic analyzers produce the score and signals. On analyzer routes that support optional AI, the model rewrites those findings in plain language when the operator has configured a provider and you explicitly consent to an AI explanation. In that case, an excerpt of the submitted text (up to about 2,600 characters) and the deterministic findings are sent to the configured provider. The verdict is never delegated to the model.</p>
    <ul>
      <li><strong>Groq</strong> is a third-party AI provider. Requests are made server-to-server; FutureX Lab does not include your account name or email in the prompt. Groq's own retention and processing terms apply to the request.</li>
      <li><strong>Ollama</strong> is an optional self-hosted or operator-hosted model. In that mode, prompts are sent to the endpoint configured by the operator.</li>
      <li>If no provider is configured or the provider fails, the analyzers still return their deterministic result without an AI explanation.</li>
    </ul>
    <p>Do not submit privileged legal material, trade secrets, health data, credentials or other sensitive personal data to the analyzers or an AI explanation. FutureX Lab is a research and productivity tool, not a confidential legal or medical service.</p>

    <h2 id="cookies">4. Cookies and local storage</h2>
    <p>Essential storage is always on because the service cannot authenticate you or protect forms without it. Optional analytics and interface preferences run only after you choose them. The full list is on the <a href="/cookies">Cookies &amp; storage</a> page.</p>

    <h2 id="why">5. Why we process it</h2>
    <ul>
      <li><strong>To provide the service you ask for:</strong> run analyses, save history and operate your account.</li>
      <li><strong>To keep the service safe:</strong> authenticate sessions, prevent abuse, rate-limit requests, detect suspicious sign-ins and maintain audit records.</li>
      <li><strong>With your consent:</strong> optional analytics, interface preferences and product updates. You can withdraw consent at any time.</li>
      <li><strong>To communicate:</strong> send verification, password, security and deletion notices, and reply to support messages.</li>
      <li><strong>To improve the product:</strong> use aggregated, consent-gated usage counts and feedback to understand what needs work.</li>
    </ul>
    <p>Where a legal basis is needed, the operator relies on performance of the service contract, legitimate interests in security and reliability, and consent for optional analytics and marketing. The operator must confirm that these bases fit its jurisdiction.</p>

    <h2 id="sharing">6. Sharing and providers</h2>
    <p>We do not sell personal data and we do not run third-party advertising or cross-site tracking. Data is shared only with providers needed to operate the service:</p>
    <ul>
      <li><strong>Hosting and database infrastructure</strong> selected by the operator. A PostgreSQL database may store the same records described here.</li>
      <li><strong>Groq</strong> for AI explanations when Groq is configured and you consent.</li>
      <li><strong>Gmail / Google SMTP</strong> for transactional email delivery from the project support address.</li>
      <li><strong>Google Fonts</strong> to load typography. Your browser contacts Google and your IP address is visible to that provider; fonts are not used for tracking by FutureX Lab.</li>
      <li><strong>Authorities</strong> only where a valid legal request requires disclosure, or to protect the service and its users from abuse.</li>
    </ul>
    <p>Administrators can see account, usage and feedback records needed to operate the service. They cannot see passwords, plaintext extension tokens, raw uploaded files or the full text of analyses through the admin dashboard.</p>

    <h2 id="retention">7. Retention</h2>
    <ul>
      <li><strong>Analyses:</strong> up to 500 per account; older entries are pruned automatically. Analyses older than the configured retention period (365 days by default, minimum 30) are removed by a scheduled retention pass.</li>
      <li><strong>Activity:</strong> the most recent 200 events per account.</li>
      <li><strong>Analytics events:</strong> 90 days.</li>
      <li><strong>Security and notification records:</strong> up to 180 days. Verification tokens expire after 24 hours; password reset tokens after one hour.</li>
      <li><strong>Feedback and contact messages:</strong> retained while needed to handle the request and improve the product, then removed by operator policy.</li>
      <li><strong>Deleted accounts:</strong> profile, analyses, activity, consent, events and extension tokens are removed from the live database immediately. Encrypted backups and infrastructure logs may persist for a limited period under the operator's backup schedule.</li>
    </ul>

    <h2 id="security">8. Security</h2>
    <p>Passwords are hashed with bcrypt. Sessions use httpOnly cookies and token-version invalidation; extension tokens are hashed at rest and can be revoked individually. Forms use CSRF protection, state-changing requests are rate-limited, uploads are size-limited and website analysis blocks private-network destinations. Security email includes the time, approximate location and device label of the event so you can recognise it.</p>
    <p>No system is perfectly secure. If you believe your account was accessed without permission, reset your password, sign out all devices and contact <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

    <h2 id="rights">9. Your choices and rights</h2>
    <ul>
      <li><strong>Access and export:</strong> download a JSON copy of your account, analyses, activity and consent record from the <a href="/dashboard">dashboard</a>.</li>
      <li><strong>Correction:</strong> edit your name and profile details in the dashboard.</li>
      <li><strong>Deletion:</strong> delete individual analyses or your whole account. Account deletion requires your password and sends a final confirmation email.</li>
      <li><strong>Consent:</strong> change cookie and storage choices from the footer at any time. Withdrawing analytics consent stops new optional events.</li>
      <li><strong>Security email:</strong> sign-in alerts can be switched off. Critical transactional notices about password changes or account deletion are sent regardless, because they protect the account.</li>
      <li><strong>Complaint:</strong> contact the operator first. Depending on your jurisdiction you may also complain to your local data-protection authority.</li>
    </ul>

    <h2 id="children">10. Age and children</h2>
    <p>FutureX Lab is intended for people aged 16 and over. Do not create an account or submit personal data if you are younger. The operator must confirm the minimum age and parental-consent rules that apply in its jurisdiction.</p>

    <h2 id="changes">11. Changes and contact</h2>
    <p>Material changes will be reflected in the effective date and, where appropriate, announced by email or in the product. Questions, requests and security reports: <a href="mailto:${CONTACT}">${CONTACT}</a>. Please do not send passwords, API keys or private documents by email.</p>
  `
});

const terms = legalDoc({
  eyebrow: 'Trust / Terms',
  heading: 'The rules of <em>the lab.</em>',
  lede:
    'A plain-language agreement for using FutureX Lab. It explains what the service does, what it does not promise, and the behaviour that keeps the lab useful and safe.',
  toc: [
    ['service', 'The service'],
    ['accounts', 'Accounts'],
    ['acceptable', 'Acceptable use'],
    ['content', 'Your content'],
    ['results', 'Results and AI limits'],
    ['thirdparty', 'Third-party material'],
    ['availability', 'Availability and changes'],
    ['liability', 'Disclaimers and liability'],
    ['termination', 'Suspension and termination'],
    ['law', 'Governing law'],
    ['contact', 'Contact']
  ],
  reviewNote: true,
  content: `
    <h2 id="service">1. The service</h2>
    <p>FutureX Lab provides deterministic analyzers for messages, links, privacy policies, terms, platform practices and website credibility; provenance checks for text, documents, images and video; an account area; a browser extension; and a Windows desktop app. Some features require an account. The service is a research and productivity tool, not a law firm, detector service, certification body or emergency service.</p>

    <h2 id="accounts">2. Accounts</h2>
    <ul>
      <li>Provide accurate information, keep your password private and use a unique password. You are responsible for activity under your account.</li>
      <li>You must be at least 16 years old. The operator must verify the minimum age for its jurisdiction.</li>
      <li>Verify your email address when asked. Security and recovery messages are sent to that address.</li>
      <li>Do not share extension tokens. Revoke a token from the extension page or dashboard if it is exposed.</li>
    </ul>

    <h2 id="acceptable">3. Acceptable use</h2>
    <p>You may use FutureX Lab for lawful research, review, education and personal safety checks. You may not:</p>
    <ul>
      <li>Analyse other people's private documents, messages or data without their permission, or use the service for surveillance, harassment, discrimination or retaliation.</li>
      <li>Circumvent rate limits, authentication, access controls or the website SSRF protections, or probe private networks and internal services.</li>
      <li>Upload malware or content you do not have the right to process, or attempt to break the service, other accounts or provider systems.</li>
      <li>Use results to accuse a person of misconduct, deny them an opportunity or make a legal, academic or employment decision without independent human review and a lawful basis.</li>
      <li>Resell, rebrand or misrepresent the service as providing certified legal, forensic or detector outcomes.</li>
    </ul>
    <p>Automated requests are limited. The operator may suspend accounts that abuse the service, endanger others or create legal or security risk.</p>

    <h2 id="content">4. Your content</h2>
    <p>You keep ownership of the text, files, URLs and feedback you submit. You grant the operator a limited licence to host, process, transmit and display that content only to operate the features you request, protect the service and comply with law. This licence ends when the content is deleted, subject to backup and legal-retention requirements.</p>
    <p>Uploaded image, video and document bytes are processed in memory and are not kept as files. Short previews, results and metadata are stored as described in the <a href="/privacy">Privacy Policy</a>. Do not submit material you are not allowed to share with the configured AI provider.</p>

    <h2 id="results">5. Results and AI limits</h2>
    <p>Analyzers use deterministic rules and signals, but they see only the material supplied and cannot verify facts, intent or context. Confidence labels describe evidence coverage, not a guarantee. AI explanations can be incomplete or wrong; they are generated from the findings and a short excerpt and must be checked against the source.</p>
    <p>X Lab AI offers general defensive guidance and explains reports owned by your account. It uses saved analysis evidence and cannot alter the report or its verdict.</p>
    <p>Nothing in the service is legal advice, a legal opinion, a compliance certification, a forensic determination or proof that content was generated by AI. Read the <a href="/ai-disclaimer">AI &amp; analysis disclaimer</a> before relying on a result. Always review the evidence and obtain professional advice where the stakes are high.</p>

    <h2 id="thirdparty">6. Third-party material</h2>
    <p>Website analysis fetches publicly reachable pages. Third-party sites, policies and providers have their own terms and privacy practices. FutureX Lab does not control them and is not responsible for their content, availability or accuracy. Do not use the website analyzer to bypass access controls or to fetch content you are not entitled to read.</p>

    <h2 id="availability">7. Availability and changes</h2>
    <p>The service is provided on an as-is, as-available basis. Features may change, degrade or be withdrawn, including AI explanations when a provider is unavailable. The operator may perform maintenance, apply rate limits, adjust retention within the published minimum and update these terms. Material changes will be reflected in the effective date.</p>

    <h2 id="liability">8. Disclaimers and liability</h2>
    <p>To the maximum extent permitted by law, the operator disclaims implied warranties of merchantability, fitness for a particular purpose, accuracy and non-infringement. The operator is not liable for indirect, incidental, special, consequential or punitive loss, or for decisions made in reliance on an automated result.</p>
    <p>Where liability cannot lawfully be excluded, it is limited to the amount you paid for the service in the twelve months before the claim, or the minimum permitted by law. Nothing in these terms limits rights that consumer law makes non-waivable. The operator must have counsel confirm this clause for the deployment jurisdiction.</p>

    <h2 id="termination">9. Suspension and termination</h2>
    <p>You can delete your account at any time from the dashboard. The operator may suspend or terminate access for a material breach, security risk, legal requirement or prolonged inactivity, and will provide notice where practicable. On termination, data is handled as described in the Privacy Policy. Provisions that by their nature should survive, including disclaimers and liability limits, continue to apply.</p>

    <h2 id="law">10. Governing law</h2>
    <p>These terms are governed by the laws of the operator's principal place of business, without regard to conflict-of-law rules. The operator must insert the correct jurisdiction and venue before public launch. Consumers keep the protection of mandatory law in their country of residence.</p>

    <h2 id="contact">11. Contact</h2>
    <p>Questions about these terms: <a href="mailto:${CONTACT}">${CONTACT}</a>. Security reports and privacy requests are welcome; please do not include passwords, keys or private documents in the first message.</p>
  `
});

const cookies = legalDoc({
  eyebrow: 'Trust / Storage',
  heading: 'Cookies and storage, <em>listed plainly.</em>',
  lede:
    'FutureX Lab uses a small amount of storage to keep you signed in, protect forms and remember your choices. Optional analytics run only after you accept them.',
  toc: [
    ['categories', 'Three categories'],
    ['essential', 'Essential storage'],
    ['optional', 'Optional storage'],
    ['extension', 'Extension storage'],
    ['thirdparty', 'Third-party requests'],
    ['controls', 'Your controls']
  ],
  content: `
    <h2 id="categories">1. Three categories</h2>
    <p>Essential storage is required for authentication and security and cannot be switched off while you use the service. Optional analytics and interface preferences are off until you choose them. Marketing email is separate from browser storage and is controlled in the consent panel and account preferences.</p>
    <div class="legal-table-wrap">
      <table class="legal-table">
        <thead><tr><th>Name</th><th>Type</th><th>Purpose</th><th>Lifetime</th><th>Category</th></tr></thead>
        <tbody>
          <tr><td><code>token</code></td><td>httpOnly cookie</td><td>Signed-in session; invalidated when you sign out all devices or change your password.</td><td>7 days</td><td>Essential</td></tr>
          <tr><td><code>fx_csrf</code></td><td>cookie</td><td>Double-submit token that protects state-changing requests from cross-site forgery.</td><td>180 days</td><td>Essential</td></tr>
          <tr><td><code>fx_analytics</code></td><td>cookie</td><td>Records whether optional analytics consent is currently granted, so the server can reject events without consent.</td><td>180 days</td><td>Essential marker</td></tr>
          <tr><td><code>fx_consent_v1</code></td><td>localStorage</td><td>Your cookie and storage choices, including the consent version.</td><td>Until cleared</td><td>Essential</td></tr>
          <tr><td><code>fx_cursor_v1</code></td><td>localStorage</td><td>Whether you enabled the optional custom pointer effect.</td><td>Until cleared</td><td>Preference</td></tr>
          <tr><td>Extension settings</td><td>chrome.storage</td><td>Extension token, per-site controls, prompt dismissal and notification preference. Never browsing history.</td><td>Until removed or token revoked</td><td>Extension</td></tr>
        </tbody>
      </table>
    </div>

    <h2 id="essential">2. Essential storage</h2>
    <p>The session cookie is httpOnly, SameSite=Lax and Secure in production. The CSRF cookie is readable by our own script so it can echo the token in a request header; it contains no personal data. We also store your consent choice locally so the banner does not reappear on every page.</p>
    <p>Server-side security includes rate-limit counters held in memory and short-lived verification and reset tokens. These are not advertising cookies.</p>

    <h2 id="optional">3. Optional storage and analytics</h2>
    <p>If you accept analytics, the site sends first-party events such as page views and feature use to <code>/api/events</code>. Events include the page path (without query strings), a coarse country code from hosting headers, a device type and limited metadata. They do not include raw IP addresses, precise location, advertising identifiers, cross-site identifiers, analysis text or file contents. Events are retained for 90 days.</p>
    <p>The preference and cursor choices change only the interface. They are not used for advertising or profiling.</p>

    <h2 id="extension">4. Extension storage</h2>
    <p>The browser extension stores its access token and per-site settings in the extension's own storage. It requests access to a site only when you choose to check that site, and it does not keep a list of the pages you visit. Selected text is sent for analysis only after you confirm. Revoking a token on the website stops the extension from authenticating.</p>

    <h2 id="thirdparty">5. Third-party requests</h2>
    <p>Some account and information pages load fonts from Google Fonts, which means your browser contacts Google's font service and your IP address is visible to Google. The site does not embed third-party advertising, social pixels or cross-site analytics. When AI is used, the server contacts Groq or the configured Ollama endpoint; those requests come from the server, not from a tracking script in your browser.</p>

    <h2 id="controls">6. Your controls</h2>
    <ul>
      <li>Use <button class="link-button" type="button" data-cookie-settings>Cookie settings</button> in the footer or the consent panel to change optional categories.</li>
      <li>Rejecting optional storage does not block the analyzers or your account.</li>
      <li>Clear site data in your browser to remove local choices. You will be asked again on the next visit.</li>
      <li>Manage the extension token and per-site access from the <a href="/extension">extension page</a>.</li>
      <li>Questions: <a href="mailto:${CONTACT}">${CONTACT}</a>.</li>
    </ul>
  `
});

const disclaimer = legalDoc({
  eyebrow: 'Trust / AI & analysis',
  heading: 'Evidence, not <em>a verdict.</em>',
  lede:
    'FutureX Lab shows what a rule set can observe and how confident it is in that evidence. It cannot prove authorship, legality or intent.',
  toc: [
    ['how', 'How the analyzers work'],
    ['confidence', 'What confidence means'],
    ['ai', 'What AI does and does not do'],
    ['authorship', 'AI-authorship signals'],
    ['extension', 'Extension results'],
    ['use', 'Responsible use'],
    ['errors', 'Reporting a problem']
  ],
  content: `
    <h2 id="how">1. How the analyzers work</h2>
    <p>Trust analyzers use deterministic rules and weighted signals to look for clauses, practices and page characteristics. Provenance tools inspect stylometry or file metadata. The score is a summary of the evidence the rules found in the material supplied; it is not a statistical probability of wrongdoing.</p>
    <p>Coverage depends on what the tool can see. A policy may be incomplete, a page may block automated access, a document may have no metadata, and a screenshot or scan may hide the original structure. Absence of a signal is not proof that a practice is absent.</p>

    <h2 id="confidence">2. What confidence means</h2>
    <p>Confidence describes how much evidence the tool had, not how likely a conclusion is to be correct. Low confidence means the text or file was short, sparse or partially extracted. High confidence means more evidence was available. Both labels can coexist with an incorrect interpretation; read the individual signals and their evidence before acting.</p>

    <h2 id="ai">3. What AI does and does not do</h2>
    <p>The deterministic result is the source of truth. When you consent to an AI explanation, AI may rewrite the summary and suggest takeaways. It receives the findings and a short excerpt, not your password or account identity. It can misunderstand context, omit nuance or produce plausible but incorrect language. The model never decides the verdict.</p>
    <p>AI output is not a legal opinion, compliance certification, forensic report or detector result. When AI is unavailable, the deterministic result remains valid and is shown without an AI explanation.</p>

    <h2 id="authorship">4. AI-authorship and provenance signals</h2>
    <p>Stylometric and metadata checks can suggest patterns associated with machine assistance or editing, but they cannot establish who wrote a text or how an image or video was made. Human writing can look machine-like; machine-assisted writing can look human. Metadata can be removed, added or altered.</p>
    <p>Do not use these signals alone to accuse someone of misconduct, reject academic work, deny employment or make a legal decision. If a decision matters, preserve the original file, examine the full context, hear the person's explanation and involve a qualified human reviewer.</p>

    <h2 id="extension">5. Extension results</h2>
    <p>The extension analyses the page or selected text you explicitly choose. It may miss cookie banners loaded in frames, content behind a login or policies linked from a different domain. Its local prompt and per-site controls are convenience features, not a security guarantee. The extension does not collect browsing history and does not transmit content until you confirm.</p>

    <h2 id="use">6. Responsible use</h2>
    <ul>
      <li>Treat results as a starting point for reading the source, not a substitute for it.</li>
      <li>Do not present a score as a certification or a finding of illegality.</li>
      <li>Do not submit other people's private material without permission.</li>
      <li>For legal, employment, academic, medical or safety decisions, obtain independent professional review.</li>
    </ul>

    <h2 id="errors">7. Reporting a problem</h2>
    <p>If a result looks wrong, send the tool, the source, what you expected and what you saw to <a href="mailto:${CONTACT}">${CONTACT}</a> or use the <a href="/contact">support form</a>. Do not send passwords, keys or private documents. We use reports to improve the rules and the evidence shown.</p>
  `
});

const dataControls = legalDoc({
  eyebrow: 'Account / Data',
  heading: 'Your account, <em>your controls.</em>',
  lede:
    'Export what we store, delete a single analysis or the whole account, change consent and revoke extension access without emailing support.',
  toc: [
    ['export', 'Export your data'],
    ['delete', 'Delete an analysis or account'],
    ['consent', 'Change consent'],
    ['security', 'Security controls'],
    ['extension', 'Extension access'],
    ['retention', 'Retention and backups'],
    ['help', 'Need help?']
  ],
  content: `
    <h2 id="export">1. Export your data</h2>
    <p>Open the <a href="/dashboard">dashboard</a> and choose <strong>Export my data</strong>. The JSON file includes your account and profile, preferences, consent record, extension token metadata (never the secret), saved analyses and activity. Uploaded images, videos and documents are not included because their bytes are not stored.</p>

    <h2 id="delete">2. Delete an analysis or account</h2>
    <ul>
      <li><strong>One analysis:</strong> open it in history and delete it. This removes the saved result and its source preview.</li>
      <li><strong>All history:</strong> use <strong>Clear all history</strong>. Your account remains active.</li>
      <li><strong>Whole account:</strong> enter your password and type DELETE in the security panel. We send a final confirmation email, remove the live records and sign you out. The action cannot be undone.</li>
    </ul>
    <p>If you cannot sign in, use <a href="/reset-password">password reset</a>. If you have lost access to the email address, contact support and be prepared to verify ownership without sending a password.</p>

    <h2 id="consent">3. Change consent</h2>
    <p>Use <button class="link-button" type="button" data-cookie-settings>Cookie settings</button> anywhere in the footer to accept, reject or customise optional analytics and preferences. Signed-in consent is also stored with your account so it follows you across devices. Marketing email can be switched off in profile preferences; critical security notices still send.</p>

    <h2 id="security">4. Security controls</h2>
    <ul>
      <li>Change your password from the dashboard. Other sessions are signed out automatically.</li>
      <li>Use <strong>Sign out all devices</strong> if a session may be exposed.</li>
      <li>Review the last sign-in time, approximate location and device label shown in your account.</li>
      <li>Keep your email account secure; it is the recovery path for FutureX Lab.</li>
    </ul>

    <h2 id="extension">5. Extension access</h2>
    <p>Create and revoke extension tokens from the <a href="/extension">extension page</a>. Tokens are shown once and stored hashed. Revoking a token immediately stops that extension from authenticating; per-site controls in the extension still decide which sites it may inspect.</p>

    <h2 id="retention">6. Retention and backups</h2>
    <p>Live deletion is immediate. Encrypted backups, hosting logs and security records may persist for a limited period under the operator's schedule before rotating out. The <a href="/privacy#retention">Privacy Policy</a> lists the current retention windows. Analyses are capped at 500 per account and pruned after the configured retention period.</p>

    <h2 id="help">7. Need help?</h2>
    <p>Use the <a href="/contact">support form</a> or email <a href="mailto:${CONTACT}">${CONTACT}</a>. Include your account email and the request; never send your password, a reset link or an extension token.</p>
  `
});

const about = `
    <section class="legal-hero">
      <div class="container">
        <p class="eyebrow">About / FutureX Lab</p>
        <h1>Instruments for <em>opaque systems.</em></h1>
        <p class="lede">FutureX Lab is an independent research and product studio building small, legible tools for people who have to make decisions inside systems they did not design.</p>
      </div>
    </section>
    <section class="section legal-section">
      <div class="container legal-layout">
        <nav class="legal-nav" aria-label="On this page">
          <h2>Principles</h2>
          <a href="#why">Why this exists</a>
          <a href="#how">How we build</a>
          <a href="#limits">What we refuse</a>
          <a href="#contact">Work with us</a>
        </nav>
        <article class="legal-doc">
          <h2 id="why">Why this exists</h2>
          <p>Privacy policies, terms, platform permissions and provenance claims are written for institutions, not for the people who have to live with them. The result is a familiar asymmetry: the document is long, the decision is immediate, and the evidence is hard to see.</p>
          <p>FutureX Lab makes the evidence visible. It reads the fine print, separates strong signals from weak ones, and says what it cannot know. The goal is not to replace judgement. It is to give judgement better material.</p>

          <h2 id="how">How we build</h2>
          <ul>
            <li><strong>Deterministic first.</strong> Rules, weights and evidence are the source of truth. AI explains; it does not decide.</li>
            <li><strong>Show the working.</strong> Every result exposes its signals, confidence and caveats. A score without evidence is theatre.</li>
            <li><strong>Reversible choices.</strong> Consent is granular, accounts can be exported and deleted, and extension access can be revoked.</li>
            <li><strong>Plain language.</strong> Legal and technical complexity is not an excuse for vague copy.</li>
            <li><strong>Small surface area.</strong> The stack is Express and vanilla JavaScript. Fewer moving parts are easier to inspect, run and trust.</li>
          </ul>

          <h2 id="limits">What we refuse</h2>
          <p>We do not sell personal data, run advertising pixels or claim that a score proves misconduct. We do not present AI-authorship signals as forensic proof. We do not ask for passwords by email or hide optional tracking behind a default. And we do not pretend that a deterministic rule set can replace a lawyer, a journalist, a teacher or a human reviewer.</p>
          <p>The platform is a working product, not a certification body. Its legal pages are plain-language drafts that require review by a qualified professional for each deployment jurisdiction.</p>

          <h2 id="contact">Work with us</h2>
          <p>Questions, research collaborations, accessibility reports and security disclosures are welcome at <a href="mailto:${CONTACT}">${CONTACT}</a> or through the <a href="/contact">support form</a>. If you are deploying FutureX Lab yourself, the repository README contains the operator checklist.</p>
        </article>
      </div>
    </section>`;

const contact = `
    <section class="legal-hero">
      <div class="container">
        <p class="eyebrow">Support / Contact</p>
        <h1>Tell us what <em>is not working.</em></h1>
        <p class="lede">A person reads every message. Use this form for product questions, privacy requests, accessibility reports and security disclosures.</p>
        <div class="legal-meta"><span>Support inbox: ${CONTACT}</span><span>Typical reply: 2–3 working days</span></div>
      </div>
    </section>
    <section class="section legal-section">
      <div class="container contact-layout">
        <div class="panel contact-panel">
          <h2>Send a message</h2>
          <p class="panel-note">Do not include passwords, API keys, extension tokens or private documents. For a security report, describe the issue and how to reproduce it without sharing live credentials.</p>
          <form id="contactForm" novalidate>
            <div class="form-grid">
              <label>Name<input id="contactName" name="name" type="text" autocomplete="name" maxlength="80" required /></label>
              <label>Email<input id="contactEmail" name="email" type="email" autocomplete="email" maxlength="160" required /></label>
              <label class="full">Topic
                <select id="contactTopic" name="topic">
                  <option value="privacy">Privacy or data request</option>
                  <option value="security">Security disclosure</option>
                  <option value="analysis">Analysis or accuracy</option>
                  <option value="accessibility">Accessibility</option>
                  <option value="other">Something else</option>
                </select>
              </label>
              <label class="full">Message<textarea id="contactMessage" name="message" rows="7" minlength="20" maxlength="4000" required placeholder="What happened, what you expected, and which tool or page was involved?"></textarea></label>
              <label class="full visually-hidden" aria-hidden="true">Website<input id="contactWebsite" name="website" type="text" tabindex="-1" autocomplete="off" /></label>
            </div>
            <label class="check"><input id="contactPrivacy" type="checkbox" required /> I understand this message is stored and emailed to the support inbox, and I have read the <a href="/privacy">Privacy Policy</a>.</label>
            <p class="form-error" id="contactError" role="alert"></p>
            <div class="form-actions">
              <button class="btn btn-primary" id="contactSubmit" type="submit">Send message</button>
              <span class="form-note" id="contactStatus" role="status"></span>
            </div>
          </form>
        </div>
        <aside class="contact-side">
          <section class="panel">
            <h2>Before you write</h2>
            <ul class="clean-list">
              <li><strong>Account access:</strong> use <a href="/reset-password">password reset</a> first. If email recovery is unavailable, say so and we will verify ownership another way.</li>
              <li><strong>Privacy request:</strong> export and delete tools are in the <a href="/dashboard">dashboard</a>. Use them first; they are immediate.</li>
              <li><strong>Wrong result:</strong> include the tool, source URL or excerpt, and the signal that looks wrong.</li>
              <li><strong>Security:</strong> never send a live password, token or private document. We will arrange a safer channel.</li>
            </ul>
          </section>
          <section class="panel">
            <h2>Direct email</h2>
            <p><a href="mailto:${CONTACT}">${CONTACT}</a></p>
            <p class="panel-note">Transactional email is sent from this address. FutureX Lab will never ask for your password by email.</p>
          </section>
        </aside>
      </div>
    </section>`;

const extension = `
    <section class="legal-hero">
      <div class="container">
        <p class="eyebrow">Product / Browser extension</p>
        <h1>Read the fine print <em>where it lives.</em></h1>
        <p class="lede">A Manifest V3 companion for Chrome and Edge that checks suspicious links and selected text offline, detects policy and cookie links locally, and runs a website-credibility check only when you ask.</p>
      </div>
    </section>
    <section class="section legal-section">
      <div class="container extension-layout">
        <article class="legal-doc">
          <h2>What it does</h2>
          <ul>
            <li>Checks the current link with the shared detection engine entirely in your browser, with no token and no network request.</li>
            <li>Checks selected text locally for scam and manipulation signals; saving a report to your account is a separate, confirmed action.</li>
            <li>Runs a website-credibility check for the current site on request; the server fetches the public page, never your tab.</li>
            <li>Looks for privacy, terms and cookie-policy links on the page and offers a quiet prompt.</li>
            <li>Remembers per-site controls and lets you switch off prompts or notifications.</li>
          </ul>

          <h2>What it never does</h2>
          <ul>
            <li>Collect or transmit your browsing history.</li>
            <li>Read a page or selection without your action.</li>
            <li>Send content before you confirm the specific request.</li>
            <li>Request access to every site up front. Host access is optional and per site.</li>
          </ul>

          <h2>Install locally</h2>
          <ol class="steps">
            <li>Download or clone the FutureX Lab repository.</li>
            <li>In a terminal, run <code>cd backend &amp;&amp; npm install &amp;&amp; npm run build:extension</code>. This bundles the shared engine and writes Chrome and Edge packages to <code>dist/</code>.</li>
            <li>Open <code>chrome://extensions</code> in Chrome or <code>edge://extensions</code> in Edge.</li>
            <li>Turn on <strong>Developer mode</strong> and choose <strong>Load unpacked</strong>.</li>
            <li>Select <code>dist/extension-chrome</code> or <code>dist/extension-edge</code>.</li>
            <li>Open the extension popup. Offline link and selected-text checks work immediately; paste the token you create below to save server reports.</li>
          </ol>
          <p class="panel-note">The extension is distributed as source in this repository. Store publication, signing and a privacy-policy URL on the store listing are deployment tasks that require the operator's own developer accounts.</p>

          <h2>Permissions</h2>
          <div class="legal-table-wrap">
            <table class="legal-table">
              <thead><tr><th>Permission</th><th>Why</th></tr></thead>
              <tbody>
                <tr><td><code>storage</code></td><td>Save the token, per-site choices and prompt state locally.</td></tr>
                <tr><td><code>contextMenus</code></td><td>Add “Check selected text with FutureX (local)”.</td></tr>
                <tr><td><code>activeTab</code> / optional host access</td><td>Read the current page only after you click the extension or grant that site.</td></tr>
                <tr><td><code>scripting</code></td><td>Inject the local policy scan and confirmation panel after you act.</td></tr>
                <tr><td><code>notifications</code></td><td>Optional completion notice; can be switched off.</td></tr>
              </tbody>
            </table>
          </div>
        </article>

        <aside class="panel extension-token-panel" id="extensionTokenPanel">
          <h2>Connect this browser</h2>
          <p>Create a token while signed in. It is shown once and stored on the server only as a hash.</p>
          <div id="extensionSignedOut" hidden>
            <p class="panel-note">Sign in to create or revoke extension tokens.</p>
            <a class="btn btn-primary" href="/sign-in">Sign in</a>
          </div>
          <div id="extensionSignedIn" hidden>
            <form id="extensionTokenForm">
              <label>Label<input id="extensionTokenLabel" type="text" maxlength="60" placeholder="Work laptop · Chrome" /></label>
              <div class="form-actions"><button class="btn btn-primary" id="extensionTokenCreate" type="submit">Create token</button></div>
            </form>
            <p class="form-error" id="extensionTokenError" role="alert"></p>
            <div id="extensionTokenResult" class="token-result" hidden>
              <p><strong>Copy this token now.</strong> It will not be shown again.</p>
              <code id="extensionTokenValue"></code>
              <button class="btn btn-small" id="extensionTokenCopy" type="button">Copy token</button>
            </div>
            <h3>Active tokens</h3>
            <ul class="token-list" id="extensionTokenList"><li class="panel-note">Loading…</li></ul>
          </div>
        </aside>
      </div>
    </section>`;

const pages = {
  'privacy.html': shell({
    slug: 'privacy',
    title: 'Privacy Policy',
    description:
      'What FutureX Lab collects, how AI providers receive excerpts, how long analyses and events are retained, and how to export or delete your account.',
    body: privacy
  }),
  'terms.html': shell({
    slug: 'terms',
    title: 'Terms & Conditions',
    description:
      'The terms for using FutureX Lab: accounts, acceptable use, content, automated results, liability and termination.',
    body: terms
  }),
  'cookies.html': shell({
    slug: 'cookies',
    title: 'Cookies & Storage',
    description:
      'Every cookie and local-storage key used by FutureX Lab, why it exists, how long it lasts and how to change optional consent.',
    body: cookies
  }),
  'ai-disclaimer.html': shell({
    slug: 'ai-disclaimer',
    title: 'AI & Analysis Disclaimer',
    description:
      'What FutureX Lab AI and deterministic analyzers can and cannot conclude, what confidence means, and how to use provenance signals responsibly.',
    body: disclaimer
  }),
  'data-controls.html': shell({
    slug: 'data-controls',
    title: 'Account & Data Controls',
    description:
      'Export, delete, change consent, sign out sessions and revoke extension access in FutureX Lab.',
    body: dataControls
  }),
  'about.html': shell({
    slug: 'about',
    title: 'About',
    description:
      'FutureX Lab is an independent research and product studio building legible trust and provenance tools.',
    body: about
  }),
  'contact.html': shell({
    slug: 'contact',
    title: 'Contact & Support',
    description:
      'Contact FutureX Lab for product support, privacy requests, accessibility reports and security disclosures.',
    body: contact,
    scripts: '<script src="/contact.js?v=1"></script>'
  }),
  'extension.html': shell({
    slug: 'extension',
    title: 'Browser Extension',
    description:
      'The FutureX Lab Manifest V3 extension: offline scam and link checks, local policy detection, website credibility checks, confirmed selected-text analysis, per-site controls and token management.',
    body: extension,
    scripts: '<script src="/extension.js?v=1"></script>'
  })
};

for (const [file, html] of Object.entries(pages)) {
  const clean = `${html.replace(/[ \t]+$/gm, '').trimEnd()}\n`;
  fs.writeFileSync(path.join(OUT, file), clean, 'utf8');
  console.log(`Wrote ${file}`);
}
