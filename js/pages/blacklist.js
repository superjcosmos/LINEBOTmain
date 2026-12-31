// js/pages/blacklist.js
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / confirmAndRun / openModal/closeModal
// ⚠️ 修正：原版 submitEditNote 重複定義兩次，已清除；Modal 改為骨架預建，不再動態插入DOM
// ⚠️ 2026-11-29 第 5g-4 批 FE-C：fetchBlacklist 讀取失敗時清單區塊顯示錯誤（原本停在「載入中...」）
// ⚠️ 2026-12-01 第 5g-5b 批：
//   ① 標題改用 buildPageHeader（與側邊欄同名同圖示）＋ⓘ 說明
//   ② 清單包進卡片、加工具列；新增搜尋（User ID、顯示名稱、備註；決定 58）。
//      搜尋只影響顯示
//   ③ 改用共用樣式：Modal 改 .modal（原 modal-box 無定義）、按鈕改 btn-edit／btn-cancel（原 btn-secondary 無定義）、
//      「加入黑名單」改 btn-primary（與其他頁「新增」一致）；輸入框移除無定義的 form-control
// ⚠️ 2026-12-30 API 寫入安全第 3 批（F11）：編輯備註、移除改送 user_id，不再送列號（名單有變動時會動到別人）；
//    需與 BlacklistService.gs 同時更新
// ⚠️ 2026-12-31 前端小批：加入、移除成功後提示生效時間（CONFIG.LINE_EFFECT_HINT；只改備註不加）

var _blacklistData = [];
var _blacklistSearchKeyword = '';

function loadBlacklist() {
  _blacklistSearchKeyword = '';
  setContent('' +
    buildPageHeader('blacklist',
      '加入黑名單的 LINE 好友傳訊息時，系統不會回應也不會記錄（自動回覆、小遊戲、優惠券等功能都不處理）；' +
      '推播與發券也會自動略過黑名單用戶。<br>' +
      'User ID 是 U 開頭的 33 碼，可在「用戶總覽」查到。') +
    '<div class="card">' +
      '<div class="toolbar toolbar-row">' +
        '<button class="btn btn-primary" onclick="openAddBlacklistModal()">＋ 加入黑名單</button>' +
        '<input type="text" id="blacklistSearch" class="toolbar-search" placeholder="搜尋 User ID、顯示名稱或備註..." oninput="filterBlacklist()">' +
        '<span class="toolbar-count" id="blacklistCount"></span>' +
      '</div>' +
      '<div id="blacklist-content"><div class="loading">載入中...</div></div>' +
    '</div>' +
    _buildBlacklistModals()
  );
  fetchBlacklist();
}

async function fetchBlacklist() {
  var res = await apiCall({ action: 'getBlacklist' });
  if (!res.success) {
    // 5g-4 FE-C：原本只跳提示，畫面停在「載入中...」
    setContent('blacklist-content', '<div class="empty">載入失敗：' + escHtml(res.message || '') + '</div>');
    var countEl = document.getElementById('blacklistCount');
    if (countEl) countEl.textContent = '';
    return;
  }
  _blacklistData = (res.data && res.data.list) || [];
  renderBlacklist();
}

function filterBlacklist() {
  var el = document.getElementById('blacklistSearch');
  _blacklistSearchKeyword = el ? (el.value || '') : '';
  renderBlacklist();
}

function renderBlacklist() {
  var keyword = _blacklistSearchKeyword.trim().toLowerCase();
  var list = !keyword ? _blacklistData : _blacklistData.filter(function(item) {
    var text = [item.user_id, item.display_name, item.note].join(' ').toLowerCase();
    return text.indexOf(keyword) !== -1;
  });

  var countEl = document.getElementById('blacklistCount');
  if (countEl) {
    countEl.textContent = '共 ' + _blacklistData.length + ' 筆' + (keyword ? '，符合 ' + list.length + ' 筆' : '');
  }

  if (_blacklistData.length === 0) {
    setContent('blacklist-content', '<div class="empty">黑名單目前為空</div>');
    return;
  }
  if (list.length === 0) {
    setContent('blacklist-content', '<div class="empty">沒有符合的資料</div>');
    return;
  }

  var rows = list.map(function(item) {
    return '<tr>' +
      '<td class="uid-cell">' + escHtml(item.user_id) + '</td>' +
      '<td>' + escHtml(item.display_name || '—') + '</td>' +
      '<td>' + escHtml(item.note || '—') + '</td>' +
      '<td style="white-space:nowrap;">' +
        '<button class="btn btn-edit" ' +
          'onclick="openEditNoteModal(\'' + escJsStr(item.user_id) + '\',\'' + escJsStr(encodeURIComponent(item.note || '')) + '\')">' +
          '編輯備註' +
        '</button> ' +
        '<button class="btn btn-danger" ' +
          'onclick="confirmDeleteBlacklist(\'' + escJsStr(item.user_id) + '\',\'' + escJsStr(encodeURIComponent(item.display_name || item.user_id)) + '\')">' +
          '移除' +
        '</button>' +
      '</td>' +
    '</tr>';
  }).join('');

  setContent('blacklist-content', '' +
    '<table>' +
      '<thead>' +
        '<tr>' +
          '<th>User ID</th>' +
          '<th>顯示名稱</th>' +
          '<th>備註</th>' +
          '<th>操作</th>' +
        '</tr>' +
      '</thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table>'
  );
}

// ── Modal 骨架（預先建立於頁面載入時，預設隱藏）──
function _buildBlacklistModals() {
  return '' +
    '<div class="modal-overlay" id="blacklistAddModal">' +
      '<div class="modal">' +
        '<h3>加入黑名單</h3>' +
        '<div class="form-group">' +
          '<label>User ID <span style="color:red">*</span></label>' +
          '<input type="text" id="bl-uid" placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>顯示名稱（選填）</label>' +
          '<input type="text" id="bl-name">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>備註（選填）</label>' +
          '<input type="text" id="bl-note" placeholder="例：騷擾用戶">' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeModal(\'blacklistAddModal\')">取消</button>' +
          '<button class="btn btn-primary" onclick="submitAddBlacklist()">確認加入</button>' +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="modal-overlay" id="blacklistEditModal">' +
      '<div class="modal">' +
        '<h3>編輯備註</h3>' +
        '<input type="hidden" id="bl-edit-user-id">' +
        '<div class="form-group">' +
          '<label>備註</label>' +
          '<input type="text" id="bl-edit-note">' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeModal(\'blacklistEditModal\')">取消</button>' +
          '<button class="btn btn-primary" onclick="submitEditNote()">儲存</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

function openAddBlacklistModal() {
  document.getElementById('bl-uid').value  = '';
  document.getElementById('bl-name').value = '';
  document.getElementById('bl-note').value = '';
  openModal('blacklistAddModal');
}

function openEditNoteModal(userId, encodedNote) {
  document.getElementById('bl-edit-user-id').value = userId;
  document.getElementById('bl-edit-note').value = decodeURIComponent(encodedNote);
  openModal('blacklistEditModal');
}

async function submitAddBlacklist() {
  var userId = document.getElementById('bl-uid').value.trim();
  var name   = document.getElementById('bl-name').value.trim();
  var note   = document.getElementById('bl-note').value.trim();

  if (!userId) { showToast('請輸入 User ID', 'error'); return; }

  var res = await apiCall({ action: 'addBlacklist', user_id: userId, display_name: name, note: note });
  if (res.success) {
    showToast('已加入黑名單' + '，' + CONFIG.LINE_EFFECT_HINT, 'success');
    closeModal('blacklistAddModal');
    fetchBlacklist();
  } else {
    showToast(res.message || '操作失敗', 'error');
  }
}

async function submitEditNote() {
  var userId = document.getElementById('bl-edit-user-id').value;
  var note   = document.getElementById('bl-edit-note').value.trim();
  var res = await apiCall({ action: 'updateBlacklist', user_id: userId, note: note });
  if (res.success) {
    showToast('備註已更新', 'success');
    closeModal('blacklistEditModal');
    fetchBlacklist();
  } else {
    showToast(res.message || '更新失敗', 'error');
  }
}

async function confirmDeleteBlacklist(userId, encodedName) {
  var name = decodeURIComponent(encodedName);
  await confirmAndRun('確定要將「' + name + '」從黑名單移除？', async function() {
    var res = await apiCall({ action: 'deleteBlacklist', user_id: userId });
    if (res.success) {
      showToast('已移除' + '，' + CONFIG.LINE_EFFECT_HINT, 'success');
      fetchBlacklist();
    } else {
      showToast(res.message || '移除失敗', 'error');
    }
  });
}
