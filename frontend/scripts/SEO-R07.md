# R07 SEO rollout

The corporate domain is separate. The five retired /property/ URLs on www.dgateis.com returned actual HTTP 404 on Dec 8, 2026. Do not restore them, redirect them to unrelated pages, or block them in robots.txt. Search Console can temporarily hide these old URLs on the corporate property if needed; permanent removal follows recrawling.

Production build (PowerShell, frontend directory, existing production environment):
```powershell
$env:SEO_API_BASE_URL = "https://api.dgatehomes.com/api"
npm test
npm run build
```

The build reads published sale listings and the active property-type API. It includes only populated active categories in the sitemap and generates corresponding metadata snapshots. It clears old local snapshots after successful API reads. Back up hosting files first; upload dist contents and replace the entire seo-pages directory (do not merge obsolete snapshots). Upload new assets before switching index.html. Preserve Google verification and hosting-specific rules. Never upload .env files.

Rebuild and redeploy after publication changes to refresh the static sitemap and snapshots. Newly published detail routes continue to work via SPA fallback. Do not enforce a static slug allowlist: it would break new listings until the next build. Genuine dynamic HTTP 404 for missing slugs requires a request-time server-side lookup; current SPA renders the not-found state with noindex following API 404.

Verify after deployment: home, properties, active category pages and published detail pages return 200 with matching canonical on dgatehomes.com; legacy corporate routes remain 404; unknown unrelated paths return 404; sitemap lists only current public URLs; admin remains noindex.
