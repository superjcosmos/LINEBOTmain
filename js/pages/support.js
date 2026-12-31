// === support.js ===
// 路徑：js/pages/support.js
// 功能：客戶留言頁（登入後側邊欄）
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml
// ⚠️ 2026-11-29（健檢 5g-4）：留言記錄讀取失敗時顯示錯誤（原本當成「尚無留言記錄」）；時間改用 formatDateTimeText
// ⚠️ 2026-12-23（健檢 5g-5d）：標題改用 buildPageHeader＋ⓘ
// ⚠️ 2026-12-30 第 4 批 W76：留言與回覆保留換行；送出前檢查 Email 格式

async function loadSupport() {
  setContent('<div class="loading">載入客服留言...</div>');
  var histRes = await apiCall({ action: 'getMySupportLog' });
  var history = [];
  var loadError = '';
  if (histRes.success && Array.isArray(histRes.data)) {
    history = histRes.data.filter(function(r) {
      return r.client_id === authState.clientId;
    });
  } else if (!histRes.success) {
    loadError = histRes.message || '載入失敗';
  }
  setContent(_buildSupportPage(history, loadError));
}

function _buildSupportPage(history, loadError) {
  var histRows;
  if (loadError) {
    histRows = '<p class="empty">留言記錄載入失敗：' + escHtml(loadError) + '</p>';
  } else if (history.length === 0) {
    histRows = '<p class="empty">尚無留言記錄</p>';
  } else {
    histRows = history.map(function(r) {
      var statusBadge = r.status === 'replied'
        ? '<span style="background:#06C755;color:#fff;padding:2px 8px;border-radius:10px;font-size:11px">已回覆</span>'
        : '<span style="background:#f39c12;color:#fff;padding:2px 8px;border-radius:10px;font-size:11px">待回覆</span>';
      return '<div class="card" style="margin-bottom:12px;padding:16px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
          '<div style="font-weight:600;font-size:14px">' + escHtml(r.subject) + '</div>' +
          statusBadge +
        '</div>' +
        '<div style="font-size:13px;color:#555;margin-bottom:8px;line-height:1.6;white-space:pre-wrap">' + escHtml(r.message) + '</div>' +
        '<div style="font-size:11px;color:#aaa">' + escHtml(formatDateTimeText(r.time)) + '</div>' +
        (r.reply
          ? '<div style="margin-top:12px;padding:12px;background:#f0f9f4;border-radius:8px;border-left:3px solid #06C755">' +
              '<div style="font-size:11px;color:#06C755;font-weight:600;margin-bottom:4px">✅ 客服回覆（' + escHtml(formatDateTimeText(r.reply_at)) + '）</div>' +
              '<div style="font-size:13px;color:#333;line-height:1.6;white-space:pre-wrap">' + escHtml(r.reply) + '</div>' +
            '</div>'
          : '') +
      '</div>';
    }).join('');
  }

  return '' +
  buildPageHeader('support',
    '・系統使用上有問題或需要協助，可以在這裡留言。<br>' +
    '・客服回覆後會寄 Email 通知您（寄到下方填寫的 Email），回覆內容也會顯示在「留言記錄」中。') +

  '<div class="card" style="margin-bottom:24px">' +
    '<div style="font-weight:600;font-size:15px;margin-bottom:16px">📝 新增留言</div>' +

    '<div class="form-group">' +
      '<label>主旨</label>' +
      '<input type="text" id="supportSubject" placeholder="請簡述您的問題，例如：推播功能無法使用">' +
    '</div>' +

    '<div class="form-group">' +
      '<label>留言內容</label>' +
      '<textarea id="supportMessage" rows="5" placeholder="請詳細描述您遇到的問題或需要的協助..."></textarea>' +
    '</div>' +

    '<div class="form-group">' +
      '<label>您的 Email（回覆通知用）</label>' +
      '<input type="email" id="supportEmail" placeholder="your@email.com"' +
        ' value="' + escHtml(authState.email || '') + '">' +
    '</div>' +

    '<div style="display:flex;justify-content:flex-end">' +
      '<button class="btn btn-primary" onclick="submitSupport()">送出留言</button>' +
    '</div>' +
  '</div>' +

  '<div style="font-weight:600;font-size:15px;margin-bottom:12px">📋 留言記錄</div>' +
  histRows;
}

async function submitSupport() {
  var subject = (document.getElementById('supportSubject').value || '').trim();
  var message = (document.getElementById('supportMessage').value || '').trim();
  var email   = (document.getElementById('supportEmail').value   || '').trim();

  if (!subject) { showToast('請填寫主旨', 'error'); return; }
  if (!message) { showToast('請填寫留言內容', 'error'); return; }
  if (!email)   { showToast('請填寫 Email', 'error'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showToast('Email 格式不正確', 'error'); return; }

  var btn = document.querySelector('[onclick="submitSupport()"]');
  if (btn) { btn.disabled = true; btn.textContent = '送出中...'; }

  var res = await apiCall({
    action:  'submitSupport',
    subject: subject,
    message: message,
    email:   email
  });

  if (btn) { btn.disabled = false; btn.textContent = '送出留言'; }

  if (res.success) {
    showToast(res.data.message || '留言已送出！', 'success');
    loadSupport();
  } else {
    showToast(res.message || '送出失敗', 'error');
  }
}
