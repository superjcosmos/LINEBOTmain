// === referral.js ===
// 路徑：js/pages/referral.js
// 功能：推薦碼管理頁
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / openModal/closeModal / renderPager
// ⚠️ 2026-11-14 第 4e 批：顯示系統固定關鍵字（CONFIG.SYSTEM_KEYWORDS）；F70 已有人取得推薦碼時前綴欄唯讀並說明原因
// ⚠️ 2026-11-29（健檢 5g-4）FE-C：排行榜、推薦碼清單讀取失敗時顯示錯誤（原本當成尚無資料）；
//    設定讀取失敗時不再顯示「尚未設定推薦獎勵」與編輯按鈕，也擋住開啟設定視窗（比照 F73：讀取失敗就不能存，避免蓋掉原設定）
// ⚠️ 2026-12-23 第 5g-5d 批：標題改用 buildPageHeader＋ⓘ；指令與格式的常駐灰字保留（決定 63）
// ⚠️ 2026-12-30 第 4 批：W58 尚未設定時顯示提醒（後端 is_set）；W76 點數不是 1 以上整數時擋下、
//    用戶超過 200 位時改由後端搜尋；儲存後提示約 30 秒生效
// ⚠️ 2026-12-31 決定 88：頁面與側邊欄名稱改為「好友推薦碼」（pages.js）
// ⚠️ 2026-12-31 前端小批：生效時間提示改讀 CONFIG.LINE_EFFECT_HINT

var _referralAll      = [];
var _referralFiltered = [];
var _referralPage     = 1;
var _referralPageSize = 15;
var _referralSettings = {};
var _referralListError     = '';  // 推薦碼清單讀取失敗訊息；空字串代表成功
var _REFERRAL_LIST_LIMIT   = 200; // 一次載入的上限，超過時搜尋改問後端
var _referralSearchTimer   = null;
var _referralSettingsError = '';  // 推薦設定讀取失敗訊息；空字串代表成功

async function loadReferral() {
  setContent('<div class="loading">載入推薦碼管理...</div>');
  var results = await Promise.all([
    apiCall({ action: 'getReferralStats' }),
    apiCall({ action: 'getReferralRanking', top: 10 }),
    apiCall({ action: 'getReferralList', limit: _REFERRAL_LIST_LIMIT }),
    apiCall({ action: 'getReferralSettings' })
  ]);
  var statsRes   = results[0];
  var rankRes    = results[1];
  var listRes    = results[2];
  var settingRes = results[3];

  if (!statsRes.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(statsRes.message || '') + '</div>');
    return;
  }

  var stats    = statsRes.data  || {};
  var ranking  = rankRes.success  ? (rankRes.data  || []) : [];
  var listData = listRes.success  ? (listRes.data  || []) : [];
  var rankError = rankRes.success ? '' : (rankRes.message || '載入失敗');
  _referralListError     = listRes.success    ? '' : (listRes.message    || '載入失敗');
  _referralSettingsError = settingRes.success ? '' : (settingRes.message || '載入失敗');
  _referralSettings = settingRes.success ? (settingRes.data || {}) : {};

  _referralAll      = listData;
  _referralFiltered = listData.slice();
  _referralPage     = 1;

  setContent(_buildReferralPage(stats, ranking, _referralSettings, rankError));
  _renderReferralTable();
  _renderReferralPager();
}

function _buildReferralPage(stats, ranking, settings, rankError) {
  var prefixLocked = (stats.users_with_code || 0) > 0; // F70：已有人取得推薦碼就不能改前綴
  var topRows = ranking.slice(0, 10).map(function(r, idx) {
    var medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : (idx + 1) + '.';
    return '<tr>' +
      '<td style="text-align:center;font-size:16px">' + medal + '</td>' +
      '<td>' + escHtml(r.display_name || r.uid) + '</td>' +
      '<td><span style="font-family:monospace;background:#f0f0f0;padding:2px 8px;border-radius:4px">' + escHtml(r.referral_code) + '</span></td>' +
      '<td style="text-align:center;font-weight:600;color:#06C755">' + r.referral_count + '</td>' +
      '<td style="text-align:center">' + r.total_points + '</td>' +
    '</tr>';
  }).join('');

  var rankHtml;
  if (rankError) {
    rankHtml = '<p class="empty">排行榜載入失敗：' + escHtml(rankError) + '</p>';
  } else if (topRows) {
    rankHtml = '<table class="table"><thead><tr>' +
        '<th style="width:40px">名次</th><th>姓名</th><th>推薦碼</th>' +
        '<th style="text-align:center">次數</th><th style="text-align:center">點數</th>' +
      '</tr></thead><tbody>' + topRows + '</tbody></table>';
  } else {
    rankHtml = '<p class="empty">尚無推薦記錄</p>';
  }

  // 設定讀取失敗時前綴未知，說明文字不顯示預設 REF，避免誤導
  var prefixText = _referralSettingsError ? '前綴' : (settings.prefix || 'REF');

  var hasSettings = settings.is_set;
  var settingsDisplay;
  if (_referralSettingsError) {
    settingsDisplay =
      '<div class="card" style="margin-bottom:20px;padding:14px 18px;border:2px dashed #e74c3c">' +
        '<div style="color:#e74c3c;font-size:13px">⚠️ 推薦獎勵設定載入失敗：' + escHtml(_referralSettingsError) + '。為避免覆蓋原設定，請重新整理頁面後再編輯。</div>' +
      '</div>';
  } else if (hasSettings) {
    settingsDisplay =
      '<div class="card" style="margin-bottom:20px;padding:14px 18px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
          '<div style="font-weight:600;font-size:14px">⚙ 目前獎勵設定</div>' +
          '<button class="btn btn-primary" onclick="openReferralSettingsModal()" style="font-size:12px;padding:5px 12px">編輯設定</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;font-size:13px">' +
          '<div style="background:#f8f9fa;border-radius:8px;padding:10px">' +
            '<div style="color:#888;font-size:11px;margin-bottom:4px">推薦碼前綴</div>' +
            '<div style="font-weight:600;font-family:monospace;font-size:16px;color:#1a1a2e">' + escHtml(settings.prefix || 'REF') + '-XXXX</div>' +
          '</div>' +
          '<div style="background:#f8f9fa;border-radius:8px;padding:10px">' +
            '<div style="color:#888;font-size:11px;margin-bottom:4px">推薦人每次獲得</div>' +
            '<div style="font-weight:600;font-size:16px;color:#06C755">+' + (settings.referrer_points || 1) + ' 點</div>' +
          '</div>' +
          '<div style="background:#f8f9fa;border-radius:8px;padding:10px">' +
            '<div style="color:#888;font-size:11px;margin-bottom:4px">被推薦人訊息</div>' +
            '<div style="font-size:12px;color:#555;white-space:pre-wrap;max-height:40px;overflow:hidden">' + escHtml(settings.referee_discount_msg || '（未設定）') + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  } else {
    settingsDisplay =
      '<div class="card" style="margin-bottom:20px;padding:14px 18px;border:2px dashed #f39c12">' +
        '<div style="display:flex;justify-content:space-between;align-items:center">' +
          '<div style="color:#f39c12;font-size:13px">⚠️ 尚未設定推薦獎勵，LINE Bot 收到推薦碼後不會有任何回應</div>' +
          '<button class="btn btn-primary" onclick="openReferralSettingsModal()">立即設定</button>' +
        '</div>' +
      '</div>';
  }

  return '' +
  buildPageHeader('referral',
    '・<b>好友推薦碼</b>是您的好友介紹朋友來用的，點數由您的店家給。介紹其他店家使用 J COSMOS 的「店家代碼」在「我的帳號」。<br>' +
    '・好友傳下方灰字裡的系統指令，可以取得自己的推薦碼；朋友傳這組推薦碼即完成推薦：推薦人獲得設定的點數，被推薦人收到設定的訊息。<br>' +
    '・每位好友只能使用推薦碼一次（不限新加入的好友）。<br>' +
    '・尚未設定推薦獎勵時，好友傳推薦碼不會有任何回應。<br>' +
    '・第一位好友取得推薦碼後，前綴就不能再修改（修改會讓已發出的推薦碼全部失效）。<br>' +
    '・「用戶推薦碼查詢」依推薦次數顯示前 200 位，其他用戶請用搜尋。') +

  settingsDisplay +

  '<p style="font-size:13px;color:#888;margin:-8px 0 20px;line-height:1.6;">' +
    'LINE 好友傳「' + CONFIG.SYSTEM_KEYWORDS.referral.map(function(k) { return escHtml(k); }).join('」「') + '」任一個，會收到自己的推薦碼；' +
    '朋友輸入「' + escHtml(prefixText) + '-XXXX」格式的推薦碼即完成推薦。' +
    '這些是系統固定關鍵字，不能設為其他功能的觸發關鍵字。' +
  '</p>' +

  '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:24px">' +
    _refCard('總推薦事件',  stats.total_events   || 0, '📨', '#1a1a2e') +
    _refCard('成功完成',    stats.completed      || 0, '✅', '#06C755') +
    _refCard('已發碼人數',  stats.users_with_code || 0, '🎫', '#e67e22') +
    _refCard('累計點數',    stats.total_points   || 0, '⭐', '#f39c12') +
  '</div>' +

  '<div style="display:grid;grid-template-columns:1fr 2fr;gap:16px;margin-bottom:24px">' +
    '<div class="card">' +
      '<div style="font-weight:600;font-size:15px;margin-bottom:12px">🏆 推薦排行榜 Top 10</div>' +
      rankHtml +
    '</div>' +
    '<div class="card">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
        '<div style="font-weight:600;font-size:15px">🎫 用戶推薦碼查詢</div>' +
        '<input type="text" id="referralSearch" placeholder="搜尋姓名 / 推薦碼 / UID"' +
          ' oninput="filterReferral()"' +
          ' style="padding:7px 12px;border:1.5px solid #e0e0e0;border-radius:8px;font-size:13px;outline:none;width:220px">' +
      '</div>' +
      '<span id="referralTotalHint" style="color:#888;font-size:12px;display:block;margin-bottom:8px"></span>' +
      '<div id="referralTableWrap"></div>' +
      '<div id="referralPager" style="display:flex;justify-content:center;gap:6px;margin-top:12px;flex-wrap:wrap"></div>' +
    '</div>' +
  '</div>' +

  '<div class="modal-overlay" id="referralSettingsModal">' +
    '<div class="modal" style="max-width:480px">' +
      '<h3>⚙ 推薦獎勵設定</h3>' +
      '<div class="form-group">' +
        '<label>推薦碼前綴（大寫英文，例如 REF、VIP、JOIN）</label>' +
        '<input type="text" id="refPrefix" placeholder="REF" maxlength="8"' +
          ' style="text-transform:uppercase' + (prefixLocked ? ';background:#f5f5f5;color:#888' : '') + '"' +
          (prefixLocked ? ' readonly' : '') +
          ' value="' + escHtml(settings.prefix || 'REF') + '">' +
        '<p style="font-size:12px;color:#e67e22;margin:4px 0 0;">' +
          (prefixLocked
            ? '⚠️ 已有 ' + escHtml(stats.users_with_code) + ' 位用戶取得推薦碼，前綴不能再修改（修改後舊推薦碼會全部失效）。'
            : '⚠️ 第一位用戶取得推薦碼後，前綴就不能再修改，請在開始推廣前確認。') +
        '</p>' +
      '</div>' +
      '<div class="form-group">' +
        '<label>推薦人每次獲得點數</label>' +
        '<input type="number" id="refPoints" min="1" max="999"' +
          ' value="' + (settings.referrer_points || 1) + '">' +
      '</div>' +
      '<div class="form-group">' +
        '<label>被推薦人收到的 LINE 訊息（折扣碼請直接寫在訊息中）</label>' +
        '<textarea id="refDiscountMsg" rows="4" placeholder="恭喜！您已獲得 9 折優惠碼：DISCOUNT10，下次消費使用！">' +
          escHtml(settings.referee_discount_msg || '') +
        '</textarea>' +
      '</div>' +
      '<div class="modal-footer">' +
        '<button class="btn-cancel" onclick="closeModal(\'referralSettingsModal\')">取消</button>' +
        '<button class="btn btn-primary" onclick="saveReferralSettings()">儲存設定</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function _refCard(label, value, icon, color) {
  return '<div class="card" style="text-align:center;padding:16px 12px">' +
    '<div style="font-size:24px;margin-bottom:6px">' + icon + '</div>' +
    '<div style="font-size:24px;font-weight:700;color:' + color + '">' + value + '</div>' +
    '<div style="font-size:12px;color:#888;margin-top:4px">' + label + '</div>' +
  '</div>';
}

function _renderReferralTable() {
  var wrap = document.getElementById('referralTableWrap');
  var hint = document.getElementById('referralTotalHint');
  if (!wrap) return;
  if (_referralListError) {
    if (hint) hint.textContent = '';
    wrap.innerHTML = '<p class="empty">推薦碼清單載入失敗：' + escHtml(_referralListError) + '</p>';
    return;
  }
  var total = _referralFiltered.length;
  if (hint) hint.textContent = total >= _REFERRAL_LIST_LIMIT ? '顯示前 ' + total + ' 位用戶' : '共 ' + total + ' 位用戶';
  if (total === 0) { wrap.innerHTML = '<p class="empty">尚無資料</p>'; return; }
  var start = (_referralPage - 1) * _referralPageSize;
  var page  = _referralFiltered.slice(start, Math.min(start + _referralPageSize, total));
  var rows = page.map(function(r) {
    return '<tr>' +
      '<td>' + escHtml(r.display_name || '-') + '</td>' +
      '<td style="font-size:11px;color:#888;max-width:120px;overflow:hidden;text-overflow:ellipsis">' + escHtml(r.uid) + '</td>' +
      '<td><span style="font-family:monospace;background:#f0f0f0;padding:2px 8px;border-radius:4px">' + escHtml(r.referral_code) + '</span></td>' +
      '<td style="text-align:center;font-weight:600;color:#06C755">' + r.referral_count + '</td>' +
      '<td style="text-align:center">' + r.total_points + '</td>' +
    '</tr>';
  }).join('');
  wrap.innerHTML =
    '<table class="table"><thead><tr>' +
      '<th>姓名</th><th>UID</th><th>推薦碼</th>' +
      '<th style="text-align:center">推薦次數</th><th style="text-align:center">累積點數</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table>';
}

function _renderReferralPager() {
  renderPager('referralPager', _referralFiltered.length, _referralPage, _referralPageSize, goReferralPage);
}

function goReferralPage(p) { _referralPage = p; _renderReferralTable(); _renderReferralPager(); }

function filterReferral() {
  clearTimeout(_referralSearchTimer);
  var kw = (document.getElementById('referralSearch').value || '').trim().toLowerCase();
  // 沒有載入全部用戶時，搜尋要問後端，否則找不到 200 位以後的人
  if (kw && _referralAll.length >= _REFERRAL_LIST_LIMIT) {
    _referralSearchTimer = setTimeout(function() { _searchReferralRemote(kw); }, 500);
    return;
  }
  _showReferralResult(kw
    ? _referralAll.filter(function(r) {
        return String(r.display_name || '').toLowerCase().includes(kw) ||
               String(r.referral_code || '').toLowerCase().includes(kw) ||
               String(r.uid || '').toLowerCase().includes(kw);
      })
    : _referralAll.slice());
}

async function _searchReferralRemote(kw) {
  var hint = document.getElementById('referralTotalHint');
  if (hint) hint.textContent = '搜尋中...';
  var res   = await apiCall({ action: 'getReferralList', limit: _REFERRAL_LIST_LIMIT, search: kw }, { silent: true });
  var input = document.getElementById('referralSearch');
  // 等待期間搜尋字已改變或已離開本頁，丟棄這次結果
  if (!input || (input.value || '').trim().toLowerCase() !== kw) return;
  if (!res.success) {
    if (hint) hint.textContent = '';
    showToast('搜尋失敗：' + (res.message || ''), 'error');
    return;
  }
  _showReferralResult(res.data || []);
}

function _showReferralResult(list) {
  _referralFiltered = list;
  _referralPage = 1;
  _renderReferralTable();
  _renderReferralPager();
}

function openReferralSettingsModal() {
  if (_referralSettingsError) {
    showToast('推薦設定載入失敗，請重新整理頁面後再編輯', 'error');
    return;
  }
  var s = _referralSettings;
  var prefixEl = document.getElementById('refPrefix');
  var pointsEl = document.getElementById('refPoints');
  var msgEl    = document.getElementById('refDiscountMsg');
  if (prefixEl) prefixEl.value = s.prefix              || 'REF';
  if (pointsEl) pointsEl.value = s.referrer_points     || 1;
  if (msgEl)    msgEl.value    = s.referee_discount_msg || '';
  openModal('referralSettingsModal');
}

async function saveReferralSettings() {
  var prefix  = (document.getElementById('refPrefix').value || '').trim().toUpperCase();
  var points  = (document.getElementById('refPoints').value || '').trim();
  var discMsg = (document.getElementById('refDiscountMsg').value || '').trim();
  if (!prefix)  { showToast('請填入推薦碼前綴', 'error'); return; }
  if (!/^\d+$/.test(points) || Number(points) < 1) { showToast('推薦人獲得點數必須是 1 以上的整數', 'error'); return; }
  if (!discMsg) { showToast('請填入被推薦人收到的訊息', 'error'); return; }
  var res = await apiCall({
    action:               'saveReferralSettings',
    prefix:               prefix,
    referrer_points:      points,
    referee_discount_msg: discMsg
  });
  if (res.success) {
    showToast('設定已儲存' + '，' + CONFIG.LINE_EFFECT_HINT, 'success');
    closeModal('referralSettingsModal');
    loadReferral();
  } else {
    showToast(res.message || '儲存失敗', 'error');
  }
}
