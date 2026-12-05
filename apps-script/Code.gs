/**
 * Atlas Đô thị Việt Nam — backend lưu kết quả trò chơi (Google Apps Script)
 *
 * Gắn vào một Google Sheet của giảng viên. Script tự tạo 2 trang tính:
 *   - Sessions: các phiên chơi (mã phiên, tên, trò chơi cho phép, trạng thái)
 *   - Results : mỗi dòng là một lượt chơi 10 câu của một sinh viên
 *
 * Cài đặt: Extensions > Apps Script > dán file này > Project Settings >
 * Script properties: thêm TEACHER_PIN = <mã PIN của anh>.
 * Deploy > New deployment > Web app: Execute as "Me", Who has access "Anyone".
 * Sao chép URL /exec vào assets/config.js của repo.
 */

const SHEET_SESSIONS = 'Sessions';
const SHEET_RESULTS = 'Results';
const GAMES = ['locate', 'classify', 'odd', 'duel'];
const SESSION_HEAD = ['code', 'title', 'game', 'status', 'createdAt'];
const RESULT_HEAD = ['submittedAt', 'session', 'playId', 'name', 'mssv', 'game', 'score', 'total', 'timeMs', 'answers'];

function doGet(e) { return handle_(e.parameter || {}); }

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'Dữ liệu gửi lên không hợp lệ' }); }
  return handle_(Object.assign({}, e.parameter || {}, body));
}

function handle_(p) {
  try {
    switch (p.action) {
      case 'ping':          return json_({ ok: true, time: new Date().toISOString() });
      case 'session':       return json_(getSession_(p.code));
      case 'submit':        return json_(submit_(p));
      case 'leaderboard':   return json_(leaderboard_(p.code, p.game, true));
      case 'checkAccessPassword': return json_(checkAccessPassword_(p.password));
      case 'accessPasswordStatus': requirePin_(p.pin); return json_(accessPasswordStatus_());
      case 'setAccessPassword': requirePin_(p.pin); return json_(setAccessPassword_(p.password));
      case 'createSession': requirePin_(p.pin); return json_(createSession_(p));
      case 'setStatus':     requirePin_(p.pin); return json_(setStatus_(p.code, p.status));
      case 'sessions':      requirePin_(p.pin); return json_({ ok: true, sessions: readSheet_(SHEET_SESSIONS, SESSION_HEAD).reverse() });
      case 'results':       requirePin_(p.pin); return json_(results_(p.code));
      case 'export':        requirePin_(p.pin); return json_(export_());
      default:              return json_({ ok: false, error: 'Không rõ yêu cầu (action)' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

// ---------- tiện ích ----------
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function requirePin_(pin) {
  const real = PropertiesService.getScriptProperties().getProperty('TEACHER_PIN');
  if (!real) throw new Error('Chưa đặt TEACHER_PIN trong Script properties');
  if (String(pin || '') !== String(real)) throw new Error('Sai mã PIN giảng viên');
}

function accessPasswordStatus_() {
  const props = PropertiesService.getScriptProperties();
  return { ok: true, configured: !!(props.getProperty('SITE_PASSWORD_SALT') && props.getProperty('SITE_PASSWORD_HASH')) };
}

function setAccessPassword_(password) {
  password = String(password || '');
  if (password.length < 12) throw new Error('Mật khẩu cần có ít nhất 12 ký tự');
  if (password.length > 256) throw new Error('Mật khẩu không được dài quá 256 ký tự');
  const salt = Utilities.getUuid() + Utilities.getUuid();
  const hash = hashAccessPassword_(password, salt);
  PropertiesService.getScriptProperties().setProperties({ SITE_PASSWORD_SALT: salt, SITE_PASSWORD_HASH: hash });
  return { ok: true, configured: true };
}

function checkAccessPassword_(password) {
  const props = PropertiesService.getScriptProperties();
  const salt = props.getProperty('SITE_PASSWORD_SALT');
  const expected = props.getProperty('SITE_PASSWORD_HASH');
  if (!salt || !expected) throw new Error('Giảng viên chưa thiết lập mật khẩu truy cập');
  const supplied = String(password || '');
  if (!supplied || supplied.length > 256 || !constantTimeEqual_(hashAccessPassword_(supplied, salt), expected)) {
    throw new Error('Mật khẩu không chính xác');
  }
  return { ok: true };
}

function hashAccessPassword_(password, salt) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + password, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(digest);
}

function constantTimeEqual_(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

function sheet_(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}

function readSheet_(name, head) {
  const sh = sheet_(name, head);
  const values = sh.getDataRange().getValues();
  return values.slice(1).filter(r => r[0] !== '').map(r => {
    const o = {};
    head.forEach((h, i) => o[h] = r[i] instanceof Date ? r[i].toISOString() : r[i]);
    return o;
  });
}

function clean_(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max); }
function mask_(mssv) { const s = String(mssv); return s.length <= 3 ? '***' : '•••' + s.slice(-3); }

// ---------- phiên chơi ----------
function getSession_(code) {
  code = clean_(code, 40).toUpperCase();
  const s = readSheet_(SHEET_SESSIONS, SESSION_HEAD).find(x => String(x.code).toUpperCase() === code);
  if (!s) return { ok: false, error: 'Không tìm thấy phiên ' + code };
  return { ok: true, session: { code: s.code, title: s.title, game: s.game || 'any', status: s.status } };
}

function createSession_(p) {
  const code = clean_(p.code, 40).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (code.length < 3) throw new Error('Mã phiên cần ít nhất 3 ký tự (chữ, số, dấu -)');
  const game = GAMES.indexOf(p.game) >= 0 ? p.game : 'any';
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (getSession_(code).ok) throw new Error('Mã phiên đã tồn tại: ' + code);
    sheet_(SHEET_SESSIONS, SESSION_HEAD).appendRow([code, clean_(p.title, 120) || code, game, 'open', new Date()]);
  } finally { lock.releaseLock(); }
  return { ok: true, session: { code, title: clean_(p.title, 120) || code, game, status: 'open' } };
}

function setStatus_(code, status) {
  code = clean_(code, 40).toUpperCase();
  status = status === 'closed' ? 'closed' : 'open';
  const sh = sheet_(SHEET_SESSIONS, SESSION_HEAD);
  const values = sh.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]).toUpperCase() === code) { sh.getRange(i + 1, 4).setValue(status); return { ok: true, status }; }
  }
  throw new Error('Không tìm thấy phiên ' + code);
}

// ---------- nộp kết quả ----------
function submit_(p) {
  const s = getSession_(p.session);
  if (!s.ok) throw new Error(s.error);
  if (s.session.status !== 'open') throw new Error('Phiên ' + s.session.code + ' đã đóng');
  if (GAMES.indexOf(p.game) < 0) throw new Error('Trò chơi không hợp lệ');
  if (s.session.game !== 'any' && s.session.game !== p.game) throw new Error('Phiên này chỉ cho phép trò ' + s.session.game);
  const name = clean_(p.name, 80), mssv = clean_(p.mssv, 30), playId = clean_(p.playId, 60);
  if (!name || !mssv || !playId) throw new Error('Thiếu họ tên, MSSV hoặc mã lượt chơi');
  const answers = Array.isArray(p.answers) ? p.answers.slice(0, 10).map(a => ({
    q: clean_(a.q, 200), ok: !!a.ok, timeout: !!a.timeout, t: Math.max(0, Math.min(30000, Math.round(Number(a.t) || 0)))
  })) : [];
  // Điểm và thời gian được tính lại từ từng câu, không tin số tổng gửi lên
  const score = answers.filter(a => a.ok).length;
  const timeMs = answers.reduce((sum, a) => sum + a.t, 0);
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const exists = readSheet_(SHEET_RESULTS, RESULT_HEAD).some(r => r.playId === playId);
    if (!exists) {
      sheet_(SHEET_RESULTS, RESULT_HEAD).appendRow([new Date(), s.session.code, playId, name, mssv, p.game, score, answers.length, timeMs, JSON.stringify(answers)]);
    }
  } finally { lock.releaseLock(); }
  const board = leaderboard_(s.session.code, null, true);
  const rank = board.ranking.findIndex(r => r.key === keyOf_(name, mssv)) + 1;
  return { ok: true, score, total: answers.length, timeMs, rank, players: board.ranking.length };
}

// ---------- xếp hạng ----------
function keyOf_(name, mssv) { return String(mssv).toUpperCase(); }

/** Lấy lượt chơi tốt nhất của mỗi sinh viên: điểm cao hơn, bằng điểm thì tổng thời gian ít hơn. */
function rank_(rows) {
  const best = {};
  rows.forEach(r => {
    const k = keyOf_(r.name, r.mssv);
    const cur = best[k];
    if (!cur || r.score > cur.score || (r.score === cur.score && r.timeMs < cur.timeMs)) best[k] = Object.assign({ key: k }, r);
  });
  const counts = {};
  rows.forEach(r => { const k = keyOf_(r.name, r.mssv); counts[k] = (counts[k] || 0) + 1; });
  return Object.values(best)
    .map(r => Object.assign(r, { attempts: counts[r.key] }))
    .sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
}

function leaderboard_(code, game, masked) {
  const s = getSession_(code);
  if (!s.ok) return s;
  let rows = readSheet_(SHEET_RESULTS, RESULT_HEAD).filter(r => r.session === s.session.code);
  if (game && game !== 'any') rows = rows.filter(r => r.game === game);
  const ranking = rank_(rows).map((r, i) => ({
    rank: i + 1, key: r.key, name: r.name, mssv: masked ? mask_(r.mssv) : r.mssv,
    game: r.game, score: r.score, total: r.total, timeMs: r.timeMs, attempts: r.attempts, submittedAt: r.submittedAt
  }));
  return { ok: true, session: s.session, ranking };
}

function results_(code) {
  const s = getSession_(code);
  if (!s.ok) return s;
  const plays = readSheet_(SHEET_RESULTS, RESULT_HEAD).filter(r => r.session === s.session.code)
    .map(r => Object.assign({}, r, { answers: safeParse_(r.answers) }));
  return { ok: true, session: s.session, plays };
}

function export_() {
  const sessions = readSheet_(SHEET_SESSIONS, SESSION_HEAD);
  const results = readSheet_(SHEET_RESULTS, RESULT_HEAD).map(r => ({
    submittedAt: r.submittedAt, session: r.session, playId: r.playId, name: r.name, mssv: mask_(r.mssv),
    game: r.game, score: r.score, total: r.total, timeMs: r.timeMs
  }));
  return { ok: true, exportedAt: new Date().toISOString(), sessions, results };
}

function safeParse_(s) { try { return JSON.parse(s); } catch (e) { return []; } }
