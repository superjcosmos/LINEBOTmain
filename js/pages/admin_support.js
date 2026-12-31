// === admin_support.js ===
// 路徑：js/pages/admin_support.js
// 功能：管理者客服留言獨立頁面（側邊欄直接進入）
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml
// ⚠️ 2026-11-29（健檢 5g-4）：讀取失敗時顯示錯誤、不再把側邊欄待回覆數字歸零（原本當成「目前沒有留言」）；
//    時間改用 formatDateTimeText
// ⚠️ 2026-12-16（健檢 5g-5c）：標題列改 buildPageHeader＋ⓘ；「N 則待回覆」從標題移到工具列；
//    篩選按鈕改用 pages.css .sup-filter-btn（選中狀態以 class 切換）；「送出回覆」改 btn btn-primary
// ⚠️ 2026-12-23（健檢 5g-5d）F83：刪除重複的 _updateSupportBadge，統一使用 router/sidebar.js 的版本
// ⚠️ 2026-12-30 第 4 批：W54 顯示「已回覆」但沒有內容的留言可重新回覆；W76 回覆改多行輸入、按 Enter 不再直接寄出、
//    保留換行；送出後保留篩選與其他留言還沒送出的草稿；寄信失敗以錯誤色顯示

var _supportAll      = [];
var _supportFiltered = [];
var _supportFilter   = 'all';

// 待回覆＝還沒標「已回覆」，或標了但沒有內容。⚠️ 與 AdminService.gs 的 _isSupportPending 成對
function _isTicketPending(t) {
  return t.status !== 'replied' || !t.reply;
}

async function loadAdminSupport() {
  setContent('<div class="loading">載入客服留言...</div>');
  var res = await apiCall({ action: 'getSupportLog', status: 'all' });
  if (!res.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(res.message || '') + '</div>');
    return;
  }
  _supportAll = Array.isArray(res.data) ? res.data : [];
  _supportFilter   = 'all';
  _supportFiltered = _supportAll.slice();

  _updateSupportBadge(_supportAll.filter(_isTicketPending).length);

  setContent(_buildSupportAdminPage());
}

function _buildSupportAdminPage() {
  var pending = _supportAll.filter(_isTicketPending).length;
  var infoHtml =
    '客戶在「聯絡我們」送出的留言會出現在這裡。<br>' +
    '輸入回覆並送出後，系統會以 Email 通知客戶，該則留言標成「已回覆」。';

  return '' +
  buildPageHeader('admin_support', infoHtml) +
  '<div class="toolbar toolbar-row">' +
    '<button onclick="_setSupportFilter(\'all\')"     id="sfAll"     class="sup-filter-btn active">全部（' + _supportAll.length + '）</button>' +
    '<button onclick="_setSupportFilter(\'pending\')" id="sfPending" class="sup-filter-btn">待回覆（' + pending + '）</button>' +
    '<button onclick="_setSupportFilter(\'replied\')" id="sfReplied" class="sup-filter-btn">已回覆（' + (_supportAll.length - pending) + '）</button>' +
    (pending > 0
      ? '<span style="background:#e74c3c;color:#fff;padding:2px 10px;border-radius:12px;font-size:13px">' + pending + ' 則待回覆</span>'
      : '<span style="background:#06C755;color:#fff;padding:2px 10px;border-radius:12px;font-size:13px">全部已回覆</span>') +
  '</div>' +
  '<div id="supportList">' + _renderSupportList(_supportAll) + '</div>';
}

function _renderSupportList(tickets) {
  if (!tickets || tickets.length === 0) {
    return '<div class="card" style="text-align:center;padding:40px;color:#888">📭 目前沒有留言</div>';
  }
  return tickets.map(function(t) {
    var isPending = _isTicketPending(t);
    var statusBadge = isPending
      ? '<span style="background:#fff3f3;color:#e74c3c;padding:3px 10px;border-radius:10px;font-size:12px;border:1px solid #fcc">待回覆</span>'
      : '<span style="background:#f0f9f4;color:#06C755;padding:3px 10px;border-radius:10px;font-size:12px;border:1px solid #c3e6cb">已回覆</span>';
    return '<div class="card" style="margin-bottom:12px;padding:18px 20px;' +
        (isPending ? 'border-left:3px solid #e74c3c;' : 'border-left:3px solid #06C755;') + '">' +

      '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">' +
        '<div>' +
          '<div style="font-weight:600;font-size:15px;margin-bottom:4px">' + escHtml(t.subject) + '</div>' +
          '<div style="font-size:12px;color:#888">' +
            '<span style="margin-right:12px">🏢 ' + escHtml(t.company || t.client_id) + '</span>' +
            '<span style="margin-right:12px">📧 ' + escHtml(t.email) + '</span>' +
            '<span>🕐 ' + escHtml(formatDateTimeText(t.time)) + '</span>' +
          '</div>' +
        '</div>' +
        statusBadge +
      '</div>' +

      '<div style="background:#f8f9fa;border-radius:8px;padding:12px;font-size:13px;color:#444;line-height:1.7;white-space:pre-wrap;margin-bottom:' + (isPending ? '12px' : '0') + '">' +
        escHtml(t.message) +
      '</div>' +

      (t.reply
        ? '<div style="background:#f0f9f4;border-radius:8px;padding:12px;font-size:13px;margin-top:10px;border-left:3px solid #06C755">' +
            '<div style="font-size:11px;color:#06C755;font-weight:600;margin-bottom:4px">✅ 已回覆（' + escHtml(formatDateTimeText(t.reply_at)) + '）</div>' +
            '<div style="color:#333;line-height:1.7;white-space:pre-wrap">' + escHtml(t.reply) + '</div>' +
          '</div>'
        : '') +

      (isPending
        ? '<div style="display:flex;gap:8px;align-items:center;margin-top:12px">' +
            '<textarea id="replyInput_' + escHtml(t.id) + '" rows="2" placeholder="輸入回覆內容，送出後將 Email 通知客戶..."' +
              ' style="flex:1;padding:10px 14px;border:1.5px solid #e0e0e0;border-radius:8px;font-size:13px;outline:none;font-family:inherit;resize:vertical"></textarea>' +
            '<button class="btn btn-primary" onclick="replySupportMsg(\'' + escHtml(t.id) + '\')">送出回覆</button>' +
          '</div>'
        : '') +

    '</div>';
  }).join('');
}

function _setSupportFilter(status) {
  _supportFilter   = status;
  _supportFiltered = status === 'all'
    ? _supportAll.slice()
    : _supportAll.filter(function(t) { return _isTicketPending(t) === (status === 'pending'); });

  var list = document.getElementById('supportList');
  if (list) list.innerHTML = _renderSupportList(_supportFiltered);

  ['All','Pending','Replied'].forEach(function(s) {
    var btn = document.getElementById('sf' + s);
    if (!btn) return;
    btn.className = 'sup-filter-btn' + (s.toLowerCase() === status ? ' active' : '');
  });
}

async function replySupportMsg(ticketId) {
  var input = document.getElementById('replyInput_' + ticketId);
  var reply = input ? input.value.trim() : '';
  if (!reply) { showToast('請填寫回覆內容', 'error'); return; }

  var btn = input ? input.nextElementSibling : null;
  if (btn) { btn.disabled = true; btn.textContent = '送出中...'; }

  var res = await apiCall({ action: 'replySupport', id: ticketId, reply: reply });

  if (btn) { btn.disabled = false; btn.textContent = '送出回覆'; }

  if (res.success) {
    var warning = res.data && res.data.warning;
    showToast(warning || res.data.message || '回覆已送出', warning ? 'error' : 'success');
    var filter = _supportFilter;
    var drafts = _collectReplyDrafts(ticketId);
    await loadAdminSupport();
    if (filter !== 'all') _setSupportFilter(filter);
    _restoreReplyDrafts(drafts);
  } else {
    showToast(res.message || '回覆失敗', 'error');
  }
}

// 其他留言已輸入、還沒送出的回覆
function _collectReplyDrafts(sentId) {
  var drafts = {};
  document.querySelectorAll('textarea[id^="replyInput_"]').forEach(function(el) {
    if (el.id !== 'replyInput_' + sentId && el.value) drafts[el.id] = el.value;
  });
  return drafts;
}

function _restoreReplyDrafts(drafts) {
  Object.keys(drafts).forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.value = drafts[id];
  });
}
