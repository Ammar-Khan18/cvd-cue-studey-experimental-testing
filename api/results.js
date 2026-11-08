// GET /api/results?token=ADMIN_TOKEN[&format=csv|json]
// Returns every stored row, merged across all participants and devices, so the
// team can download the whole dataset from anywhere. Protected by ADMIN_TOKEN
// (a server-side secret — set it in the host's env vars, never in the client).
const { getPool } = require('./_db');

// Preferred column order; any extra keys found in the data are appended.
const CANON = [
  'row_id', 'session_id', 'participant', 'cvd_type', 'severity', 'age', 'gender', 'shops_online',
  'sequence', 'round', 'version', 'condition', 'has_colour_fix', 'has_ticks', 'has_labels', 'has_shapes',
  'task', 'target', 'answer', 'correct', 'errors', 'seconds',
  'first_tap_seconds', 'taps', 'dead_taps', 'picker_opens', 'picker_seconds', 'longest_pause_seconds',
  'answer_changes', 'wrong_colour_taps', 'wrong_size_taps', 'sold_out_taps',
  'ease', 'effort', 'tlx_mental', 'tlx_physical', 'tlx_temporal', 'tlx_performance', 'tlx_effort', 'tlx_frustration',
  'tlx_raw', 'clutter', 'clarity', 'device_width', 'saved_at',
  'checklist_ok', 'consent_given', 'consent_at', 'consent_version',
  'ishihara_passed', 'ishihara_plates_shown', 'ishihara_plates_correct', 'is_practice', 'pilot', 'interview_notes',
  'server_received_at',
];

const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';

module.exports = async (req, res) => {
  const token = (req.query && req.query.token) || new URL(req.url, 'http://x').searchParams.get('token');
  if (!process.env.ADMIN_TOKEN || token !== process.env.ADMIN_TOKEN) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  try {
    const pool = getPool();
    const { rows } = await pool.query(
      'select data, server_received_at from responses order by server_received_at asc'
    );
    const records = rows.map(r => ({ ...r.data, server_received_at: r.server_received_at }));

    const format = (req.query && req.query.format) || 'csv';
    if (format === 'json') return res.status(200).json(records);

    const extras = [];
    for (const rec of records) for (const k of Object.keys(rec)) if (!CANON.includes(k) && !extras.includes(k)) extras.push(k);
    const cols = CANON.concat(extras);
    const csv = [cols.join(',')]
      .concat(records.map(rec => cols.map(c => cell(rec[c])).join(',')))
      .join('\n') + '\n';

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cvd-study-all-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.status(200).send(csv);
  } catch (e) {
    return res.status(500).json({ error: 'db error', detail: String(e.message || e) });
  }
};
