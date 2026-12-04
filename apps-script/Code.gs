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

// ---- Abuse limits (the endpoint + token are visible in the page source, so a
// stranger could script requests; these caps keep the blast radius small) ----
var MAX_UPLOAD_BYTES = 8 * 1024 * 1024;   // 8 MB per screenshot
var MAX_ROWS_PER_REQUEST = 300;           // rows appended in one POST
var MAX_COLS = 80;                         // columns a sheet may grow to
var MAX_CELL_LEN = 2000;                   // characters kept per cell
var IMAGE_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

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
    var budget = MAX_ROWS_PER_REQUEST;   // total rows this request may append
    var lock = LockService.getScriptLock();
    lock.waitLock(20000); // serialise appends so concurrent participants don't clash
    try {
      for (var b = 0; b < batches.length; b++) {
        if (budget <= 0) break;
        var sheetName = String(batches[b].sheet || '');
        var rows = (batches[b].rows || []).slice(0, budget);
        if (ALLOWED_SHEETS.indexOf(sheetName) < 0) continue; // only known sheets
        var n = appendRows_(sheetName, rows);
        written += n; budget -= n;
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

  // Grow the header with any keys we haven't seen before (stable order), but cap
  // the total columns so a crafted request can't explode the sheet width.
  var headerChanged = header.length === 0;
  rows.forEach(function (r) {
    Object.keys(r).forEach(function (k) {
      if (header.indexOf(k) < 0 && header.length < MAX_COLS) { header.push(k); headerChanged = true; }
    });
  });
  if (headerChanged) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]);
    sheet.setFrozenRows(1);
  }

  // Build the 2-D array of values aligned to the header (long values truncated).
  var out = rows.map(function (r) {
    return header.map(function (k) {
      var v = r[k];
      if (v === undefined || v === null) return '';
      if (typeof v === 'string' && v.length > MAX_CELL_LEN) return v.slice(0, MAX_CELL_LEN);
      if (typeof v === 'object') return String(v).slice(0, MAX_CELL_LEN); // never store nested blobs
      return v;
    });
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, out.length, header.length).setValues(out);
  return out.length;
}

// Save a base64 screenshot to Drive, named with the participant code, and
// return a link. Target folder = Script property DRIVE_FOLDER_ID, else a folder
// named "CVD Enchroma Screenshots" (found or created in the owner's Drive).
// Payload: { action:'upload', participant_code, filename, ext, mime, data_base64 }
//
// Hardened: the file type is decided by INSPECTING THE ACTUAL BYTES (magic
// number), not by trusting the client's mime/ext — so only real PNG/JPG/GIF/WebP
// images are ever written. Oversized payloads are rejected and the filename is
// sanitised, so the Drive folder can't be used to dump arbitrary or huge files.
function handleUpload_(payload) {
  try {
    var b64 = payload.data_base64 || '';
    if (!b64) return json_({ ok: false, error: 'no file data' });

    // Size cap — check the encoded length first (cheap), then the decoded bytes.
    if (Math.floor(b64.length * 3 / 4) > MAX_UPLOAD_BYTES) return json_({ ok: false, error: 'file too large' });
    var bytes = Utilities.base64Decode(b64);
    if (bytes.length > MAX_UPLOAD_BYTES) return json_({ ok: false, error: 'file too large' });

    // Enforce images only, by the file's real signature (ignore client-claimed type).
    var realExt = sniffImageExt_(bytes);
    if (!realExt) return json_({ ok: false, error: 'not an image' });
    var mime = IMAGE_MIME[realExt];

    var name = sanitizeName_(String(payload.filename || 'session_enchroma'));
    if (name.slice(-realExt.length).toLowerCase() !== realExt) name += realExt; // force the true extension

    var folder = getUploadFolder_();
    var blob = Utilities.newBlob(bytes, mime, name);
    var file = folder.createFile(blob);
    return json_({ ok: true, url: file.getUrl(), fileId: file.getId(), name: name });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

// Return the extension for a recognised image by its first bytes, or '' if the
// data is not one of the allowed image types. base64Decode gives signed bytes,
// so mask with & 0xff.
function sniffImageExt_(b) {
  if (!b || b.length < 12) return '';
  function at(i) { return b[i] & 0xff; }
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4E && at(3) === 0x47) return '.png';       // PNG
  if (at(0) === 0xFF && at(1) === 0xD8 && at(2) === 0xFF) return '.jpg';                           // JPEG
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38) return '.gif';         // GIF8
  if (at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 &&
      at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) return '.webp';      // RIFF....WEBP
  return '';
}

// Strip path separators and control/reserved characters so the name can't escape
// the folder or carry anything odd; keep it short.
function sanitizeName_(n) {
  return String(n).replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '_').replace(/\.{2,}/g, '_').slice(0, 120) || 'session_enchroma';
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
