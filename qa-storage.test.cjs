const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const { measureBytes } = require("./qa-storage.cjs");

function fixture(files) {
  return {
    readdirSync: root => Object.keys(files).map(name => ({ parentPath: root, name, isFile: () => true })),
    statSync(file) {
      const value = files[path.basename(file)];
      if (typeof value === "string") throw Object.assign(new Error(value), { code: value });
      return { size: value };
    }
  };
}

test("counts SQLite, WAL and total state without counting traces as SQLite bytes", () => {
  const io = fixture({ "agenda.sqlite": 120, "agenda.sqlite-wal": 25, "agenda.sqlite-shm": 8, "trace.log": 15 });
  assert.equal(measureBytes("state", { sqliteOnly: true, io }), 145);
  assert.equal(measureBytes("state", { io }), 168);
});

test("sidecars lost after enumeration count as zero in the same sample", () => {
  const io = fixture({ "agenda.sqlite": 120, "agenda.sqlite-wal": "ENOENT", "agenda.sqlite-shm": "ENOENT",
    "agenda.sqlite-journal": "ENOENT", "other.sqlite": 7 });
  assert.equal(measureBytes("state", { sqliteOnly: true, io }), 127);
  assert.equal(measureBytes("state", { io }), 127);
});

test("does not swallow missing databases, missing state directories or storage errors", () => {
  for (const [filename, code] of [["agenda.sqlite", "ENOENT"], ["agenda.sqlite-wal", "EACCES"],
    ["agenda.sqlite-wal", "EIO"], ["trace.log", "ENOENT"]]) {
    assert.throws(() => measureBytes("state", { io: fixture({ [filename]: code }) }), { code });
  }
  const error = Object.assign(new Error("missing state"), { code: "ENOENT" });
  assert.throws(() => measureBytes("state", { io: { readdirSync() { throw error; } } }), err => err === error);
});
