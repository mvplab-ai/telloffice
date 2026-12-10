// telloffice.com is a Cloudflare Worker that serves only the files in ./dist.
// Build with `node build.mjs`, then run `npx cf@1 deploy ./dist` in this folder.
// The object is plain, so this package does not depend on Cloudflare's tool.
export default {
  worker: {
    name: "telloffice-site",
    compatibilityDate: "2026-12-01",
    assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
    domains: ["telloffice.com", "www.telloffice.com"],
  },
};
