const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { resolve } = require('node:path');
const { runInNewContext } = require('node:vm');

const revision = '7fcf921105acaf1e94ebe5aeddb08ccff930e49a';
const ident = name => `"${name.replaceAll('"', '""')}"`;
const literal = value => `'${String(value).replaceAll("'", "''")}'`;
const catalog = `SELECT type, name, sql FROM sqlite_schema
  WHERE type IN ('table', 'index', 'view', 'trigger')
    AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name NOT GLOB '__cf_*'
  ORDER BY type, name`;

function baseline(repo) {
  const cache = new Map();
  const load = file => {
    if (cache.has(file)) return cache.get(file);
    const code = execFileSync('git', ['-C', repo, 'show', `${revision}:${file}`], { encoding: 'utf8' });
    const mod = { exports: {} };
    runInNewContext(code, {
      module: mod,
      require: id => id.startsWith('./') ? load(id.slice(2)) : require(id),
    }, { filename: file });
    cache.set(file, mod.exports);
    return mod.exports;
  };
  const db = new DatabaseSync(':memory:');
  load('agenda.js').createAgenda(db, 'local-fixture-only');
  return db;
}

function snapshot(db) {
  const tables = db.prepare(catalog).all().filter(row => row.type === 'table').map(row => {
    const columns = db.prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid').all(row.name).map(c => c.name);
    return { name: row.name, columns };
  });
  const branches = tables.map(({ name, columns }) => {
    const values = columns.map(ident).map(c => `json_array(typeof(${c}), CASE typeof(${c})
      WHEN 'real' THEN printf('%!.26g', ${c}) WHEN 'integer' THEN CAST(${c} AS TEXT)
      WHEN 'null' THEN NULL ELSE hex(${c}) END)`);
    return `SELECT ${literal(name)} AS name, count(*) AS n, json_group_array(json(encoded)) AS rows
      FROM (SELECT json_array(${values.join(', ')}) AS encoded FROM ${ident(name)} ORDER BY rowid)`;
  });
  const sql = `WITH app_schema AS (${catalog}), data AS (${branches.join('\nUNION ALL\n')})
SELECT json_object('format', 'tosilab-logical-1',
  'schema', (SELECT json_group_array(json_array(type, name, sql)) FROM app_schema),
  'tables', (SELECT json_group_array(json_object('name', name, 'count', n, 'rows', json(rows))) FROM data)
) AS snapshot;`;
  return { tables, sql };
}

function valueSql(cell) {
  if (!Array.isArray(cell) || cell.length !== 2) throw new Error('Celda invalida.');
  const [type, value] = cell;
  if (type === 'null' && value === null) return 'NULL';
  if (typeof value === 'string') {
    if (type === 'integer' && /^-?\d{1,19}$/.test(value)) return value;
    if (type === 'real' && /^-?\d+\.\d+(e[+-]?\d+)?$/i.test(value)) return value;
    if (/^(?:[0-9A-F]{2})*$/.test(value)) {
      if (type === 'blob') return `X'${value}'`;
      if (type === 'text') return `CAST(X'${value}' AS TEXT)`;
    }
  }
  throw new Error('Tipo o contenido de celda no compatible.');
}

function restore(db, spec, input) {
  const expectedSchema = JSON.parse(db.prepare(spec.sql).get().snapshot).schema;
  if (input.format !== 'tosilab-logical-1' || JSON.stringify(input.schema) !== JSON.stringify(expectedSchema) ||
      input.tables?.length !== spec.tables.length) throw new Error('El esquema no coincide con la version publicada; no se genero la copia.');
  db.exec('BEGIN');
  for (const [{ name, columns }, table] of spec.tables.map((t, i) => [t, input.tables[i]])) {
    if (table?.name !== name || !Array.isArray(table.rows) || table.count !== table.rows.length) throw new Error('Faltan filas o tablas.');
    db.exec(`DELETE FROM ${ident(name)}`);
    for (const row of table.rows) {
      if (!Array.isArray(row) || row.length !== columns.length) throw new Error('Fila incompleta.');
      db.exec(`INSERT INTO ${ident(name)} (${columns.map(ident).join(',')}) VALUES (${row.map(valueSql).join(',')})`);
    }
  }
  db.exec('COMMIT');
  if (JSON.stringify(JSON.parse(db.prepare(spec.sql).get().snapshot)) !== JSON.stringify(input)) throw new Error('La copia no reproduce exactamente la lectura.');
  if (db.prepare('PRAGMA integrity_check').all().some(row => row.integrity_check !== 'ok') ||
      db.prepare('PRAGMA foreign_key_check').all().length ||
      db.prepare('SELECT 1 FROM appointments JOIN appointment_history USING (id) LIMIT 1').get()) {
    throw new Error('Fallo de integridad, claves foraneas o duplicados.');
  }
}

const [mode, repo, source, dest] = process.argv.slice(2);
try {
  if (!repo || !['query', 'verify', 'test'].includes(mode)) throw new Error('Uso: node respaldo-datastudio.cjs query|verify|test <repo> [origen] [destino]');
  const db = baseline(repo);
  const spec = snapshot(db);
  if (mode === 'query') {
    if (!source) throw new Error('Indica un archivo nuevo para guardar la consulta SQL.');
    writeFileSync(source, `${spec.sql}\n`, { flag: 'wx' });
  } else if (mode === 'test') {
    db.prepare('INSERT INTO agenda_settings(key,value) VALUES (?,?)').run('fixture', "O'Brien\nPrueba");
    const fixture = JSON.parse(db.prepare(spec.sql).get().snapshot);
    restore(baseline(repo), spec, fixture);
    fixture.tables[0].count++;
    let rejected = false;
    try { restore(baseline(repo), spec, fixture); } catch { rejected = true; }
    if (!rejected) throw new Error('No detecto una copia incompleta.');
    console.log('OK: restauracion ficticia y rechazo de copia incompleta.');
  } else {
    if (!source || !dest || existsSync(dest)) throw new Error('Indica el JSON privado y un destino SQLite nuevo.');
    const input = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, '').trim());
    restore(db, spec, input);
    db.prepare('VACUUM INTO ?').run(resolve(dest));
    const reopened = new DatabaseSync(dest, { readOnly: true });
    const snapshotAgain = JSON.parse(reopened.prepare(spec.sql).get().snapshot);
    if (JSON.stringify(snapshotAgain) !== JSON.stringify(input)) throw new Error('La relectura del archivo SQLite no coincide.');
    reopened.close();
    console.log(`Respaldo logico verificado. SHA-256: ${createHash('sha256').update(readFileSync(dest)).digest('hex')}`);
  }
} catch (error) {
  // SQLite and JSON errors can include fragments of private input.
  console.error(error.constructor === Error && !('code' in error) && !('status' in error) ? error.message :
    'No se pudo completar la operacion. No compartas el contenido del respaldo.');
  process.exitCode = 1;
}
