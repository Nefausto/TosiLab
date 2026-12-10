const fs = require("node:fs");
const path = require("node:path");

function measureBytes(root, { sqliteOnly = false, io = fs } = {}) {
  let bytes = 0;
  for (const entry of io.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || (sqliteOnly && !/\.sqlite(?:-wal)?$/.test(entry.name))) continue;
    try {
      bytes += io.statSync(path.join(entry.parentPath, entry.name)).size;
    } catch (error) {
      // SQLite may remove a sidecar between enumeration and stat during a checkpoint.
      if (error.code !== "ENOENT" || !/\.sqlite-(?:wal|shm|journal)$/.test(entry.name)) throw error;
    }
  }
  return bytes;
}

module.exports = { measureBytes };
