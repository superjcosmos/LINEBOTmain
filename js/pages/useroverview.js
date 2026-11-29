// ============================================================
// js/pages/useroverview.js
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / confirmAndRun / renderPager
// ⚠️ 本次新增：「新增標籤」Modal 的選擇標籤改為搜尋+可點選清單（原本是原生<select>），
//    搜尋過濾比照移植指南前端注意事項，用display:none/block不重新渲染
// ⚠️ 2026-08-05 修正：filterUo/filterUoTagOptions 對 display_name、tags、tag_name
//    加上 String() 型別防呆，避免資料非字串型別（數字/物件）時 .toLowerCase() 噴錯
// ⚠️ 2026-08-25 修正（自動貼標問題排查清單v3第8項比對）：filterUo() 原本只比對
//    display_name／tags，沒有把 user_id（UID）列入搜尋範圍，導致拿UID（例如從
//    UserLog/ErrorLog複製出來）在這個頁面搜尋會查不到、看起來像資料不存在，容易
//    誤判成bug。已加入UID比對，搜尋框placeholder同步更新告知使用者可搜UID。
// ⚠️ 2026-08-25 修正（自動貼標問題排查清單第5項比對）：原本 loadUserOverview()
//    每次呼叫都固定重置 _uoPage=1 且清空搜尋關鍵字，而貼標籤/移除標籤/編輯備註
//    成功後也是呼叫同一支函式重整畫面，導致這些操作後會連帶跳回第1頁、搜尋條件也
//    被清空——跟loyalty.js是同一種模式。已改為：只有「首次進入頁面」才重置搜尋與
//    頁碼；操作成功後改呼叫 loadUserOverview(true) 保留目前搜尋關鍵字與頁碼，並在
//    篩選後的筆數變少導致頁碼超出範圍時自動修正，避免停在空白頁面。
// ⚠️ 2026-11-29（健檢 5g-4）：
//    - FE-C：標籤清單讀取失敗時不再當成「沒有可用標籤」，改為提示並記在 _uoTagLoadError
//    - 移除標籤改用完整清單 _uoTagAll 找 tag_id（原本只找啟用中標籤，已停用的標籤移除不掉；
//      後端 removeUserTag 不檢查標籤狀態）。貼標籤視窗仍只列啟用中標籤（_uoTagList）
//    - 「最後互動」改用 formatDateTimeText
// ============================================================
var _uoAll      = [];
var _uoFiltered = [];
var _uoPage     = 1;
var _uoPageSize = 20;
var _uoTagList  = [];      // 啟用中標籤（貼標籤視窗用）
var _uoTagAll   = [];      // 全部標籤含停用（移除標籤時以名稱找 ID 用）
var _uoTagLoadError = '';  // 標籤清單讀取失敗訊息；空字串代表成功
var _uoSearchKeyword = '';
var _uoCurrentUserId = null;
var _uoCurrentUserName = null;
var _uoSelectedTagId = null;

async function loadUserOverview(preserveView) {
  setContent('<div class="loading">載入中...</div>');
  var results = await Promise.all([
    apiCall({ action: 'getUserOverview' }),
    apiCall({ action: 'getTagList' })
  ]);
  var userResult = results[0];
  var tagResult  = results[1];
  if (!userResult.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(userResult.message) + '</div>');
    return;
  }
  if (tagResult.success) {
    _uoTagLoadError = '';
    _uoTagAll = tagResult.data || [];
  } else {
    _uoTagLoadError = tagResult.message || '標籤清單載入失敗';
    _uoTagAll = [];
    showToast('標籤清單載入失敗：' + _uoTagLoadError, 'error');
  }
  _uoTagList = _uoTagAll.filter(function(t) {
    return t.status === 'active';
  });
  _uoAll = userResult.data || [];
  if (!preserveView) {
    _uoSearchKeyword = '';
    _uoPage = 1;
  }
  _applyUoFilter();
  setContent(_buildUoShell());
  document.getElementById('uoSearch').value = _uoSearchKeyword;
  _clampUoPage();
  _renderUoTable();
  _renderUoPager();
}

function _applyUoFilter() {
  var keyword = _uoSearchKeyword.trim().toLowerCase();
  if (!keyword) {
    _uoFiltered = _uoAll.slice();
  } else {
    _uoFiltered = _uoAll.filter(function(row) {
      var nameMatch = String(row.display_name || '').toLowerCase().includes(keyword);
      var uidMatch  = String(row.user_id || '').toLowerCase().includes(keyword);
      var tagMatch  = (row.tags || []).some(function(t) {
        return String(t || '').toLowerCase().includes(keyword);
      });
      return nameMatch || uidMatch || tagMatch;
    });
  }
}

function _clampUoPage() {
  var totalPages = Math.max(1, Math.ceil(_uoFiltered.length / _uoPageSize));
  if (_uoPage > totalPages) _uoPage = totalPages;
  if (_uoPage < 1) _uoPage = 1;
}

function _buildUoShell() {
  return '' +
    '<h2 class="page-title">用戶總覽</h2>' +
    '<div class="card">' +
      '<div class="toolbar" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">' +
        '<input type="text" id="uoSearch"' +
          ' placeholder="搜尋顯示名稱、UID或標籤..."' +
          ' oninput="filterUo()"' +
          ' style="flex:1;min-width:180px;max-width:320px;' +
                  'padding:8px 12px;border:1.5px solid #e0e0e0;' +
                  'border-radius:8px;font-size:14px;outline:none;">' +
        '<span id="uoTotalHint" style="color:#888;font-size:13px;white-space:nowrap;"></span>' +
      '</div>' +
      '<div id="uoTableWrap"></div>' +
      '<div id="uoPager" style="display:flex;justify-content:center;' +
           'gap:6px;margin-top:16px;flex-wrap:wrap;"></div>' +
    '</div>' +
    '<div class="modal-overlay" id="uoAddTagModal">' +
      '<div class="modal">' +
        '<h3>新增標籤</h3>' +
        '<p id="uoAddTagUserHint" style="color:#888;font-size:13px;margin-bottom:12px;"></p>' +
        '<div class="form-group">' +
          '<label>選擇標籤</label>' +
          '<input type="text" id="uoTagSearchInModal" placeholder="搜尋標籤..."' +
            ' oninput="filterUoTagOptions()"' +
            ' style="width:100%;padding:8px 10px;border:1.5px solid #e0e0e0;' +
                    'border-radius:8px;font-size:14px;margin-bottom:8px;box-sizing:border-box;outline:none;">' +
          '<div id="uoTagOptionList" style="max-height:180px;overflow-y:auto;' +
               'border:1px solid #e0e0e0;border-radius:8px;padding:4px;"></div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeUoAddTagModal()">取消</button>' +
          '<button class="btn btn-primary" onclick="doAddUserTag()">新增</button>' +
        '</div>' +
