// js/pages/richmenu.js
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / confirmAndRun / openModal/closeModal
// ⚠️ 架構調整（2026-07）：縮圖不再用 image_url 靜態網址（原本來自 Drive）。
//    後端 RichMenuSettings 的第 4 欄已正名為 has_image（布林旗標，是否已上傳）。
//    縮圖改為 render 完成後呼叫 loadThumbnails()，逐一向後端要 Base64 圖片資料，
//    組成 data URI 塞進對應 <img>。
// ⚠️ 2026-11-22 第 5g-3 批：
//   ① 拆成 _buildRichMenuShell（外框與 Modal 只建一次）＋ _renderRichMenuTable（表格依搜尋重畫），
//      新增搜尋（名稱／選單欄文字／版型）；操作後 loadRichMenu(true) 保留搜尋字
//   ② 縮圖快取 _rmThumbCache（搜尋重畫時不重抓），以 _rmThumbGen 避免舊請求寫入新快取；
//      縮圖改背景讀取（silent，不顯示遮罩）
//   ③ 清單新增「建立時間」欄（RichMenuSettings S 欄；編輯＝重建，時間會更新）
//   ④ FE-C：載入失敗訊息改用 .empty 樣式
// ⚠️ 2026-12-23 第 5g-5d 批：標題改用 buildPageHeader＋ⓘ；工具列改用 toolbar-row／toolbar-search／toolbar-count
// ⚠️ 2026-12-30 第 4 批：W57 編輯後顯示「待上傳圖片」，切換沒做完時顯示「完成切換」；W62「不設定」＝按了沒反應；
//    W75 上傳視窗每次開啟都清空檔案、刪除預設選單特別提醒、tel:／line:// 按鈕編輯後保持「開啟網址」、選單欄文字上限 14 字
// ⚠️ 2026-12-31 W85：編輯文字、按鈕時沿用原圖片；已有圖片的選單可直接「更換圖片」
// ⚠️ 2026-12-31 W89：編輯或換圖後，受眾好友會自動換成新選單；LINE 處理期間清單顯示「好友端更新中」

// 各版型的按鈕數（與 RichMenuService.gs 的 RICH_MENU_BUTTONS 成對）
var RM_BUTTON_COUNT = { large_6: 6, large_3: 3, small_3: 3, small_2: 2, small_left: 2, small_1: 1 };
var RM_URI_PATTERN  = /^(https?:\/\/|line:\/\/|tel:)/i;

var _rmAll           = [];
var _rmSearchKeyword = '';
var _rmThumbCache    = {};  // rich_menu_id → data URI（'loading'＝讀取中）；每次 loadRichMenu 清空
var _rmThumbGen      = 0;   // 每次 loadRichMenu 加 1；舊的縮圖請求回來時若世代不同就丟棄

async function loadRichMenu(preserveView) {
  if (!preserveView) setContent('<div class="loading">載入中...</div>');

  var result = await apiCall({ action: "getRichMenuList" });

  if (!result.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(result.message || '') + '</div>');
    return;
  }

  _rmAll = result.data || [];
  _rmThumbCache = {};
  _rmThumbGen++;
  if (!preserveView) _rmSearchKeyword = '';

  setContent(_buildRichMenuShell());
  document.getElementById('rmSearch').value = _rmSearchKeyword;
  _renderRichMenuTable();
  updateButtonFields();
}

function _buildRichMenuShell() {
  return '' +
    buildPageHeader('richmenu',
      '・建立選單後，要按「上傳圖片」才能使用。<br>' +
      '・編輯文字或按鈕時，圖片會沿用原本的，不用重傳；要換圖請按「更換圖片」。<br>' +
      '・大版型（large）和小版型（small）互換時尺寸不同，需要重新上傳圖片；上傳前好友看到的仍是舊選單。<br>' +
      '・受眾專用的選單編輯或換圖後，好友會自動換成新選單，可能需要幾分鐘；短時間內多次修改時，最慢一天內完成。更新完成前，好友看到的是舊選單。<br>' +
      '・「設為預設」後，所有好友都會看到這個選單；受眾可以在「受眾管理」另外指定選單。<br>' +
      '・按鈕動作可選「傳送文字」或「開啟網址」，網址要填完整（https:// 開頭，也可用 tel: 或 line://）；選「不設定」時，好友按了沒有反應。<br>' +
      '・受眾正在使用的選單不能刪除。') +
    '<div class="card">' +
      '<div class="toolbar toolbar-row">' +
        '<button class="btn btn-primary" onclick="openRmCreateModal()">＋ 建立圖文選單</button>' +
        '<input type="text" id="rmSearch" class="toolbar-search" placeholder="搜尋名稱或選單欄文字..." oninput="filterRichMenu()">' +
        '<span id="rmTotalHint" class="toolbar-count"></span>' +
      '</div>' +
      '<table>' +
        '<thead><tr>' +
          '<th>預覽</th>' +
          '<th>名稱</th>' +
          '<th>版型</th>' +
          '<th>選單文字</th>' +
          '<th>預設</th>' +
          '<th>建立時間</th>' +
          '<th>操作</th>' +
        '</tr></thead>' +
        '<tbody id="rmTableBody"></tbody>' +
      '</table>' +
    '</div>' +
    _buildRmCreateModal() +
    _buildUploadModal();
}

function filterRichMenu() {
  _rmSearchKeyword = document.getElementById('rmSearch').value || '';
  _renderRichMenuTable();
}

function _renderRichMenuTable() {
  var tbody = document.getElementById('rmTableBody');
  var hint  = document.getElementById('rmTotalHint');
  if (!tbody) return;

  var keyword = _rmSearchKeyword.trim().toLowerCase();
  var list = !keyword ? _rmAll : _rmAll.filter(function(row) {
    return (String(row.name || '') + ' ' + String(row.display_text || '') + ' ' + String(row.layout || ''))
      .toLowerCase().indexOf(keyword) !== -1;
  });
  if (hint) hint.textContent = '共 ' + list.length + ' 筆';

  var rows = list.map(function(row) {
    var isDefault = row.is_default === "是"
      ? '<span class="tag tag-active">預設</span>'
      : row.pending_default
      ? '<span style="color:#e67e22;font-size:12px">上傳圖片後<br>恢復預設</span>'
      : '<button class="btn btn-sync" onclick="setDefault(\'' +
          escHtml(row.rich_menu_id) + '\')">設為預設</button>';

    // has_image 為 true 時先放預留位置（灰底、無 src），
    // 實際圖片由 loadThumbnails() 非同步取得（或從快取）後才填入
    var thumbnail = row.has_image
      ? '<img id="rmThumb_' + row.index + '" data-rich-menu-id="' + escHtml(row.rich_menu_id) +
          '" style="width:80px;height:30px;object-fit:cover;border-radius:4px;background:#f2f2f2">'
      : row.pending
      ? '<span style="color:#e67e22;font-size:12px">待上傳圖片<br>（好友看到的是舊選單）</span>'
      : '<span style="color:#aaa;font-size:12px">未上傳</span>';

    var updating = row.updating
      ? '<br><span style="color:#e67e22;font-size:12px">好友端更新中</span>'
      : '';

    var uploadBtn = row.has_image && row.pending
      ? '<button class="btn btn-primary" onclick="finishRichMenuSwitch(\'' + escHtml(row.rich_menu_id) + '\')">完成切換</button> '
      : row.has_image
      ? '<button class="btn btn-sync" onclick="openUploadModal(\'' + escHtml(row.rich_menu_id) + '\')">更換圖片</button> '
      : '<button class="btn btn-primary" onclick="openUploadModal(\'' + escHtml(row.rich_menu_id) + '\')">上傳圖片</button> ';

    return '<tr>' +
      '<td>' + thumbnail + '</td>' +
      '<td>' + escHtml(row.name) + updating + '</td>' +
      '<td>' + escHtml(row.layout) + '</td>' +
      '<td>' + escHtml(row.display_text) + '</td>' +
      '<td>' + isDefault + '</td>' +
      '<td style="font-size:12px;color:#888;white-space:nowrap;">' + escHtml(formatDateTimeText(row.created_at)) + '</td>' +
      '<td>' +
        '<button class="btn btn-edit" ' +
          'onclick="editRichMenu(\'' +
          escJsStr(encodeURIComponent(JSON.stringify(row))) + '\')">編輯</button> ' +
        uploadBtn +
        '<button class="btn btn-danger" ' +
          'onclick="deleteRichMenu(\'' + escHtml(row.rich_menu_id) + '\')">刪除</button>' +
      '</td>' +
    '</tr>';
  }).join("");

  tbody.innerHTML = rows ||
    '<tr><td colspan="7" class="empty">' + (_rmAll.length === 0 ? '尚無圖文選單' : '沒有符合的圖文選單') + '</td></tr>';

  loadThumbnails();
}

// ==========================================
// 縮圖載入（Base64，取代原本的 image_url 靜態連結）
// ==========================================
// 逐一向後端取得已上傳圖片的圖文選單縮圖，失敗時保留灰底空白即可，
// 不特別顯示錯誤訊息，避免干擾列表整體可讀性（單一縮圖失敗不影響其他列）。
// 2026-11-22：有快取直接用；讀取中不重複發請求；回來後更新畫面上所有同 ID 的縮圖
function loadThumbnails() {
  var gen  = _rmThumbGen;
  var imgs = document.querySelectorAll('img[data-rich-menu-id]');
  imgs.forEach(function(img) {
    var richMenuId = img.getAttribute('data-rich-menu-id');
    var cached = _rmThumbCache[richMenuId];
    if (cached === 'loading') return;
    if (cached) { img.src = cached; return; }
    _rmThumbCache[richMenuId] = 'loading';
    apiCall({ action: "getRichMenuImageData", rich_menu_id: richMenuId }, { silent: true }).then(function(result) {
      if (gen !== _rmThumbGen) return;  // 期間已重新載入清單（可能剛上傳新圖），丟棄舊結果
      if (!result.success) { delete _rmThumbCache[richMenuId]; return; }
      var uri = 'data:' + result.data.mime_type + ';base64,' + result.data.data;
      _rmThumbCache[richMenuId] = uri;
      document.querySelectorAll('img[data-rich-menu-id]').forEach(function(el) {
        if (el.getAttribute('data-rich-menu-id') === richMenuId) el.src = uri;
      });
    });
  });
}

// ==========================================
// Modal HTML（預先建立於骨架中，預設隱藏）
// ==========================================
function _buildRmCreateModal() {
  return (
    '<div class="modal-overlay" id="rmCreateModal">' +
      '<div class="modal" style="width:620px;max-height:85vh;overflow-y:auto">' +
        '<h3 id="rmModalTitle">建立圖文選單</h3>' +

        '<div class="form-group">' +
          '<label>名稱（內部識別用）</label>' +
          '<input type="text" id="rmName" placeholder="例如：主選單">' +
        '</div>' +

        '<div class="form-group">' +
          '<label>選單欄文字（最多 14 字）</label>' +
          '<input type="text" id="rmDisplayText" maxlength="14" placeholder="例如：開啟選單" value="開啟選單">' +
        '</div>' +

        '<div class="form-group">' +
          '<label>版型</label>' +
          '<select id="rmLayout" onchange="updateButtonFields()">' +
            '<option value="large_6">large_6（6格，2500×1686）</option>' +
            '<option value="large_3">large_3（3格高版，2500×1686）</option>' +
            '<option value="small_3">small_3（3格，2500×843）</option>' +
            '<option value="small_2">small_2（左右兩格，2500×843）</option>' +
            '<option value="small_left">small_left（左大右小，2500×843）</option>' +
            '<option value="small_1">small_1（單一按鈕，2500×843）</option>' +
          '</select>' +
        '</div>' +

        '<div id="buttonFields"></div>' +

        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeModal(\'rmCreateModal\')">取消</button>' +
          '<button class="btn btn-primary" onclick="saveRichMenu()">儲存</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

function _buildUploadModal() {
  return (
    '<div class="modal-overlay" id="rmUploadModal">' +
      '<div class="modal">' +
        '<h3>上傳圖文選單圖片</h3>' +
        '<p style="color:#888;font-size:13px;margin-bottom:16px">' +
          '圖片規格：JPG 或 PNG，large 版型需 2500×1686px，small 版型需 2500×843px，1MB 以下' +
        '</p>' +
        '<div class="form-group">' +
          '<label>選擇圖片</label>' +
          '<input type="file" id="rmImageFile" accept="image/jpeg,image/png">' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeUploadModal()">取消</button>' +
          '<button class="btn btn-primary" onclick="uploadImage()">上傳</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

// ==========================================
// 按鈕欄位動態產生
// ==========================================
function updateButtonFields() {
  var layout = document.getElementById("rmLayout");
  if (!layout) return;

  var count = RM_BUTTON_COUNT[layout.value] || 6;

  var html = "";
  for (var i = 1; i <= count; i++) {
    html +=
      '<div style="border:1px solid #eee;border-radius:8px;padding:12px;margin-bottom:8px">' +
        '<div style="font-weight:600;margin-bottom:8px;color:#555">按鈕 ' + i + '</div>' +
        '<div class="form-group">' +
          '<label>標籤文字</label>' +
          '<input type="text" id="btn' + i + '_label" placeholder="顯示在按鈕上的文字">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>動作類型</label>' +
          '<select id="btn' + i + '_type" onchange="toggleActionInput(' + i + ')">' +
            '<option value="message">傳送文字（message）</option>' +
            '<option value="uri">開啟網址（uri）</option>' +
            '<option value="none">不設定（按了沒反應）</option>' +
          '</select>' +
        '</div>' +
        '<div class="form-group" id="btn' + i + '_action_wrap">' +
          '<label id="btn' + i + '_action_label">傳送文字內容</label>' +
          '<input type="text" id="btn' + i + '_action" placeholder="按下後傳送的文字">' +
        '</div>' +
      '</div>';
  }

  document.getElementById("buttonFields").innerHTML = html;
}

function toggleActionInput(i) {
  var type  = document.getElementById("btn" + i + "_type").value;
  var wrap  = document.getElementById("btn" + i + "_action_wrap");
  var label = document.getElementById("btn" + i + "_action_label");
  var input = document.getElementById("btn" + i + "_action");

  if (type === "none") {
    wrap.style.display = "none";
  } else if (type === "uri") {
    wrap.style.display = "block";
    label.textContent  = "網址";
    input.placeholder  = "https://example.com";
  } else {
    wrap.style.display = "block";
    label.textContent  = "傳送文字內容";
    input.placeholder  = "按下後傳送的文字";
  }
}

// ==========================================
// 建立 / 編輯
// ==========================================
var rmEditId = null; // null＝新增

function openRmCreateModal() {
  rmEditId = null;
  document.getElementById("rmModalTitle").textContent = "建立圖文選單";
  document.getElementById("rmName").value        = "";
  document.getElementById("rmDisplayText").value = "開啟選單";
  document.getElementById("rmLayout").value      = "large_6";
  openModal('rmCreateModal');
  updateButtonFields();
}

function editRichMenu(rowJson) {
  var row = JSON.parse(decodeURIComponent(rowJson));

  rmEditId = row.rich_menu_id;

  document.getElementById("rmModalTitle").textContent = "編輯圖文選單";
  document.getElementById("rmName").value        = row.name;
  document.getElementById("rmDisplayText").value = row.display_text;
  document.getElementById("rmLayout").value      = row.layout;
  openModal('rmCreateModal');

  updateButtonFields();

  var count = RM_BUTTON_COUNT[row.layout] || 6;

  for (var i = 1; i <= count; i++) {
    var label  = row["btn" + i + "_label"]  || "";
    // 舊資料：有標籤、沒內容的按鈕，好友按了送出的是標籤文字，帶入後維持同樣行為
    var action = row["btn" + i + "_action"] || label;

    document.getElementById("btn" + i + "_label").value  = label;
    document.getElementById("btn" + i + "_action").value = action;

    var type = "message";
    if (!action || action === "") {
      type = "none";
    } else if (RM_URI_PATTERN.test(action)) {
      type = "uri";
    }

    document.getElementById("btn" + i + "_type").value = type;
    toggleActionInput(i);
  }
}

// 主要動作成功、附屬步驟失敗時，後端以 data.warning 說明，用錯誤色顯示
function _showRmResult(result, defaultMessage) {
  var warning = result.data && result.data.warning;
  if (warning) showToast(warning, "error");
  else showToast(result.message || defaultMessage);
}

async function saveRichMenu() {
  var name        = document.getElementById("rmName").value.trim();
  var displayText = document.getElementById("rmDisplayText").value.trim();
  var layout      = document.getElementById("rmLayout").value;

  if (!name) {
    showToast("請填入名稱", "error");
    return;
  }

  var count = RM_BUTTON_COUNT[layout] || 6;

  var payload = {
    name:         name,
    display_text: displayText,
    layout:       layout
  };
  var usable = 0;

  for (var i = 1; i <= count; i++) {
    var typeEl   = document.getElementById("btn" + i + "_type");
    var labelEl  = document.getElementById("btn" + i + "_label");
    var actionEl = document.getElementById("btn" + i + "_action");

    var btnType   = typeEl   ? typeEl.value          : "message";
    var btnLabel  = labelEl  ? labelEl.value.trim()  : "";
    var btnAction = actionEl ? actionEl.value.trim() : "";

    if (btnType !== "none" && !btnAction) {
      showToast("請填寫按鈕 " + i + " 的內容，不需要時請選「不設定」", "error");
      return;
    }
    if (btnType === "uri" && !RM_URI_PATTERN.test(btnAction)) {
      showToast("按鈕 " + i + " 的網址要以 https://、line:// 或 tel: 開頭", "error");
      return;
    }
    if (btnType !== "none") usable++;

    payload["btn" + i + "_label"]  = btnLabel;
    payload["btn" + i + "_action"] = btnType === "none" ? "" : btnAction;
    payload["btn" + i + "_type"]   = btnType;
  }

  if (usable === 0) {
    showToast("至少要設定一個按鈕", "error");
    return;
  }

  if (rmEditId !== null) {
    payload.action       = "updateRichMenu";
    payload.rich_menu_id = rmEditId;
  } else {
    payload.action = "createRichMenu";
  }

  var result = await apiCall(payload);

  if (result.success) {
    closeModal('rmCreateModal');
    _showRmResult(result, rmEditId !== null ? "更新成功" : "建立成功，請上傳圖片");
    loadRichMenu(true);
  } else {
    showToast(result.message, "error");
  }
}

// ==========================================
// 上傳圖片
// ==========================================
var currentRichMenuId = null;

function openUploadModal(richMenuId) {
  currentRichMenuId = richMenuId;
  document.getElementById("rmImageFile").value = ""; // 避免沿用上次選的圖
  openModal('rmUploadModal');
}

function closeUploadModal() {
  closeModal('rmUploadModal');
  document.getElementById("rmImageFile").value = "";
  currentRichMenuId = null;
}

// 圖片已上傳、但切換沒做完時，請後端接著做完
async function finishRichMenuSwitch(richMenuId) {
  var result = await apiCall({ action: "uploadRichMenuImage", rich_menu_id: richMenuId });
  if (result.success) _showRmResult(result, "已切換到新選單");
  else showToast(result.message, "error");
  loadRichMenu(true);
}

async function uploadImage() {
  var fileInput = document.getElementById("rmImageFile");
  var file      = fileInput.files[0];

  if (!file) {
    showToast("請選擇圖片", "error");
    return;
  }

  if (file.size > 1024 * 1024) {
    showToast("圖片大小超過 1MB", "error");
    return;
  }

  showToast("上傳中...");

  var reader = new FileReader();
  reader.onload = async function(e) {
    var base64 = e.target.result.split(",")[1];

    var result = await apiCall({
      action:       "uploadRichMenuImage",
      rich_menu_id: currentRichMenuId,
      image_data:   base64,
      mime_type:    file.type
    });

    if (result.success) {
      closeUploadModal();
      _showRmResult(result, "圖片上傳成功");
      loadRichMenu(true);
    } else {
      showToast(result.message, "error");
    }
  };

  reader.readAsDataURL(file);
}

// ==========================================
// 設為預設
// ==========================================
async function setDefault(richMenuId) {
  await confirmAndRun("確定要將此圖文選單設為所有用戶的預設嗎？", async function() {
    var result = await apiCall({
      action:       "setDefaultRichMenu",
      rich_menu_id: richMenuId
    });

    if (result.success) {
      _showRmResult(result, "已設為預設圖文選單");
      loadRichMenu(true);
    } else {
      showToast(result.message, "error");
    }
  });
}

// ==========================================
// 刪除
// ==========================================
async function deleteRichMenu(richMenuId) {
  var row = _rmAll.filter(function(r) { return r.rich_menu_id === richMenuId; })[0] || {};
  var ask = (row.is_default === "是" || row.pending_default)
    ? "這是目前的預設選單，刪除後好友會看不到圖文選單。確定要刪除嗎？"
    : row.pending
    ? "刪除後，好友目前看到的舊選單也會一起消失。確定要刪除嗎？"
    : "確定要刪除此圖文選單嗎？";
  await confirmAndRun(ask, async function() {
    var result = await apiCall({
      action:       "deleteRichMenu",
      rich_menu_id: richMenuId
    });

    if (result.success) {
      showToast("已刪除");
      loadRichMenu(true);
    } else {
      showToast(result.message, "error");
    }
  });
}
