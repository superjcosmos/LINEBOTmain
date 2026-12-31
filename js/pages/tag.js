// ============================================================
// js/pages/tag.js
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / confirmAndRun / renderPager
// ⚠️ 本次新增：使用人數欄位顯示，使用人數>0時隱藏刪除按鈕（避免無效的刪除嘗試往返）
// ⚠️ 效能優化：editTag 打開Modal後的兩個互不依賴API改用Promise.all平行呼叫
// ⚠️ 2026-08-27 修正（自動貼標問題排查清單第5項）：loadTag() 原本每次被任何
//   操作（啟用/停用/刪除/儲存）呼叫後都會無條件重置頁碼跟清空搜尋框，跟
//   useroverview.js修過的同一根因。改為 loadTag(preserveView) 只有真正
//   切換到本頁（非preserveView）才重置，操作後的刷新一律保留目前頁碼與搜尋字。
// ⚠️ 2026-11-22 第 5g-3 批：
//   ① 清單新增「建立時間」欄；狀態改用 _statusBadge
//   ② 受眾勾選清單只列未刪除的受眾（F42 後端不接受連結已刪除的受眾）
//   ③ FE-C：受眾清單或目前連結讀取失敗時顯示提示，且這次儲存不變更連結
//      （原本會以「全部未勾選」送出，把既有連結清掉）
// ⚠️ 2026-12-23 第 5g-5d 批：標題改用 buildPageHeader＋ⓘ；工具列改用 toolbar-row／toolbar-search／toolbar-count
// ⚠️ 2026-12-30 API 寫入安全第 3 批：連結受眾有人加入失敗時以錯誤色顯示原因（後端 warning）；
//   刪除標籤改顯示後端訊息；ⓘ 說明每次儲存會補進還沒加入的人
// ⚠️ 2026-12-31 前端小批：儲存、啟用／停用、刪除成功後提示生效時間（CONFIG.LINE_EFFECT_HINT；有警告時不加）
// ============================================================

var _tagAll           = [];
var _tagFiltered      = [];
var _tagPage          = 1;
var _tagPageSize      = 20;
var _tagSearchKeyword = '';
var tagEditId         = null;
var _tagAudienceLinksOk = true;  // 受眾勾選清單是否已完整載入；false 時儲存不變更受眾連結

async function loadTag(preserveView) {
  if (!preserveView) setContent('<div class="loading">載入中...</div>');
  var result = await apiCall({ action: 'getTagList' });
  if (!result.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(result.message) + '</div>');
    return;
  }
  _tagAll = result.data || [];
  if (!preserveView) {
    _tagSearchKeyword = '';
    _tagPage = 1;
  }
  _applyTagFilter();
  setContent(_buildTagShell());
  document.getElementById('tagSearch').value = _tagSearchKeyword;
  _clampTagPage();
  _renderTagTable();
  _renderTagPager();
}

function _applyTagFilter() {
  var keyword = _tagSearchKeyword.trim().toLowerCase();
  _tagFiltered = !keyword ? _tagAll.slice() : _tagAll.filter(function(row) {
    return (row.tag_name || '').toLowerCase().includes(keyword) ||
           (row.keyword  || '').toLowerCase().includes(keyword);
  });
}

function _clampTagPage() {
  var totalPages = Math.max(1, Math.ceil(_tagFiltered.length / _tagPageSize));
  if (_tagPage > totalPages) _tagPage = totalPages;
  if (_tagPage < 1) _tagPage = 1;
}

function _buildTagShell() {
  return '' +
    buildPageHeader('tag',
      '・標籤用來把好友分類。可以在「用戶總覽」手動貼上，也可以設定觸發關鍵字，好友傳送時自動貼上。<br>' +
      '・連結受眾：儲存時，會把目前有這個標籤、還沒加入的好友加入所選的受眾；上次加入失敗的人，再儲存一次就會補進。取消連結不會把已加入的好友移出受眾。<br>' +
      '・還有好友使用中的標籤不能刪除；被點數卡或優惠券的「自動貼標」設定使用中的標籤也不能刪除。') +
    '<div class="card">' +
      '<div class="toolbar toolbar-row">' +
        '<button class="btn btn-primary" onclick="openCreateTagModal()">＋ 建立標籤</button>' +
        '<input type="text" id="tagSearch" class="toolbar-search" placeholder="搜尋標籤名稱或關鍵字..." oninput="filterTag()">' +
        '<span id="tagTotalHint" class="toolbar-count"></span>' +
      '</div>' +
      '<div id="tagTableWrap"></div>' +
      '<div id="tagPager" style="display:flex;justify-content:center;' +
           'gap:6px;margin-top:16px;flex-wrap:wrap;"></div>' +
    '</div>' +
    '<div class="modal-overlay" id="tagModal">' +
      '<div class="modal" style="max-height:85vh;overflow-y:auto;">' +
        '<h3 id="tagModalTitle">建立標籤</h3>' +
        '<div class="form-group">' +
          '<label>標籤名稱</label>' +
          '<input type="text" id="tagName" placeholder="例如：VIP客戶">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>分類（選填）</label>' +
          '<input type="text" id="tagCategory" placeholder="例如：會員等級">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>觸發關鍵字（選填）</label>' +
          '<input type="text" id="tagKeyword" placeholder="用戶輸入此關鍵字自動貼標">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>狀態</label>' +
          '<select id="tagStatus">' +
            '<option value="active">啟用</option>' +
            '<option value="inactive">停用</option>' +
          '</select>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>備註（選填）</label>' +
          '<textarea id="tagNote" rows="2" placeholder="內部備註"></textarea>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>連結受眾（可複選，選了之後會把此標籤目前的使用者實際推播進該受眾）</label>' +
          '<input type="text" id="tagAudienceSearch" placeholder="搜尋受眾..."' +
            ' oninput="filterTagAudienceCheckboxes()"' +
            ' style="width:100%;padding:6px 10px;border:1.5px solid #e0e0e0;' +
                    'border-radius:8px;font-size:13px;margin-bottom:8px;box-sizing:border-box;">' +
          '<div id="tagAudienceCheckList" style="max-height:160px;overflow-y:auto;' +
               'border:1px solid #e0e0e0;border-radius:8px;padding:8px;">' +
            '<p style="color:#999;font-size:13px;margin:0;">載入受眾中...</p>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeCreateTagModal()">取消</button>' +
          '<button class="btn btn-primary" id="tagSaveBtn" onclick="saveTagItem()">建立</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

// ── 受眾勾選清單（延遲載入：只有打開 Modal 時才讀，不擋列表頁載入速度）──
// tagId 有值（編輯）時，同時讀取目前的連結並勾選（兩個呼叫平行）。
// 2026-11-22 5g-3：只列未刪除的受眾；任一讀取失敗 → 顯示提示、_tagAudienceLinksOk = false，
// saveTagItem 會略過 setTagAudienceLinks，避免以「全部未勾選」清掉既有連結
async function _loadTagAudienceCheckboxOptions(tagId) {
  var listEl = document.getElementById('tagAudienceCheckList');
  listEl.innerHTML = '<p style="color:#999;font-size:13px;margin:0;">載入受眾中...</p>';
  _tagAudienceLinksOk = false;
  var calls = [apiCall({ action: 'getAudienceList' })];
  if (tagId) calls.push(apiCall({ action: 'getTagAudienceLinks', tag_id: tagId }));
  var results = await Promise.all(calls);
  var audienceResult = results[0];
  var linkResult     = tagId ? results[1] : { success: true, data: [] };
  if (!audienceResult.success || !linkResult.success) {
    var msg = !audienceResult.success ? audienceResult.message : linkResult.message;
    listEl.innerHTML = '<p style="color:#e74c3c;font-size:13px;margin:0;">' +
      '受眾清單或目前的連結載入失敗（' + escHtml(msg || '') + '），這次儲存不會變更受眾連結，請稍後重新開啟。</p>';
    return;
  }
  var linked = {};
  (linkResult.data || []).forEach(function(id) { linked[String(id)] = true; });
  var audiences = Array.isArray(audienceResult.data) ? audienceResult.data : ((audienceResult.data && audienceResult.data.list) || []);
  var html = '';
  audiences.forEach(function(a) {
    if (a.status === 'deleted' || a.status === 'disabled') return;
    var id = String(a.audience_id);
    html +=
      '<label class="tag-audience-check-item" data-label="' + escHtml((a.name || '').toLowerCase()) + '" ' +
        'style="display:flex;align-items:center;gap:6px;padding:4px 0;font-size:13px;cursor:pointer;">' +
        '<input type="checkbox" value="' + escHtml(id) + '" class="tagAudienceCheckbox" ' +
          (linked[id] ? 'checked ' : '') + 'style="width:auto;margin:0;">' +
        escHtml(a.name) +
      '</label>';
  });
  listEl.innerHTML = html || '<p style="color:#999;font-size:13px;margin:0;">目前沒有受眾，請先到「受眾管理」建立</p>';
  _tagAudienceLinksOk = true;
}

function filterTagAudienceCheckboxes() {
  var keyword = (document.getElementById('tagAudienceSearch').value || '').trim().toLowerCase();
  var items = document.querySelectorAll('.tag-audience-check-item');
  for (var i = 0; i < items.length; i++) {
    var label = items[i].getAttribute('data-label') || '';
    items[i].style.display = (!keyword || label.indexOf(keyword) !== -1) ? 'flex' : 'none';
  }
}

function filterTag() {
  _tagSearchKeyword = document.getElementById('tagSearch').value || '';
  _applyTagFilter();
  _tagPage = 1;
  _renderTagTable();
  _renderTagPager();
}

function _renderTagTable() {
  var wrap = document.getElementById('tagTableWrap');
  var hint = document.getElementById('tagTotalHint');
  if (!wrap) return;
  var total = _tagFiltered.length;
  if (hint) hint.textContent = '共 ' + total + ' 筆';
  if (total === 0) {
    wrap.innerHTML = '<p class="empty">' + (_tagAll.length === 0 ? '尚未建立標籤' : '沒有符合的標籤') + '</p>';
    return;
  }
  var start = (_tagPage - 1) * _tagPageSize;
  var end   = Math.min(start + _tagPageSize, total);
  var page  = _tagFiltered.slice(start, end);
  var rows = page.map(function(row) {
    var rowJson = escJsStr(encodeURIComponent(JSON.stringify(row)));
    var usageCount = row.usage_count || 0;
    var isActive = row.status === 'active';
    // ⚠️ 使用人數>0時鎖住刪除按鈕，避免使用者點了才收到後端拒絕的錯誤訊息（後端仍保留同樣的檢查作為最終防線）
    var deleteBtn = usageCount === 0
      ? '<button class="btn btn-danger" onclick="doDeleteTag(\'' + escHtml(row.tag_id) + '\')">刪除</button>'
      : '<button class="btn btn-danger" disabled title="此標籤還有 ' + usageCount + ' 人使用中，無法刪除">刪除</button>';
    var toggleBtn = isActive
      ? '<button class="btn btn-disable" onclick="doToggleTagStatus(\'' + escHtml(row.tag_id) + '\')">停用</button>'
      : '<button class="btn btn-enable" onclick="doToggleTagStatus(\'' + escHtml(row.tag_id) + '\')">啟用</button>';
    var editBtn = '<button class="btn btn-edit" ' +
      'onclick="editTag(\'' + escHtml(row.tag_id) + '\',\'' + rowJson + '\')">編輯</button>';
    return '<tr>' +
      '<td>' + escHtml(row.tag_name) + '</td>' +
      '<td>' + (row.category ? escHtml(row.category) : '-') + '</td>' +
      '<td>' + (row.keyword  ? escHtml(row.keyword)  : '-') + '</td>' +
      '<td>' + _statusBadge(isActive) + '</td>' +
      '<td>' + usageCount + ' 人</td>' +
      '<td style="font-size:12px;color:#888;white-space:nowrap;">' + escHtml(formatDateTimeText(row.created_at)) + '</td>' +
      '<td style="white-space:nowrap;">' +
        '<span style="display:inline-flex;gap:8px;align-items:center;">' +
          editBtn + toggleBtn + deleteBtn +
        '</span>' +
      '</td>' +
    '</tr>';
  }).join('');
  wrap.innerHTML =
    '<table>' +
      '<thead><tr>' +
        '<th>標籤名稱</th>' +
        '<th>分類</th>' +
        '<th>觸發關鍵字</th>' +
        '<th>狀態</th>' +
        '<th>使用人數</th>' +
        '<th>建立時間</th>' +
        '<th>操作</th>' +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table>';
}

async function doToggleTagStatus(tagId) {
  var result = await apiCall({ action: 'toggleTagStatus', tag_id: tagId });
  if (result.success) {
    showToast(result.data.message + '，' + CONFIG.LINE_EFFECT_HINT, 'success');
    loadTag(true);
  } else {
    showToast(result.message, 'error');
  }
}

function _renderTagPager() {
  renderPager('tagPager', _tagFiltered.length, _tagPage, _tagPageSize, gotoTagPage);
}

function gotoTagPage(page) {
  var totalPages = Math.ceil(_tagFiltered.length / _tagPageSize);
  if (page < 1 || page > totalPages) return;
  _tagPage = page;
  _renderTagTable();
  _renderTagPager();
}

async function openCreateTagModal() {
  tagEditId = null;
  document.getElementById('tagModalTitle').textContent = '建立標籤';
  document.getElementById('tagSaveBtn').textContent     = '建立';
  document.getElementById('tagName').value     = '';
  document.getElementById('tagCategory').value = '';
  document.getElementById('tagKeyword').value  = '';
  document.getElementById('tagStatus').value   = 'active';
  document.getElementById('tagNote').value     = '';
  document.getElementById('tagAudienceSearch').value = '';
  openModal('tagModal');
  await _loadTagAudienceCheckboxOptions('');
}

function closeCreateTagModal() {
  closeModal('tagModal');
  tagEditId = null;
}

async function editTag(tagId, rowJson) {
  var row = JSON.parse(decodeURIComponent(rowJson));
  tagEditId = tagId;
  document.getElementById('tagModalTitle').textContent = '編輯標籤';
  document.getElementById('tagSaveBtn').textContent     = '儲存';
  document.getElementById('tagName').value     = row.tag_name || '';
  document.getElementById('tagCategory').value = row.category || '';
  document.getElementById('tagKeyword').value  = row.keyword  || '';
  document.getElementById('tagStatus').value   = row.status   || 'active';
  document.getElementById('tagNote').value     = row.note     || '';
  document.getElementById('tagAudienceSearch').value = '';
  openModal('tagModal');
  // 受眾清單與目前連結在 _loadTagAudienceCheckboxOptions 內平行讀取並勾選
  await _loadTagAudienceCheckboxOptions(tagId);
}

async function saveTagItem() {
  var tagName  = document.getElementById('tagName').value.trim();
  var category = document.getElementById('tagCategory').value.trim();
  var keyword  = document.getElementById('tagKeyword').value.trim();
  var status   = document.getElementById('tagStatus').value;
  var note     = document.getElementById('tagNote').value.trim();
  if (!tagName) { showToast('請填入標籤名稱', 'error'); return; }
  var linksOk = _tagAudienceLinksOk;  // 先記下：送出期間不受其他操作影響
  var selectedAudienceIds = Array.prototype.map.call(
    document.querySelectorAll('.tagAudienceCheckbox:checked'),
    function(cb) { return cb.value; }
  );
  var result = await apiCall({
    action:   'saveTag',
    tag_id:   tagEditId || '',
    tag_name: tagName,
    category: category,
    keyword:  keyword,
    status:   status,
    note:     note
  });
  if (result.success) {
    var targetTagId = tagEditId || (result.data && result.data.tag_id);
    var pushMsg = '';
    var hasWarning = false;
    if (targetTagId && linksOk) {
      var linkResult = await apiCall({
        action:        'setTagAudienceLinks',
        tag_id:        targetTagId,
        audience_ids:  selectedAudienceIds
      });
      if (!linkResult.success) {
        pushMsg = '，但受眾連結儲存失敗：' + (linkResult.message || '');
        hasWarning = true;
      } else if (linkResult.data) {
        if (linkResult.data.pushed > 0) pushMsg = '，已推播 ' + linkResult.data.pushed + ' 人加入受眾';
        if (linkResult.data.warning) {
          pushMsg += '，但' + linkResult.data.warning;
          hasWarning = true;
        }
      }
    } else if (targetTagId && !linksOk) {
      pushMsg = '（受眾連結未變更）';
      hasWarning = true;
    }
    closeCreateTagModal();
    showToast((result.data && result.data.message ? result.data.message : '儲存成功') + pushMsg + (hasWarning ? '' : '，' + CONFIG.LINE_EFFECT_HINT), hasWarning ? 'error' : 'success');
    loadTag(true);
  } else {
    showToast(result.message, 'error');
  }
}

async function doDeleteTag(tagId) {
  await confirmAndRun('確定要刪除這個標籤嗎？此操作無法復原。', async function() {
    var result = await apiCall({ action: 'deleteTag', tag_id: tagId });
    if (result.success) {
      showToast(((result.data && result.data.message) || '標籤已刪除') + '，' + CONFIG.LINE_EFFECT_HINT, 'success');
      loadTag(true);
    } else {
      showToast(result.message, 'error');
    }
  });
}
