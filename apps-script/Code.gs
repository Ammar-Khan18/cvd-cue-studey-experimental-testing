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

var ALLOWED_SHEETS = ['sessions', 'trials', 'ratings', 'final', 'events', 'enchroma'];

function doPost(e) {
  try {
    var body = (e && e.postData && e.postData.contents) || '{}';
    var payload = JSON.parse(body);

    var expected = PropertiesService.getScriptProperties().getProperty('STUDY_TOKEN');
    if (expected && payload.token !== expected) {
      return json_({ ok: false, error: 'bad token' });
    }

    // Screenshot upload: save the image to Drive, named with the participant
    // code, and return its URL for the study to store on the session/enchroma row.
    if (payload.action === 'upload') {
      return handleUpload_(payload);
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

// Run this ONCE from the Apps Script editor (pick "authorizeDrive" in the Run
// dropdown ▸ Run) to grant/refresh the Sheets + Drive permissions. The private
// helpers (names ending in "_") don't show in that dropdown, so this public
// wrapper is what you select. It just opens/creates the upload folder and logs
// its id — safe to keep and safe to re-run.
function authorizeDrive() {
  var folder = getUploadFolder_();
  Logger.log('Authorized OK. Upload folder: "' + folder.getName() + '" (id ' + folder.getId() + ')');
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

// Save a base64 screenshot to Drive, named with the participant code, and
// return a link. Target folder = Script property DRIVE_FOLDER_ID, else a folder
// named "CVD Enchroma Screenshots" (found or created in the owner's Drive).
// Payload: { action:'upload', participant_code, filename, ext, mime, data_base64 }
function handleUpload_(payload) {
  try {
    var b64 = payload.data_base64 || '';
    if (!b64) return json_({ ok: false, error: 'no file data' });
    var mime = payload.mime || 'image/png';
    var ext = payload.ext || mimeExt_(mime);
    var name = String(payload.filename || 'session_enchroma');
    if (ext && name.slice(-ext.length).toLowerCase() !== ext.toLowerCase()) name += ext;

    var folder = getUploadFolder_();
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, name);
    var file = folder.createFile(blob);
    return json_({ ok: true, url: file.getUrl(), fileId: file.getId(), name: name });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function getUploadFolder_() {
  var id = PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) {}
  }
  var folderName = 'CVD Enchroma Screenshots';
  var it = DriveApp.getFoldersByName(folderName);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(folderName);
}

function mimeExt_(m) {
  m = String(m || '');
  if (m.indexOf('png') >= 0) return '.png';
  if (m.indexOf('jpeg') >= 0 || m.indexOf('jpg') >= 0) return '.jpg';
  if (m.indexOf('webp') >= 0) return '.webp';
  if (m.indexOf('gif') >= 0) return '.gif';
  return '.png';
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
