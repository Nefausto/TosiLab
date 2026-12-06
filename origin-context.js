const { createHmac } = require("node:crypto");

const trustedOriginHeader = "x-tosilab-origin-key";

function createOriginKey(secret, address) {
  if (typeof secret !== "string" || !secret || typeof address !== "string" || !address || address.length > 64) return "";
  return createHmac("sha256", secret)
    .update("tosilab-origin-v1:")
    .update(address)
    .digest("hex");
}

function withTrustedOrigin(request, secret) {
  const headers = new Headers(request.headers);
  const cloudflareOrigin = headers.get("CF-Connecting-IP");
  headers.delete("CF-Connecting-IP");
  headers.delete("CF-Connecting-IPv6");
  headers.delete("CF-Pseudo-IPv4");
  headers.delete("True-Client-IP");
  headers.delete("X-Forwarded-For");
  headers.delete("X-Forwarded");
  headers.delete("X-Client-IP");
  headers.delete("X-Cluster-Client-IP");
  headers.delete("X-Real-IP");
  headers.delete("Forwarded");
  headers.delete(trustedOriginHeader);
  const originKey = createOriginKey(secret, cloudflareOrigin);
  if (originKey) headers.set(trustedOriginHeader, originKey);
  return new Request(request, { headers });
}

module.exports = { createOriginKey, withTrustedOrigin, trustedOriginHeader };
