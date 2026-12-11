import fs from "fs";
import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Search engines: robots.txt keeps them out of private pages (invoice links, the HMRC sign-in
// return page) and sitemap.xml lists the public ones, with blog posts read from posts.tsx so a
// new post is listed the next time the site is published.
const SITE = "https://kasarx.co.uk";
export function sitemapXml(postsSource: string) {
  const posts = [...postsSource.matchAll(/slug: "([a-z0-9-]+)"[\s\S]*?date: "(\d{4}-\d{2}-\d{2})"/g)].map((m) => ({ slug: m[1], date: m[2] }));
  const urls = [
    ...["", "about", "guide", "faq", "blog", "contact", "privacy.html", "terms.html", "changelog.html"].map((p) => ({ loc: `${SITE}/${p}`, date: "" })),
    ...posts.map((p) => ({ loc: `${SITE}/blog/${p.slug}`, date: p.date })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u.loc}</loc>${u.date ? `<lastmod>${u.date}</lastmod>` : ""}</url>`)
    .join("\n")}\n</urlset>\n`;
}
export const ROBOTS = `User-agent: *\nDisallow: /i/\nDisallow: /hmrc-callback\n\nSitemap: ${SITE}/sitemap.xml\n`;
const seo = () => ({
  name: "kasa-seo",
  generateBundle(this: { emitFile: (f: { type: "asset"; fileName: string; source: string }) => void }) {
    if ((process.env.BASE_PATH || "/") !== "/") return; // the GitHub address only redirects to kasarx.co.uk
    const posts = fs.readFileSync(path.resolve(__dirname, "src/app/site/posts.tsx"), "utf8");
    this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(posts) });
    this.emitFile({ type: "asset", fileName: "robots.txt", source: ROBOTS });
  },
});

// BASE_PATH is set by the GitHub Pages workflow (the site lives under /<repo>/).
export default defineConfig({
  base: process.env.BASE_PATH || "/",
  plugins: [
    react(),
    seo(),
    // Installable app with an offline copy of the site; the tracker's data already works offline
    // through Firestore's own cache, so the service worker never touches Firebase or Google requests.
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "apple-touch-icon.png", "reminders-sw.js"],
      manifest: {
        name: "KASA.Rx · Pharmacy services platform",
        short_name: "KASA.Rx",
        description: "The operating and financial management platform for pharmacy services: log shifts, services and mileage, send invoices, chase payments and plan for tax.",
        theme_color: "#171721",
        background_color: "#171721",
        display: "standalone",
        start_url: ".",
        scope: ".",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Reminder notifications (see src/lib/reminders.ts)
        importScripts: ["reminders-sw.js"],
        // Everything needed to open and use the tracker offline (the big export library loads when used)
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        globIgnores: ["**/exceljs*.js", "**/html2canvas*.js"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: "index.html",
        // Firebase login pages (/__/auth/…) must reach the server, never the cached app
        navigateFallbackDenylist: [/privacy\.html$/, /changelog\.html$/, /^\/__\//],
        runtimeCaching: [
          { urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\//, handler: "StaleWhileRevalidate", options: { cacheName: "fonts", expiration: { maxEntries: 20 } } },
          { urlPattern: /^https:\/\/tile\.openstreetmap\.org\//, handler: "CacheFirst", options: { cacheName: "map-tiles", expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 3600 } } },
          { urlPattern: /\/assets\/(exceljs|html2canvas)[^/]*\.js$/, handler: "CacheFirst", options: { cacheName: "export-code", expiration: { maxEntries: 10 } } },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
