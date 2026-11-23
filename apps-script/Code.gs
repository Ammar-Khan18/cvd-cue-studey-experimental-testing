/**
 * CVD Cue Study — Google Sheets collector (Apps Script web app).
 *
 * Deploy this bound to a Google Spreadsheet, as a Web app (Execute as: Me,
 * Who has access: Anyone). The study site POSTs JSON to the /exec URL:
 *
 *     { "token": "<shared secret>", "sheet": "trials", "rows": [ {..}, {..} ] }
 *
 * Rows are appended to the tab named by `sheet` (one of: sessions, trials,
 * ratings, final, events). A tab is created on first use, with a header row
 * taken from the row object's keys; any later row that introduces a new key
 * gets that column appended to the header automatically.
 *
 * Requests are sent as Content-Type "text/plain" (so the browser skips the
 * CORS preflight), so read the body from e.postData.contents.
 *
 * SETUP (see docs/STUDY_SETUP.md):
 *   1. Extensions ▸ Apps Script, paste this file.
 *   2. Project Settings ▸ Script properties ▸ add  STUDY_TOKEN = <your secret>.
 *   3. Deploy ▸ New deployment ▸ Web app (Execute as Me, Anyone). Copy /exec URL.
 *   4. Put that URL in STUDY_ENDPOINT and the same secret in STUDY_TOKEN on Vercel.
 */

var ALLOWED_SHEETS = ['sessions', 'trials', 'ratings', 'final', 'events'];

function doPost(e) {
  try {
    var body = (e && e.postData && e.postData.contents) || '{}';
    var payload = JSON.parse(body);

    var expected = PropertiesService.getScriptProperties().getProperty('STUDY_TOKEN');
    if (expected && payload.token !== expected) {
      return json_({ ok: false, error: 'bad token' });
    }

    // Accept either {sheet, rows} or {batch:[{sheet, rows}, ...]}.
    var batches = payload.batch && payload.batch.length ? payload.batch : [payload];
    var written = 0;
    var lock = LockService.getScriptLock();
    lock.waitLock(20000); // serialise appends so concurrent participants don't clash
    try {
      for (var b = 0; b < batches.length; b++) {
        var sheetName = String(batches[b].sheet || '');
        var rows = batches[b].rows || [];
        if (ALLOWED_SHEETS.indexOf(sheetName) < 0) continue;
        written += appendRows_(sheetName, rows);
      }
    } finally {
      lock.releaseLock();
    }
    return json_({ ok: true, written: written });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

// A GET is handy for a quick "is it alive?" check in the browser.
function doGet() {
  return json_({ ok: true, service: 'cvd-cue-study collector' });
}

function appendRows_(sheetName, rows) {
  if (!rows || !rows.length) return 0;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) sheet = ss.insertSheet(sheetName);

  // Current header (first row), or empty if the tab is new.
  var header = [];
  if (sheet.getLastRow() > 0) {
    header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0]
      .filter(function (h) { return h !== '' && h != null; });
  }

  // Grow the header with any keys we haven't seen before (stable order).
  var headerChanged = header.length === 0;
  rows.forEach(function (r) {
    Object.keys(r).forEach(function (k) {
      if (header.indexOf(k) < 0) { header.push(k); headerChanged = true; }
    });
  });
  if (headerChanged) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]);
    sheet.setFrozenRows(1);
  }

  // Build the 2-D array of values aligned to the header.
  var out = rows.map(function (r) {
    return header.map(function (k) {
      var v = r[k];
      return (v === undefined || v === null) ? '' : v;
    });
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, out.length, header.length).setValues(out);
  return out.length;
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
