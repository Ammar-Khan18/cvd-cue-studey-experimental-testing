// POST /api/submit  — receives one or more result rows and upserts them.
// Body: { rows: [ {row_id, session_id, ...} ] }  or a single row object.
// Each row is stored whole as JSONB keyed by row_id, so new columns (consent,
// Ishihara, interview...) need no schema change. Upsert makes retries safe:
// the same row_id sent again (e.g. after ease/effort/TLX are added) just updates.
//
// Optional: set INGEST_TOKEN to require clients to send a matching
// `x-ingest-token` header. Leave it unset for an open endpoint (fine for a
// small, short-lived study on an unguessable URL).
const { getPool } = require('./_db');

async function readBody(req) {
  if (req.body) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const need = process.env.INGEST_TOKEN;
  if (need && req.headers['x-ingest-token'] !== need) {
    return res.status(401).json({ error: 'bad token' });
  }

  let body;
  try { body = await readBody(req); } catch { return res.status(400).json({ error: 'bad JSON' }); }

  const rows = Array.isArray(body) ? body : Array.isArray(body.rows) ? body.rows : [body];
  const valid = rows.filter(r => r && typeof r === 'object' && r.row_id);
  if (!valid.length) return res.status(400).json({ error: 'no rows with row_id' });
  if (valid.length > 200) return res.status(413).json({ error: 'too many rows' });

  try {
    const pool = getPool();
    const text =
      `insert into responses (row_id, session_id, participant, version, round, task, data)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (row_id) do update set
         session_id=excluded.session_id, participant=excluded.participant,
         version=excluded.version, round=excluded.round, task=excluded.task,
         data=excluded.data, server_received_at=now()`;
    for (const r of valid) {
      await pool.query(text, [
        String(r.row_id), r.session_id ?? null, r.participant ?? null,
        r.version ?? null, Number.isFinite(+r.round) ? +r.round : null,
        r.task ?? null, JSON.stringify(r),
      ]);
    }
    return res.status(200).json({ ok: true, count: valid.length });
  } catch (e) {
    return res.status(500).json({ error: 'db error', detail: String(e.message || e) });
  }
};
