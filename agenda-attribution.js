const { randomUUID } = require("node:crypto");

const channels = Object.freeze({
  instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok",
  google_maps: "Google Maps", google_search: "Google Search", whatsapp: "WhatsApp",
  website: "Sitio web", referral: "Recomendación", professional: "Derivación profesional",
  returning: "Cliente recurrente", other: "Otro", unknown: "Desconocido"
});
const version = "attribution-v8";
const dimensions = { client: ["discovery"], booking: ["booking_channel", "campaign"] };
const campaignFields = ["name", "channel", "utm_source", "utm_medium", "utm_campaign"];
const campaignDetails = ["diffusion", "destination", "budget_minor", "ad_spend_minor"];
const diffusionTypes = ["organic", "paid", "messaging", "referral", "custom"];
const destinations = ["home", "massages", "links"];
const optionalMoney = value => value == null || (Number.isSafeInteger(value) && value >= 0 && value <= 99999999900);
const targetId = value => typeof value === "string" && /^[\w-]{1,128}$/.test(value);
const slug = value => typeof value === "string" && /^[a-z][a-z0-9_-]{0,47}$/.test(value);
const channelKey = value => typeof value === "string" && Object.hasOwn(channels, value);
const validFields = (input, keys) => Object.keys(input).every(key => keys.includes(key));
const revisionNumber = value => Number.isSafeInteger(value) && value >= 0;
const invalid = { status: 400, body: { error: "input" } };
const missing = { status: 404, body: { error: "attribution_target_not_found" } };
const conflict = { status: 409, body: { error: "attribution_conflict" } };
const success = (body, status = 200) => ({ status, body });

function migrateAttribution(database, transact, now) {
  transact(() => {
    if (database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(version).length) return;
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_campaigns (
      id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, channel TEXT NOT NULL,
      utm_source TEXT NOT NULL, utm_medium TEXT NOT NULL, utm_campaign TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, archived_at INTEGER, revision INTEGER NOT NULL DEFAULT 1,
      UNIQUE (utm_source, utm_medium, utm_campaign)
    )`);
    database.exec(`CREATE TABLE IF NOT EXISTS agenda_attributions (
      subject_type TEXT NOT NULL CHECK (subject_type IN ('client', 'booking')), subject_id TEXT NOT NULL,
      dimension TEXT NOT NULL CHECK ((subject_type = 'client' AND dimension = 'discovery') OR
        (subject_type = 'booking' AND dimension IN ('booking_channel', 'campaign'))),
      revision INTEGER NOT NULL CHECK (revision >= 1),
      channel TEXT, evidence TEXT NOT NULL CHECK (evidence IN ('declared', 'operator', 'web_turnera', 'technical_utm')),
      campaign_id TEXT REFERENCES agenda_campaigns(id), campaign_name TEXT, recorded_at INTEGER NOT NULL,
      PRIMARY KEY (subject_type, subject_id, dimension, revision)
    ) WITHOUT ROWID`);
    database.prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(version, now);
  });
  transact(() => {
    const revision = "campaign-details-v15";
    const columns = new Set(database.prepare("PRAGMA table_info(agenda_campaigns)").all().map(row => row.name));
    if (campaignDetails.every(column => columns.has(column)) &&
        database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").all(revision).length) return;
    for (const [column, type] of [["diffusion", "TEXT"], ["destination", "TEXT"], ["budget_minor", "INTEGER"], ["ad_spend_minor", "INTEGER"]]) {
      if (!columns.has(column)) database.exec(`ALTER TABLE agenda_campaigns ADD COLUMN ${column} ${type}`);
    }
    database.prepare("INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)").run(revision, now);
  });
}

function createAttribution(database, transact) {
  const insert = database.prepare(`INSERT INTO agenda_attributions
    (subject_type, subject_id, dimension, revision, channel, evidence, campaign_id, campaign_name, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const campaign = database.prepare("SELECT * FROM agenda_campaigns WHERE id = ?");
  const byUtm = database.prepare(`SELECT id, name, channel FROM agenda_campaigns
    WHERE utm_source = ? AND utm_medium = ? AND utm_campaign = ? AND archived_at IS NULL`);
  const revisions = database.prepare(`SELECT dimension, revision, channel, evidence, campaign_id, campaign_name, recorded_at
    FROM agenda_attributions WHERE subject_type = ? AND subject_id = ? ORDER BY dimension, revision DESC`);
  const latest = database.prepare(`SELECT revision FROM agenda_attributions
    WHERE subject_type = ? AND subject_id = ? AND dimension = ? ORDER BY revision DESC LIMIT 1`);
  const clientExists = database.prepare("SELECT 1 FROM agenda_clients WHERE id = ?");
  const bookingExists = database.prepare(`SELECT 1 FROM appointments WHERE id = ? AND record_type = 'booking'
    UNION ALL SELECT 1 FROM appointment_history_visible WHERE id = ? AND record_type = 'booking' LIMIT 1`);

  function readCampaignResults(id, includeLocalVisits) {
    if (!targetId(id)) return invalid;
    if (!campaign.all(id).length) return missing;
    const counts = database.prepare(`WITH matching AS (
      SELECT a.subject_id FROM agenda_attributions a
      WHERE a.subject_type = 'booking' AND a.dimension = 'campaign' AND a.campaign_id = ?
        AND a.revision = (SELECT MAX(x.revision) FROM agenda_attributions x
          WHERE x.subject_type = a.subject_type AND x.subject_id = a.subject_id AND x.dimension = a.dimension)
    ), bookings AS (
      SELECT b.id, b.status FROM matching m JOIN appointments b ON b.id = m.subject_id AND b.record_type = 'booking'
      UNION ALL
      SELECT h.id, h.status FROM matching m JOIN appointment_history_visible h ON h.id = m.subject_id AND h.record_type = 'booking'
      WHERE NOT EXISTS (SELECT 1 FROM appointments b WHERE b.id = h.id)
    ) SELECT COUNT(CASE WHEN EXISTS (SELECT 1 FROM agenda_attributions a WHERE a.subject_type = 'booking'
      AND a.subject_id = bookings.id AND a.dimension = 'booking_channel' AND a.revision = 1 AND a.evidence = 'web_turnera') THEN 1 END) AS requests,
      COUNT(CASE WHEN status = 'confirmed' THEN 1 END) AS confirmed,
      COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed
      FROM bookings`).all(id)[0];
    const cash = database.prepare(`SELECT SUM(CASE WHEN kind = 'refund' THEN -amount_minor ELSE amount_minor END) AS cash_minor
      FROM agenda_finance_movements WHERE campaign_id = ? AND kind IN ('payment','partial_payment','deposit','balance_payment','other_income','refund')`).all(id)[0];
    const visits = includeLocalVisits ? database.prepare(`SELECT COUNT(*) AS visits
      FROM agenda_funnel_sessions s JOIN agenda_funnel_events e ON e.session_key = s.session_key AND e.kind = 'visit'
      WHERE s.campaign_id = ?`).all(id)[0].visits : null;
    return success({ results: { ...counts, ...cash, visits } });
  }

  const target = (type, id) => typeof type === "string" && Object.hasOwn(dimensions, type) && targetId(id);
  const exists = (type, id) => type === "client" ? clientExists.all(id).length : bookingExists.all(id, id).length;

  function read(type, id) {
    if (!target(type, id)) return invalid;
    if (!exists(type, id)) return missing;
    const history = revisions.all(type, id);
    const current = {};
    for (const row of history) current[row.dimension] ??= row;
    return success({ current, history });
  }

  function append(input, now) {
    const { type, id, dimension, revision, channel, evidence, campaign_id } = input;
    if (!validFields(input, ["action", "type", "id", "dimension", "revision", "channel", "evidence", "campaign_id"]) ||
        !target(type, id) || !dimensions[type].includes(dimension) || !revisionNumber(revision) ||
        !["declared", "operator"].includes(evidence)) return invalid;
    if (dimension === "campaign" ? (channel !== undefined || (campaign_id !== null && !targetId(campaign_id)))
      : (campaign_id !== undefined || (channel !== null && !channelKey(channel)))) return invalid;
    return transact(() => {
      if (!exists(type, id)) return missing;
      const previous = latest.all(type, id, dimension)[0]?.revision ?? 0;
      if (previous !== revision) return conflict;
      const selected = dimension === "campaign" && campaign_id != null ? campaign.all(campaign_id)[0] : null;
      if (campaign_id != null && (!selected || selected.archived_at !== null)) return conflict;
      insert.run(type, id, dimension, revision + 1, dimension === "campaign" ? selected?.channel ?? null : channel,
        evidence, selected?.id ?? null, selected?.name ?? null, now);
      return read(type, id);
    });
  }

  function writeCampaign(input, now) {
    const create = input.action === "campaign_create";
    const edit = input.action === "campaign_update";
    const { id, revision, channel, utm_source, utm_medium, utm_campaign } = input;
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const keys = [...(create || edit ? [...campaignFields, ...campaignDetails] : []), ...(create ? [] : ["id", "revision"]), "action"];
    if (!validFields(input, keys) || (!create && (!targetId(id) || !revisionNumber(revision) || revision < 1))) return invalid;
    if ((create || edit) && (!name || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name) ||
        !channelKey(channel) || ![utm_source, utm_medium, utm_campaign].every(slug) ||
        (input.diffusion != null && !diffusionTypes.includes(input.diffusion)) ||
        (input.destination != null && !destinations.includes(input.destination)) ||
        !optionalMoney(input.budget_minor) || !optionalMoney(input.ad_spend_minor))) return invalid;
    return transact(() => {
      const current = create ? null : campaign.all(id)[0];
      if (!create && !current) return missing;
      if (current && (current.revision !== revision || current.archived_at !== null)) return conflict;
      if (edit && [utm_source, utm_medium, utm_campaign].some((value, index) => value !== current[campaignFields[index + 2]])) return conflict;
      if (create || edit) {
        const metadata = campaignDetails.map(key => Object.hasOwn(input, key) ? input[key] : current?.[key] ?? null);
        if (database.prepare(`SELECT 1 FROM agenda_campaigns WHERE utm_source = ? AND utm_medium = ? AND utm_campaign = ?
          AND (? IS NULL OR id <> ?)`).all(utm_source, utm_medium, utm_campaign, current?.id ?? null, current?.id ?? null).length) return conflict;
        if (create) {
          const newId = randomUUID();
          database.prepare(`INSERT INTO agenda_campaigns(id, name, channel, utm_source, utm_medium, utm_campaign, created_at, updated_at,
            diffusion, destination, budget_minor, ad_spend_minor)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(newId, name, channel, utm_source, utm_medium, utm_campaign, now, now, ...metadata);
          return success({ campaign: campaign.all(newId)[0] }, 201);
        }
        database.prepare(`UPDATE agenda_campaigns SET name = ?, channel = ?, utm_source = ?, utm_medium = ?, utm_campaign = ?,
          updated_at = ?, diffusion = ?, destination = ?, budget_minor = ?, ad_spend_minor = ?, revision = revision + 1 WHERE id = ?`)
          .run(name, channel, utm_source, utm_medium, utm_campaign, now, ...metadata, id);
      } else database.prepare("UPDATE agenda_campaigns SET archived_at = ?, updated_at = ?, revision = revision + 1 WHERE id = ?")
        .run(now, now, id);
      return success({ campaign: campaign.all(id)[0] });
    });
  }

  return {
    read(params, includeLocalVisits = false) {
      if (params.size === 1 && params.has("campaign_results")) return readCampaignResults(params.get("campaign_results"), includeLocalVisits);
      if ([...params.keys()].some(key => !["type", "id"].includes(key) || params.getAll(key).length !== 1)) return invalid;
      if (params.size) return read(params.get("type"), params.get("id"));
      return success({ channels, campaigns: database.prepare("SELECT * FROM agenda_campaigns ORDER BY archived_at IS NOT NULL, name, id").all() });
    },
    write(input, now) {
      if (!input || typeof input !== "object" || Array.isArray(input)) return invalid;
      if (input.action === "record") return append(input, now);
      if (["campaign_create", "campaign_update", "campaign_archive"].includes(input.action)) return writeCampaign(input, now);
      return invalid;
    },
    recordWebBooking(id, tags, now) {
      insert.run("booking", id, "booking_channel", 1, "website", "web_turnera", null, null, now);
      if (!tags || typeof tags !== "object" || Array.isArray(tags) ||
          !validFields(tags, ["utm_source", "utm_medium", "utm_campaign"])) return;
      const triple = [tags.utm_source, tags.utm_medium, tags.utm_campaign];
      if (!triple.every(slug)) return;
      const matched = byUtm.all(...triple)[0];
      if (matched) insert.run("booking", id, "campaign", 1, matched.channel, "technical_utm", matched.id, matched.name, now);
    }
  };
}

module.exports = { channels, createAttribution, migrateAttribution };
