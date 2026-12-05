# SEO R05 production deployment
Use the existing production frontend environment (especially Clerk public key).
PowerShell:
```powershell
$env:SEO_API_BASE_URL = "https://api.dgatehomes.com/api"
npm ci
npm test
npm run build
```
Run from frontend. Upload **contents** of dist to the frontend document root, including hidden .htaccess, robots.txt, sitemap.xml, and seo-pages. Back up existing .htaccess; preserve hosting/API-specific directives. Enable Force HTTPS in hPanel. Do not replace old dgateis.com redirects.
The build reads the public sale listing API only; no database writes. It fails on API errors rather than silently publishing an incomplete sitemap when configured. Without SEO_API_BASE_URL, local builds contain only core URLs. Rebuild after property publishing/unpublishing or slug changes to refresh snapshots and sitemap. React also updates metadata from confirmed property detail responses at runtime. True HTTP 404 for unknown property slugs requires a server-side lookup; the SPA handles these as not-found/noindex rather than redirecting to home. Unrelated unknown paths return HTTP 404 with the Apache rules.
Test homepage, query-filter listing, property direct URL, unknown route, admin login and API after deployment. Inspect sitemap and canonical URLs using Search Console.
