// ============================================================
// js/pages/audience.js
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / confirmAndRun / renderPager
// ⚠️ 本次新增：查看成員功能（唯讀清單）
// ⚠️ 效能優化：editAudience 打開Modal後的兩個互不依賴API改用Promise.all平行呼叫
// ⚠️ 2026-07-31 新增：受眾ID欄位顯示（供小遊戲等其他功能查詢）
// ⚠️ 2026-07-31 修正：createModal / membersModal 改用 .modal-scrollable class
//    取代原本各自重複的 inline style="max-height:85vh;overflow-y:auto;"
// ⚠️ 2026-08-27 修正（自動貼標問題排查清單第5項）：loadAudience() 原本每次被
//   任何操作（儲存/匯入/同步人數/刪除）呼叫後都會無條件重置頁碼跟清空搜尋框，
//   跟useroverview.js修過的同一根因。改為 loadAudience(preserveView) 只有
//   真正切換到本頁（非preserveView）才重置，操作後的刷新一律保留目前頁碼與搜尋字。
// ⚠️ 2026-11-22 第 5g-3 批：
//   ① 清單新增「建立時間」欄
//   ② 標籤勾選清單：已連結的停用標籤仍列出並維持勾選、標示「（已停用）」（比照 F69，原本會被靜靜移除連結）
//   ③ FE-C：標籤清單或目前連結讀取失敗時顯示提示，且這次儲存不變更連結
//   ④ FE-C：編輯時目前設定的圖文選單不在清單中（已刪除或清單讀取失敗）→ 保留為選項，
//      避免下拉停在「不切換」、儲存後把設定清掉；圖文選單清單讀取失敗時提示
// ⚠️ 2026-12-16 第 5g-5c 批：標題列改 buildPageHeader＋ⓘ；工具列改用 .toolbar-row／.toolbar-search／.toolbar-count；
//    「查看成員」按鈕改 btn btn-sync（原為手刻 inline 樣式）
// ⚠️ 2026-12-30 API 寫入安全第 3 批：建立、編輯、匯入、標籤連結有部分失敗時以錯誤色顯示原因（後端 warning）；
//    ⓘ 補充關鍵字不可重複、每次儲存會補進還沒加入的人
// ⚠️ 2026-12-31 W46：「受眾ID」欄改顯示目前的 LINE 受眾 ID（到期重建後會變），新增「LINE 到期日」欄；
//    按鈕與存檔仍用系統的 audience_id
// ⚠️ 2026-12-31 前端小批：儲存、刪除成功後提示生效時間（CONFIG.LINE_EFFECT_HINT；有警告時不加）
// ============================================================

var _audienceAll           = [];
var _audienceFiltered      = [];
var _audiencePage          = 1;
var _audiencePageSize      = 20;
var _audienceSearchKeyword = '';
var _audienceRmOptions     = '';
var audienceEditIndex      = null;
var currentAudienceId      = null;
var _currentEditingAudienceId = null;
var _audienceTagLinksOk    = true;  // 標籤勾選清單是否已完整載入；false 時儲存不變更標籤連結

async function loadAudience(preserveView) {
  if (!preserveView) setContent('<div class="loading">載入中...</div>');
  var results = await Promise.all([
    apiCall({ action: 'getAudienceList' }),
    apiCall({ action: 'getRichMenuList' })
  ]);
  var audienceResult = results[0];
  var richMenuResult = results[1];
  if (!audienceResult.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(audienceResult.message) + '</div>');
    return;
  }
  _audienceRmOptions = '<option value="">不切換圖文選單</option>';
  if (richMenuResult.success) {
    (richMenuResult.data || []).forEach(function(rm) {
      _audienceRmOptions += '<option value="' + escHtml(rm.rich_menu_id) + '">' + escHtml(rm.name) + '</option>';
    });
  } else {
    showToast('圖文選單清單載入失敗，「對應圖文選單」可能顯示不完整：' + (richMenuResult.message || ''), 'error');
  }
  _audienceAll = audienceResult.data || [];
  if (!preserveView) {
    _audienceSearchKeyword = '';
    _audiencePage = 1;
  }
  _applyAudienceFilter();
  setContent(_buildAudienceShell());
  document.getElementById('audienceSearch').value = _audienceSearchKeyword;
  _clampAudiencePage();
  _renderAudienceTable();
  _renderAudiencePager();
}

function _applyAudienceFilter() {
  var keyword = _audienceSearchKeyword.trim().toLowerCase();
  _audienceFiltered = !keyword ? _audienceAll.slice() : _audienceAll.filter(function(row) {
    return (row.name    || '').toLowerCase().includes(keyword) ||
           (row.keyword || '').toLowerCase().includes(keyword);
  });
}

function _clampAudiencePage() {
  var totalPages = Math.max(1, Math.ceil(_audienceFiltered.length / _audiencePageSize));
  if (_audiencePage > totalPages) _audiencePage = totalPages;
  if (_audiencePage < 1) _audiencePage = 1;
}

function _buildAudienceShell() {
  var infoHtml =
    '用戶傳「觸發關鍵字」會自動加入受眾；也可以按「匯入UID」手動加入，或在標籤勾選連結，把符合標籤的用戶推進受眾（每次儲存都會補進還沒加入的人）。<br>' +
    '兩個受眾不能使用相同的觸發關鍵字。<br>' +
    '受眾與 LINE 官方帳號後台共用同一份，建立後可在推播管理選用。<br>' +
    'LINE 規定受眾建立滿 180 天到期。系統會在到期前自動更新，名單、標籤連結和活動設定都不受影響，但受眾ID會改變。' +
    '如果您在 LINE 後台的群發或其他設定選用了這個受眾，更新後請改選新的；舊的名稱會加上「（舊）」，到期後由 LINE 自動刪除。<br>' +
    '人數與實際不符時，按「同步人數」會依加入紀錄重新計算。';
  return '' +
    buildPageHeader('audience', infoHtml) +
    '<div class="card">' +
      '<div class="toolbar toolbar-row">' +
        '<button class="btn btn-primary" onclick="openCreateModal()">＋ 建立受眾</button>' +
        '<input type="text" id="audienceSearch" class="toolbar-search"' +
          ' placeholder="搜尋關鍵字或名稱..."' +
          ' oninput="filterAudience()">' +
        '<span id="audienceTotalHint" class="toolbar-count"></span>' +
      '</div>' +
      '<div id="audienceTableWrap"></div>' +
      '<div id="audiencePager" style="display:flex;justify-content:center;' +
           'gap:6px;margin-top:16px;flex-wrap:wrap;"></div>' +
    '</div>' +
    '<div class="modal-overlay" id="createModal">' +
      '<div class="modal modal-scrollable">' +
        '<h3 id="audienceModalTitle">建立受眾</h3>' +
        '<div class="form-group">' +
          '<label>受眾名稱</label>' +
          '<input type="text" id="audienceName" placeholder="例如：VIP客戶">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>觸發關鍵字（選填）</label>' +
          '<input type="text" id="audienceKeyword" placeholder="用戶輸入此關鍵字自動加入">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>觸發後切換圖文選單（選填）</label>' +
          '<select id="audienceRichMenu">' + _audienceRmOptions + '</select>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>標籤（選填，勾選後系統會把符合標籤的用戶推播加入此受眾）</label>' +
          '<input type="text" id="audienceTagSearch" placeholder="搜尋標籤..."' +
            ' oninput="filterAudienceTagCheckboxes()"' +
            ' style="width:100%;padding:6px 10px;border:1.5px solid #e0e0e0;' +
                    'border-radius:8px;font-size:13px;margin-bottom:8px;box-sizing:border-box;">' +
          '<div id="audienceTagCheckList" style="max-height:160px;overflow-y:auto;' +
               'border:1px solid #e0e0e0;border-radius:8px;padding:8px;">' +
            '<p style="color:#999;font-size:13px;margin:0;">載入標籤中...</p>' +
          '</div>' +
        '</div>' +
        '<div id="autoReplySection" style="margin-top:4px;">' +
          '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;' +
                         'font-size:14px;color:#444;user-select:none;">' +
            '<input type="checkbox" id="audAutoReply" onchange="toggleAudReplyField()" ' +
                   'style="width:16px;height:16px;cursor:pointer;">' +
            '同時新增自動回覆關鍵字' +
          '</label>' +
          '<div id="audReplyField" style="display:none;margin-top:10px;">' +
            '<label style="font-size:13px;color:#666;display:block;margin-bottom:4px;">' +
              '回覆內容（用戶加入後自動回覆）' +
            '</label>' +
            '<textarea id="audReplyContent" rows="3" ' +
              'placeholder="例如：歡迎加入VIP，專屬優惠即將送上！"' +
              ' style="width:100%;padding:8px 10px;border:1.5px solid #e0e0e0;' +
                      'border-radius:8px;font-size:14px;resize:vertical;' +
                      'box-sizing:border-box;outline:none;"></textarea>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeCreateModal()">取消</button>' +
          '<button class="btn btn-primary" id="audienceSaveBtn" onclick="saveAudience()">建立</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-overlay" id="importModal">' +
      '<div class="modal">' +
        '<h3>匯入 UID</h3>' +
        '<p id="importModalTitle" style="color:#888;font-size:13px;margin-bottom:12px;"></p>' +
        '<div class="form-group">' +
          '<label>UID 清單（每行一個）</label>' +
          '<textarea id="importUids"' +
            ' placeholder="Uxxxxxxxxxx&#10;Uxxxxxxxxxx"' +
            ' style="height:160px;"></textarea>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeImportModal()">取消</button>' +
          '<button class="btn btn-primary" onclick="doImportAudience()">匯入</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-overlay" id="membersModal">' +
      '<div class="modal modal-scrollable">' +
        '<h3>查看成員</h3>' +
        '<p id="membersModalTitle" style="color:#888;font-size:13px;margin-bottom:12px;"></p>' +
        '<div id="membersListWrap" style="max-height:400px;overflow-y:auto;"></div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeMembersModal()">關閉</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

// ── 標籤勾選清單 ──
// audienceId 有值（編輯）時，同時讀取目前的連結並勾選（兩個呼叫平行）。
// 2026-11-22 5g-3：只列啟用中的標籤，但已連結的停用標籤仍列出並維持勾選（比照 F69）；
// 任一讀取失敗 → 顯示提示、_audienceTagLinksOk = false，saveAudience 會略過 setAudienceTagLinks
async function _loadAudienceTagCheckboxOptions(audienceId) {
  var listEl = document.getElementById('audienceTagCheckList');
  listEl.innerHTML = '<p style="color:#999;font-size:13px;margin:0;">載入標籤中...</p>';
  _audienceTagLinksOk = false;
  var calls = [apiCall({ action: 'getTagList' })];
  if (audienceId) calls.push(apiCall({ action: 'getAudienceTagLinks', audience_id: audienceId }));
  var results = await Promise.all(calls);
  var tagResult  = results[0];
  var linkResult = audienceId ? results[1] : { success: true, data: [] };
  if (!tagResult.success || !linkResult.success) {
    var msg = !tagResult.success ? tagResult.message : linkResult.message;
    listEl.innerHTML = '<p style="color:#e74c3c;font-size:13px;margin:0;">' +
      '標籤清單或目前的連結載入失敗（' + escHtml(msg || '') + '），這次儲存不會變更標籤連結，請稍後重新開啟。</p>';
    return;
  }
  var linked = {};
  (linkResult.data || []).forEach(function(id) { linked[String(id)] = true; });
  var html = '';
  (tagResult.data || []).forEach(function(t) {
    var id       = String(t.tag_id);
    var isActive = t.status === 'active';
    if (!isActive && !linked[id]) return;
    html +=
      '<label class="audience-tag-check-item" data-label="' + escHtml((t.tag_name || '').toLowerCase()) + '" ' +
        'style="display:flex;align-items:center;gap:6px;padding:4px 0;font-size:13px;cursor:pointer;">' +
        '<input type="checkbox" value="' + escHtml(id) + '" class="audienceTagCheckbox" ' +
          (linked[id] ? 'checked ' : '') + 'style="width:auto;margin:0;">' +
        escHtml(t.tag_name) + (isActive ? '' : '<span style="color:#aaa">（已停用）</span>') +
      '</label>';
  });
  listEl.innerHTML = html || '<p style="color:#999;font-size:13px;margin:0;">目前沒有標籤，請先到「標籤管理」建立</p>';
  _audienceTagLinksOk = true;
}

function filterAudienceTagCheckboxes() {
  var keyword = (document.getElementById('audienceTagSearch').value || '').trim().toLowerCase();
  var items = document.querySelectorAll('.audience-tag-check-item');
  for (var i = 0; i < items.length; i++) {
    var label = items[i].getAttribute('data-label') || '';
    items[i].style.display = (!keyword || label.indexOf(keyword) !== -1) ? 'flex' : 'none';
  }
}

function toggleAudReplyField() {
  var checked = document.getElementById('audAutoReply').checked;
  document.getElementById('audReplyField').style.display = checked ? 'block' : 'none';
}

function filterAudience() {
  _audienceSearchKeyword = document.getElementById('audienceSearch').value || '';
  _applyAudienceFilter();
  _audiencePage = 1;
  _renderAudienceTable();
  _renderAudiencePager();
}

function _renderAudienceTable() {
  var wrap = document.getElementById('audienceTableWrap');
  var hint = document.getElementById('audienceTotalHint');
  if (!wrap) return;
  var total = _audienceFiltered.length;
  if (hint) hint.textContent = '共 ' + total + ' 筆';
  if (total === 0) {
    wrap.innerHTML = '<p class="empty">' + (_audienceAll.length === 0 ? '尚未建立受眾' : '沒有符合的受眾') + '</p>';
    return;
  }
  var start = (_audiencePage - 1) * _audiencePageSize;
  var end   = Math.min(start + _audiencePageSize, total);
  var page  = _audienceFiltered.slice(start, end);
  var rows = page.map(function(row) {
    var rmName = '-';
    if (row.rich_menu_id) {
      var sel = document.getElementById('audienceRichMenu');
      if (sel) {
        var opt = sel.querySelector('option[value="' + row.rich_menu_id + '"]');
        if (opt && !opt.getAttribute('data-extra')) rmName = opt.textContent;
      }
      if (rmName === '-') rmName = row.rich_menu_id.substring(0, 12) + '...';
    }
    var rowJson = encodeURIComponent(JSON.stringify(row));
    return '<tr>' +
      '<td>' + escHtml(row.name) + '</td>' +
      '<td class="uid-cell" title="點擊可全選複製" onclick="_selectAudienceIdText(this)">' + escHtml(row.line_audience_id || row.audience_id) + '</td>' +
      '<td>' + (row.keyword ? escHtml(row.keyword) : '-') + '</td>' +
      '<td>' + (row.count || 0) + ' 人</td>' +
      '<td>' + escHtml(rmName) + '</td>' +
      '<td style="font-size:12px;color:#888;white-space:nowrap;">' + escHtml(formatDateTimeText(row.created_at)) + '</td>' +
      '<td style="font-size:12px;color:#888;white-space:nowrap;">' + escHtml(formatDateText(row.line_expires_at)) +
        (row.renew_late ? '<br><span style="color:#e74c3c">自動更新未完成，請聯絡我們</span>' : '') + '</td>' +
      '<td style="white-space:nowrap;">' +
        '<button class="btn btn-edit" ' +
          'onclick="editAudience(' + row.index + ',\'' + escJsStr(rowJson) + '\')">編輯</button> ' +
        '<button class="btn btn-sync" ' +
          'onclick="syncCount(\'' + escJsStr(row.audience_id) + '\',' + row.index + ')">同步人數</button> ' +
        '<button class="btn btn-sync" ' +
          'onclick="openMembersModal(\'' + escJsStr(row.audience_id) + '\',\'' + escJsStr(row.name) + '\')">查看成員</button> ' +
        '<button class="btn btn-primary" ' +
          'onclick="openImportModal(\'' + escJsStr(row.audience_id) + '\',\'' + escJsStr(row.name) + '\')">匯入UID</button> ' +
        '<button class="btn btn-danger" ' +
          'onclick="doDeleteAudience(\'' + escJsStr(row.audience_id) + '\',' + row.index + ')">刪除</button>' +
      '</td>' +
    '</tr>';
  }).join('');
  wrap.innerHTML =
    '<table>' +
      '<thead><tr>' +
        '<th>受眾名稱</th>' +
        '<th>受眾ID</th>' +
        '<th>觸發關鍵字</th>' +
        '<th>人數</th>' +
        '<th>對應圖文選單</th>' +
        '<th>建立時間</th>' +
        '<th>LINE 到期日</th>' +
        '<th>操作</th>' +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table>';
}

function _selectAudienceIdText(cell) {
  var range = document.createRange();
  range.selectNodeContents(cell);
  var selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function _renderAudiencePager() {
  renderPager('audiencePager', _audienceFiltered.length, _audiencePage, _audiencePageSize, gotoAudiencePage);
}

function gotoAudiencePage(page) {
  var totalPages = Math.ceil(_audienceFiltered.length / _audiencePageSize);
  if (page < 1 || page > totalPages) return;
  _audiencePage = page;
  _renderAudienceTable();
  _renderAudiencePager();
}

// 移除上次編輯時補上的「目前設定」選項
function _removeExtraRichMenuOption() {
  var sel = document.getElementById('audienceRichMenu');
  if (!sel) return;
  var extra = sel.querySelector('option[data-extra]');
  if (extra) extra.remove();
}

async function openCreateModal() {
  audienceEditIndex = null;
  _currentEditingAudienceId = null;
  _removeExtraRichMenuOption();
  document.getElementById('audienceModalTitle').textContent = '建立受眾';
  document.getElementById('audienceSaveBtn').textContent    = '建立';
  document.getElementById('audienceName').value     = '';
  document.getElementById('audienceKeyword').value  = '';
  document.getElementById('audienceRichMenu').value = '';
  document.getElementById('audAutoReply').checked       = false;
  document.getElementById('audReplyContent').value      = '';
  document.getElementById('audReplyField').style.display = 'none';
  document.getElementById('autoReplySection').style.display = 'block';
  document.getElementById('audienceTagSearch').value = '';
  openModal('createModal');
  await _loadAudienceTagCheckboxOptions('');
}

function closeCreateModal() {
  closeModal('createModal');
  audienceEditIndex = null;
  _currentEditingAudienceId = null;
}

async function editAudience(index, rowJson) {
  var row = JSON.parse(decodeURIComponent(rowJson));
  audienceEditIndex = index;
  _currentEditingAudienceId = row.audience_id;
  _removeExtraRichMenuOption();
  document.getElementById('audienceModalTitle').textContent = '編輯受眾';
  document.getElementById('audienceSaveBtn').textContent    = '儲存';
  document.getElementById('audienceName').value     = row.name         || '';
  document.getElementById('audienceKeyword').value  = row.keyword      || '';
  var rmSel = document.getElementById('audienceRichMenu');
  rmSel.value = row.rich_menu_id || '';
  // 5g-3：目前設定的選單不在清單中（已刪除或清單讀取失敗）→ 保留為選項，避免儲存時被清掉
  if (row.rich_menu_id && rmSel.value !== row.rich_menu_id) {
    var opt = document.createElement('option');
    opt.value = row.rich_menu_id;
    opt.textContent = '（目前設定，選單清單中找不到：' + row.rich_menu_id + '）';
    opt.setAttribute('data-extra', '1');
    rmSel.appendChild(opt);
    rmSel.value = row.rich_menu_id;
  }
  document.getElementById('autoReplySection').style.display = 'none';
  document.getElementById('audienceTagSearch').value = '';
  openModal('createModal');
  // 標籤清單與目前連結在 _loadAudienceTagCheckboxOptions 內平行讀取並勾選
  await _loadAudienceTagCheckboxOptions(row.audience_id);
}

async function saveAudience() {
  var name         = document.getElementById('audienceName').value.trim();
  var keyword      = document.getElementById('audienceKeyword').value.trim();
  var richMenuId   = document.getElementById('audienceRichMenu').value;
  var autoReply    = document.getElementById('audAutoReply')
                       ? document.getElementById('audAutoReply').checked
                       : false;
  var replyContent = document.getElementById('audReplyContent')
                       ? document.getElementById('audReplyContent').value.trim()
                       : '';
  if (!name) { showToast('請填入受眾名稱', 'error'); return; }
  if (autoReply && !keyword)      { showToast('要同步建立回覆，請先填入觸發關鍵字', 'error'); return; }
  if (autoReply && !replyContent) { showToast('請填入回覆內容', 'error'); return; }
  var linksOk = _audienceTagLinksOk;  // 先記下：送出期間不受其他操作影響
  var selectedTagIds = Array.prototype.map.call(
    document.querySelectorAll('.audienceTagCheckbox:checked'),
    function(cb) { return cb.value; }
  );
  var saveBtn = document.getElementById('audienceSaveBtn');
  if (saveBtn) saveBtn.disabled = true;
  try {
    var result;
    if (audienceEditIndex !== null) {
      result = await apiCall({
        action:       'updateAudience',
        index:        audienceEditIndex,
        audience_id:  _currentEditingAudienceId,
        name:         name,
        keyword:      keyword,
        rich_menu_id: richMenuId
      });
    } else {
      result = await apiCall({
        action:        'createAudience',
        name:          name,
        keyword:       keyword,
        rich_menu_id:  richMenuId,
        auto_reply:    autoReply,
        reply_content: replyContent
      });
    }
    if (result.success) {
      var targetAudienceId = _currentEditingAudienceId || (result.data && result.data.audience_id);
      var tagMsg = '';
      var hasWarning = false;
      if (result.data && result.data.warning) {
        tagMsg = '，但' + result.data.warning;
        hasWarning = true;
      }
      if (targetAudienceId && linksOk) {
        var linkResult = await apiCall({
          action:      'setAudienceTagLinks',
          audience_id: targetAudienceId,
          tag_ids:     selectedTagIds
        });
        if (!linkResult.success) {
          tagMsg += '，但標籤連結儲存失敗：' + (linkResult.message || '');
          hasWarning = true;
        } else if (linkResult.data) {
          if (linkResult.data.pushed > 0) tagMsg += '，已推播 ' + linkResult.data.pushed + ' 人加入受眾';
          if (linkResult.data.warning) {
            tagMsg += '，但' + linkResult.data.warning;
            hasWarning = true;
          }
        }
      } else if (targetAudienceId && !linksOk) {
        tagMsg += '（標籤連結未變更）';
        hasWarning = true;
      }
      var wasEdit = (audienceEditIndex !== null);
      closeCreateModal();
      showToast(
        (wasEdit
          ? '更新成功'
          : (result.data && result.data.message ? result.data.message : '受眾建立成功')) + tagMsg + (hasWarning ? '' : '，' + CONFIG.LINE_EFFECT_HINT),
        hasWarning ? 'error' : 'success'
      );
      loadAudience(true);
    } else {
      showToast(result.message, 'error');
    }
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

function openImportModal(audienceId, name) {
  currentAudienceId = audienceId;
  document.getElementById('importModalTitle').textContent = '受眾：' + name;
  document.getElementById('importUids').value = '';
  openModal('importModal');
}

function closeImportModal() {
  closeModal('importModal');
  document.getElementById('importUids').value = '';
  currentAudienceId = null;
}

async function doImportAudience() {
  var raw  = document.getElementById('importUids').value.trim();
  var uids = raw.split('\n').map(function(u) { return u.trim(); }).filter(Boolean);
  if (uids.length === 0) { showToast('請填入至少一筆 UID', 'error'); return; }
  var result = await apiCall({
    action:      'importAudience',
    audience_id: currentAudienceId,
    uids:        uids
  });
  if (result.success) {
    closeImportModal();
    var importWarning = (result.data && result.data.warning) || '';
    showToast(((result.data && result.data.message) || '匯入完成') + (importWarning ? '，但' + importWarning : ''),
      importWarning ? 'error' : 'success');
    loadAudience(true);
  } else {
    showToast(result.message, 'error');
  }
}

async function syncCount(audienceId, index) {
  showToast('同步中...');
  var result = await apiCall({ action: 'syncAudienceCount', audience_id: audienceId });
  if (result.success) {
    showToast('人數已更新：' + result.data.count + ' 人', 'success');
    loadAudience(true);
  } else {
    showToast(result.message, 'error');
  }
}

async function doDeleteAudience(audienceId, index) {
  await confirmAndRun('確定要刪除這個受眾嗎？此操作無法復原。', async function() {
    var result = await apiCall({
      action:      'deleteAudience',
      audience_id: audienceId,
      index:       index
    });
    if (result.success) {
      showToast(((result.data && result.data.message) ? result.data.message : '受眾已刪除') + '，' + CONFIG.LINE_EFFECT_HINT, 'success');
      loadAudience(true);
    } else {
      showToast(result.message, 'error');
    }
  });
}

async function openMembersModal(audienceId, name) {
  document.getElementById('membersModalTitle').textContent = '受眾：' + name;
  document.getElementById('membersListWrap').innerHTML = '<div class="loading">載入中...</div>';
  openModal('membersModal');
  var result = await apiCall({ action: 'getAudienceMembers', audience_id: audienceId });
  var wrap = document.getElementById('membersListWrap');
  if (!result.success) {
    wrap.innerHTML = '<p class="empty">載入失敗：' + escHtml(result.message) + '</p>';
    return;
  }
  if (result.data.length === 0) {
    wrap.innerHTML = '<p class="empty">此受眾目前沒有成員</p>';
    return;
  }
  var rows = result.data.map(function(m) {
    return '<tr>' +
      '<td>' + escHtml(m.display_name) + '</td>' +
      '<td class="uid-cell">' + escHtml(m.user_id) + '</td>' +
    '</tr>';
  }).join('');
  wrap.innerHTML =
    '<table>' +
      '<thead><tr><th>顯示名稱</th><th>UserID</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table>';
}

function closeMembersModal() {
  closeModal('membersModal');
}
