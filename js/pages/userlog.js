// js/pages/userlog.js
// ⚠️ 2026-11-29（健檢 5g-4）：時間改用 formatDateTimeText；data 為空時防呆
// ⚠️ 2026-12-16（健檢 5g-5c）：標題列改 buildPageHeader＋ⓘ（標題依側邊欄為「用戶記錄」）；
//    日期查詢移到卡片內工具列，表格放進 #userLogTableWrap，查詢時只更新表格；
//    「最新20筆」改 btn btn-sync、「初始化工作表」改 btn btn-sync btn-sm（位置不變）；
//    載入失敗樣式 loading 改 empty（FE-C 一致）
//    按鈕改名「回到最新20筆」；工具列新增「目前顯示：…」提示（_setUserLogHint），
//    日期查詢時顯示區間與天數（J 12-16 決定；不提供「顯示全部」，避免讀整張 UserLog）
//    日期查詢區間最多 31 天（_USERLOG_MAX_DAYS），超過時提示且不送出；查詢鈕旁顯示此限制（J 12-17 決定）
//    改開始日時自動調整結束日（_syncUserLogDateTo）：結束日仍在有效範圍就保留，否則改成「開始日＋30 天」
//    （不超過今天）；結束日的日曆只能選有效範圍（J 12-17 要求）

var _USERLOG_MAX_DAYS = 31;

async function loadUserLog() {
  setContent('<div class="loading">載入中...</div>');
  var logResult = await apiCall({ action: 'getUserLog', limit: 20 });
  if (!logResult.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(logResult.message || '') + '</div>');
    return;
  }

  var today     = new Date();
  var todayStr  = _formatDateStr(today);
  var yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  var yesterdayStr = _formatDateStr(yesterday);

  var infoHtml =
    'LINE 用戶傳給官方帳號的訊息紀錄。<br>' +
    '預設顯示最新 20 筆，也可以選日期區間查詢。<br>' +
    '「初始化工作表」只補建缺少的工作表與表頭，不會刪除資料。';

  setContent(
    buildPageHeader('userlog', infoHtml) +
    '<div class="card">' +
      '<div class="toolbar toolbar-row">' +
        '<input type="date" id="dateFrom" value="' + yesterdayStr + '" max="' + todayStr + '" onchange="_syncUserLogDateTo()" ' +
          'style="padding:8px 12px;border:1.5px solid #e0e0e0;border-radius:8px;font-size:13px;outline:none">' +
        '<span style="color:#888">～</span>' +
        '<input type="date" id="dateTo" value="' + todayStr + '" ' +
          'style="padding:8px 12px;border:1.5px solid #e0e0e0;border-radius:8px;font-size:13px;outline:none">' +
        '<button class="btn btn-primary" onclick="filterByDate()">查詢</button>' +
        '<span style="color:#888;font-size:12px">區間最多 ' + _USERLOG_MAX_DAYS + ' 天</span>' +
        '<button class="btn btn-sync" onclick="resetLog()">回到最新20筆</button>' +
        '<span id="userLogHint" class="toolbar-count">目前顯示：最新 20 筆</span>' +
      '</div>' +
      '<div id="userLogTableWrap">' + _buildUserLogTable(logResult.data) + '</div>' +
    '</div>' +
    '<div style="text-align:right;margin-top:8px">' +
      '<button class="btn btn-sync btn-sm" onclick="initSheet()">⚙ 初始化工作表</button>' +
    '</div>'
  );
  _syncUserLogDateTo();
}

// 依開始日設定結束日的可選範圍（開始日～開始日＋30 天，且不超過今天）；
// 目前的結束日超出範圍時自動改成範圍內最晚的一天
function _syncUserLogDateTo() {
  var fromEl = document.getElementById('dateFrom');
  var toEl   = document.getElementById('dateTo');
  if (!fromEl || !toEl || !fromEl.value) return;
  var parts = fromEl.value.split('-');
  var lastDay = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + _USERLOG_MAX_DAYS - 1);
  var todayStr = _formatDateStr(new Date());
  var maxStr = _formatDateStr(lastDay);
  if (maxStr > todayStr) maxStr = todayStr;
  toEl.min = fromEl.value;
  toEl.max = maxStr;
  if (!toEl.value || toEl.value < fromEl.value || toEl.value > maxStr) {
    toEl.value = maxStr;
  }
}

async function filterByDate() {
  var from = document.getElementById('dateFrom').value;
  var to   = document.getElementById('dateTo').value;

  if (!from || !to) {
    showToast('請選擇日期區間', 'error');
    return;
  }

  if (from > to) {
    showToast('開始日期不能大於結束日期', 'error');
    return;
  }

  var days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (days > _USERLOG_MAX_DAYS) {
    showToast('查詢區間最多 ' + _USERLOG_MAX_DAYS + ' 天（目前選了 ' + days + ' 天），請縮小日期範圍', 'error');
    return;
  }

  var wrap = document.getElementById('userLogTableWrap');
  wrap.innerHTML = '<div class="loading">載入中...</div>';

  var result = await apiCall({
    action:    'getUserLog',
    date_from: from,
    date_to:   to
  });

  if (result.success) {
    wrap.innerHTML = _buildUserLogTable(result.data);
    _setUserLogHint('目前顯示：' + from.replace(/-/g, '/') + '～' + to.replace(/-/g, '/') + '（' + days + ' 天內的訊息）');
  } else {
    wrap.innerHTML = '<div class="empty">載入失敗：' + escHtml(result.message || '') + '</div>';
    _setUserLogHint('');
  }
}

async function resetLog() {
  var wrap = document.getElementById('userLogTableWrap');
  wrap.innerHTML = '<div class="loading">載入中...</div>';

  var result = await apiCall({ action: 'getUserLog', limit: 20 });

  if (result.success) {
    wrap.innerHTML = _buildUserLogTable(result.data);
    _setUserLogHint('目前顯示：最新 20 筆');
  } else {
    wrap.innerHTML = '<div class="empty">載入失敗：' + escHtml(result.message || '') + '</div>';
    _setUserLogHint('');
  }
}

// 工具列「目前顯示：…」提示（textContent，不需 escHtml）
function _setUserLogHint(text) {
  var hint = document.getElementById('userLogHint');
  if (hint) hint.textContent = text;
}

function _buildUserLogTable(data) {
  var rows = (data || []).map(function(row) {
    return '<tr>' +
      '<td>' + escHtml(formatDateTimeText(row.time)) + '</td>' +
      '<td>' + escHtml(row.name || '-') + '</td>' +
      '<td class="uid-cell">' + escHtml(row.userId || '-') + '</td>' +
      '<td>' + escHtml(row.raw_message || row.keyword || '-') + '</td>' +
      '<td>' + escHtml(row.referral_code || '-') + '</td>' +
    '</tr>';
  }).join('');
  return '<table>' +
    '<thead><tr>' +
      '<th>時間</th>' +
      '<th>名稱</th>' +
      '<th>UserID</th>' +
      '<th>訊息內容</th>' +
      '<th>推薦碼</th>' +
    '</tr></thead>' +
    '<tbody>' +
      (rows || '<tr><td colspan="5" class="empty">尚無資料</td></tr>') +
    '</tbody>' +
  '</table>';
}

function _formatDateStr(date) {
  return date.getFullYear() + '-' +
    String(date.getMonth() + 1).padStart(2, '0') + '-' +
    String(date.getDate()).padStart(2, '0');
}
