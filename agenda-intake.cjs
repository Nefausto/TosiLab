const maxFile = 10_000_000;
const maxBody = Math.ceil(maxFile / 3) * 4 + 32_768;
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const textFields = ["reason", "discomfort", "history", "injuries", "medication", "allergies", "checkin", "areas", "notes"];
const options = { pressure: ["", "Suave", "Media", "Intensa", "Acordar durante la sesión"], consent: ["", "Conversado", "Pendiente de conversar"] };
const extensions = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
const onlyKeys = (value, keys) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key));
const safeDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function fileType(bytes) {
  const is = (...prefix) => prefix.every((value, index) => bytes[index] === value);
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (is(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (is(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

async function readPayload(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") return { error: "intake_input", status: 415 };
  if (Number(request.headers["content-length"]) > maxBody) return { error: "intake_size", status: 413 };
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > maxBody) return { error: "intake_size", status: 413 };
    chunks.push(bytes);
  }
  try { return { value: JSON.parse(Buffer.concat(chunks, size).toString("utf8")) }; }
  catch { return { error: "intake_input", status: 400 }; }
}

function cleanRecord(value) {
  if (!onlyKeys(value, ["id", "revision", "name", "fields", "attachment"]) || !idPattern.test(value.id ?? "") ||
      !Number.isSafeInteger(value.revision) || value.revision < 0 || typeof value.name !== "string" ||
      !value.name.trim() || value.name.trim().length > 80 || /[\p{Cc}\p{Cf}]/u.test(value.name)) return null;
  const fields = value.fields;
  if (!onlyKeys(fields, ["day", "age", ...textFields, ...Object.keys(options)]) || !safeDate(fields.day)) return null;
  if (fields.age !== "" && (typeof fields.age !== "string" || !/^\d{1,3}$/.test(fields.age) || Number(fields.age) > 130)) return null;
  for (const key of textFields) {
    if (typeof fields[key] !== "string" || fields[key].length > 500 || /[\p{Cc}\p{Cf}]/u.test(fields[key].replace(/\r?\n/g, ""))) return null;
  }
  for (const [key, values] of Object.entries(options)) if (!values.includes(fields[key])) return null;
  const encoded = value.attachment;
  let file, type;
  if (encoded != null) {
    if (typeof encoded !== "string" || encoded.length > Math.ceil(maxFile / 3) * 4 || encoded.length % 4) return null;
    file = Buffer.from(encoded, "base64");
    if (file.length > maxFile || file.toString("base64") !== encoded || !(type = fileType(file))) return null;
  }
  return { id: value.id, revision: value.revision, name: value.name.trim(), fields: JSON.stringify(fields), file, type, replace: encoded !== undefined };
}

function createIntake(database, json) {
  database.exec(`CREATE TABLE IF NOT EXISTS intake_demo_patients (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, fields TEXT NOT NULL, revision INTEGER NOT NULL,
    attachment BLOB, attachment_type TEXT, CHECK ((attachment IS NULL) = (attachment_type IS NULL))
  )`);
  const lookup = database.prepare("SELECT id, name, fields, revision, attachment_type FROM intake_demo_patients WHERE id = ?");
  const fetchFile = database.prepare("SELECT attachment, attachment_type FROM intake_demo_patients WHERE id = ? AND attachment IS NOT NULL");
  const create = database.prepare(`INSERT INTO intake_demo_patients(id, name, fields, revision, attachment, attachment_type)
    VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT(id) DO NOTHING`);
  const update = database.prepare(`UPDATE intake_demo_patients SET name = ?, fields = ?, revision = revision+1,
    attachment = CASE WHEN ? THEN ? ELSE attachment END, attachment_type = CASE WHEN ? THEN ? ELSE attachment_type END
    WHERE id = ? AND revision = ?`);
  const back = (response, status, body) => json(response, status, body, privateHeaders);
  const detail = (response, id, status = 200) => {
    const row = lookup.get(id);
    if (!row) return back(response, 404, { error: "intake_not_found" });
    return back(response, status, { patient: { ...row, fields: JSON.parse(row.fields) } });
  };
  return async (request, response, url) => {
    const id = url.searchParams.get("id");
    if (request.method === "GET") {
      const attachment = url.searchParams.get("attachment");
      if (!url.searchParams.size) return back(response, 200, {
        patients: database.prepare("SELECT id, name FROM intake_demo_patients ORDER BY name COLLATE NOCASE, id").all()
      });
      if (!idPattern.test(id ?? "") || url.searchParams.size !== (attachment === "1" ? 2 : 1) ||
          (attachment !== null && attachment !== "1")) return back(response, 400, { error: "intake_input" });
      if (!attachment) return detail(response, id);
      const file = fetchFile.get(id);
      if (!file) return back(response, 404, { error: "intake_not_found" });
      response.writeHead(200, { ...privateHeaders, "Content-Type": file.attachment_type, "Content-Length": file.attachment.byteLength,
        "Content-Disposition": `attachment; filename="anamnesis.${extensions[file.attachment_type]}"`, "Content-Security-Policy": "sandbox; default-src 'none'" });
      return response.end(file.attachment);
    }
    if (url.searchParams.size) return back(response, 400, { error: "intake_input" });
    const payload = await readPayload(request);
    if (payload.error) return back(response, payload.status, { error: payload.error });
    const value = cleanRecord(payload.value);
    if (!value) return back(response, 400, { error: "intake_input" });
    const { revision, name, fields, replace, file = null, type = null } = value;
    if (revision === 0) {
      if (!create.run(value.id, name, fields, file, type).changes) return back(response, 409, { error: "intake_conflict" });
      return detail(response, value.id, 201);
    }
    if (!update.run(name, fields, +replace, file, +replace, type, value.id, revision).changes) {
      return back(response, 409, { error: "intake_conflict" });
    }
    return detail(response, value.id);
  };
}

module.exports = { createIntake };
