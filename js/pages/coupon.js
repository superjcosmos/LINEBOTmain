// js/pages/coupon.js
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / confirmAndRun / openModal / closeModal / renderPager
// ⚠️ redemption_mode 這次固定送 'self_liff'（關鍵字核銷），表單不開放選擇，
//    因為 'code_verify'（序號核銷）尚未實作對應核銷邏輯，避免客戶建立出
//    看似可用、實際上不會被核銷的優惠券。待 Phase 3 實作後再開放此欄位。
// ⚠️ 已發放過的券（issued_count>0）隱藏刪除按鈕，比照 tag.js 的
//    使用人數>0隱藏刪除按鈕邏輯，後端仍保留同樣檢查作為最終防線
// ⚠️ 2026-08-27 修正（自動貼標問題排查清單第5項）：loadCoupon() 原本每次被
//   任何操作（啟用/停用/刪除/儲存）呼叫後都會無條件重置頁碼跟清空搜尋框，
//   跟useroverview.js修過的同一根因。改為 loadCoupon(preserveView) 只有
//   真正切換到本頁（非preserveView）才重置，操作後的刷新一律保留目前頁碼與搜尋字。
// ⚠️ 2026-09-03 修正：_buildCouponShell() 兩個 toolbar 區塊內容錯置的 bug：
//   1. 第一張卡片（優惠券列表）誤用了序號池的 id/函式（couponPoolSearch /
//      filterCouponPool / couponPoolToggleDisabledBtn），且與第二張卡片
//      重複 id="couponPoolSearch"，導致 loadCoupon() 對不存在的
//      #couponSearch 賦值而丟出例外、整頁載入失敗，序號池表格的搜尋框
//      也因 id 重複而抓錯元素。已改回正確的 couponSearch / filterCoupon /
//      couponToggleDisabledBtn，並補回 couponTotalHint。
//   2. 第二張卡片（序號池活動）殘留一段未包在標籤內的重複 style 文字＋
//      多一個 </div>，導致頁面出現亂碼文字、版面跑掉。已清除。
// ⚠️ 2026-09-13 新增：一般折扣券「發放給客戶」機制——
//   ①觸發關鍵字自助領取（couponTriggerKeyword欄位，對應後端CS_TRIGGER_KEYWORD）
//   ②後台推播發券（推播發券按鈕＋couponPushModal，支援選受眾與手動貼UserID清單）
// ⚠️ 2026-11-15 第 5a 批：Modal 的「類別」欄位隱藏，類別由新增／編輯按鈕決定
//    （couponType 下拉仍保留供程式判斷，不可刪除 pool 選項）
// ⚠️ 2026-09-13 修正：兩個 toolbar 都缺少「+新增」按鈕（推測是09-03修
//   toolbar錯置bug時連帶漏掉，屬於既有問題不是這次新增功能造成），已補上。
//   openCreateCouponModal() 加一個可選參數 defaultType，讓從「序號池活動」
//   toolbar點新增時，Modal直接預設在序號池分頁。
// ⚠️ 2026-10-04 權限拆分（商業待辦3.7）：一般折扣券＝coupon（Advanced起），
//   序號池＝coupon_serial（Enterprise限定）。無coupon_serial時整張序號池卡片
//   不渲染、類別下拉拿掉「序號池」、不呼叫getCouponPoolList。
//   ⚠️ 序號池相關的getElementById/render呼叫必須包在_couponCanUsePool判斷內，
//   否則元素不存在會丟例外、整頁載入失敗（同09-03那類bug）
// ⚠️ 2026-11-14 第 4e 批：F69 核銷貼標下拉改用 buildTagSelectOptions（已停用的既有設定不會被清掉）；
//    頁面標題下方顯示系統固定關鍵字（CONFIG.SYSTEM_KEYWORDS）
// ⚠️ 2026-12-23 第 5g-5d 批：標題改用 buildPageHeader＋ⓘ（刪除 toggleCouponInfoTip、_closeCouponInfoTipOnOutsideClick、_couponInfoTipTimer）；工具列改用共用 class；系統固定關鍵字灰字保留
// ⚠️ 2026-12-30 API 寫入安全（第 1 批）：序號池新增「發放方式」（關鍵字領取／後台推播，二選一），
//    以有沒有觸發關鍵字判斷；關鍵字領取的活動推播按鈕鎖住；推播中途停止時以紅色提示顯示進度
// ⚠️ 2026-12-31 前端小批：儲存、啟用成功後提示生效時間（CONFIG.LINE_EFFECT_HINT）；
//    停用不加（後端立即停止發放），序號池「後台推播」不加（沒有觸發關鍵字）
// ============================================================
var _couponAll           = [];
var _couponFiltered      = [];
var _couponPage          = 1;
var _couponPageSize      = 20;
var _couponSearchKeyword = '';
var couponEditId         = null;
var _couponTagList = []; // 新增：核銷自動貼標籤下拉選單資料
var _couponPoolAll            = [];
var _couponPoolFiltered       = [];
var _couponPoolPage           = 1;
var _couponPoolPageSize       = 20;
var _couponPoolSearch         = '';
var _audienceListForPool      = []; // 推播Modal的受眾下拉選單資料
var couponPoolEditId          = null;
var _couponPoolUploadTargetId = null;
var _couponPoolPushTargetId   = null;
var _couponPushTargetId       = null; // 2026-09-13新增：一般折扣券推播發券目標
var _couponShowDisabled     = false;
var _couponPoolShowDisabled = false;
var _couponCanUsePool       = false; // 2026-10-04：是否有序號池權限（coupon_serial）
var _couponPoolLoadError    = '';    // 2026-11-22 FE-C：序號池清單載入失敗的訊息（空白＝正常）


async function loadCoupon(preserveView) {
  if (!preserveView) setContent('<div class="loading">載入中...</div>');
  var result = await apiCall({ action: 'getCouponList' });
  if (!result.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(result.message) + '</div>');
    return;
  }
  _couponAll = result.data || [];
  _couponCanUsePool = hasFeatureKey('coupon_serial');
  if (_couponCanUsePool) {
    var poolResult = await apiCall({ action: 'getCouponPoolList' });
    _couponPoolAll = poolResult.success ? (poolResult.data || []) : [];
    // 2026-11-22 FE-C：載入失敗時在序號池區塊顯示錯誤，不當成「沒有活動」
    _couponPoolLoadError = poolResult.success ? '' : (poolResult.message || '載入失敗');
  } else {
    _couponPoolAll = [];
    _couponPoolLoadError = '';
  }
  if (!preserveView) {
    _couponSearchKeyword = '';
    _couponPage = 1;
    _couponPoolSearch = '';
    _couponPoolPage = 1;
    _couponShowDisabled = false;
    _couponPoolShowDisabled = false;
    var tagRes = await apiCall({ action: 'getTagList' });
    _couponTagList = tagRes.success ? (tagRes.data || []) : []; // F69：不先過濾，由 buildTagSelectOptions 處理
    var audRes = await apiCall({ action: 'getAudienceList' });
    var audRaw = audRes.success ? (Array.isArray(audRes.data) ? audRes.data : ((audRes.data && audRes.data.list) || [])) : [];
    // 2026-11-22：受眾狀態值為 active／deleted，原本只排除 disabled，會列出已刪除的受眾
    _audienceListForPool = audRaw.filter(function(a) { return a.status !== 'disabled' && a.status !== 'deleted'; });
    if (!tagRes.success || !audRes.success) {
      showToast('標籤或受眾清單載入失敗，核銷貼標與推播對象的選項可能不完整，請重新整理頁面', 'error');
    }
  }
  _applyCouponFilter();
  _applyCouponPoolFilter();
  setContent(_buildCouponShell());
  document.getElementById('couponSearch').value = _couponSearchKeyword;
  _clampCouponPage();
  _renderCouponTable();
  _renderCouponPager();
  _renderCouponToggleBtn();
  if (_couponCanUsePool) {
    document.getElementById('couponPoolSearch').value = _couponPoolSearch;
    _clampCouponPoolPage();
    _renderCouponPoolTable();
    _renderCouponPoolPager();
    _renderCouponPoolToggleBtn();
  }
}


function _applyCouponFilter() {
  var keyword = _couponSearchKeyword.trim().toLowerCase();
  var base = _couponShowDisabled ? _couponAll : _couponAll.filter(function(row) { return row.status === 'active'; });
  _couponFiltered = !keyword ? base.slice() : base.filter(function(row) {
    return (row.name || '').toLowerCase().includes(keyword);
  });
}

function _clampCouponPage() {
  var totalPages = Math.max(1, Math.ceil(_couponFiltered.length / _couponPageSize));
  if (_couponPage > totalPages) _couponPage = totalPages;
  if (_couponPage < 1) _couponPage = 1;
}

function _buildCouponShell() {
  var tagOptions = buildTagSelectOptions(_couponTagList, ''); // F69
  var audienceOptions = '<option value="">請選擇受眾</option>' + _audienceListForPool.map(function(a) {
    return '<option value="' + escHtml(a.audience_id) + '">' + escHtml(a.name || a.keyword || a.audience_id) + '（' + (a.count || 0) + '人）</option>';
  }).join('');
  // 2026-12-23 5g-5d：原浮動提示改為共用 ⓘ（buildPageHeader）；系統固定關鍵字的常駐灰字保留（決定 63）
  var infoHtml =
    '・<b>一般折扣券</b>：好友傳「觸發關鍵字」可自助領取；也可以按「推播發券」發給受眾或指定的 UserID，同一張券每人最多推播 1 張；每次最多發送 200 人，超過時再按一次會接著發。<br>' +
    '・好友在 LINE 優惠券卡片上按「使用」即完成核銷；可設定核銷成功時自動貼標籤。<br>' +
    (_couponCanUsePool
      ? '・<b>序號池</b>：適合已經有自己序號／兌換碼的活動（例如實體贈品兌換碼）。依序發放，已領過的好友不會重複發送，不需要核銷。每個活動只能選一種發放方式：<b>關鍵字領取</b>（好友傳關鍵字自己領）或<b>後台推播</b>（由您發給受眾或指定的 UserID，訊息必須包含 {{序號}}）；兩種都要用時，請建立兩個活動並分開上傳序號。<br>'
      : '') +
    '・已發放過的優惠券' + (_couponCanUsePool ? '或序號池活動' : '') + '不能刪除，可以改為停用；停用的項目預設隱藏，按「顯示已停用」查看。';
  var poolTypeOption = _couponCanUsePool ? '<option value="pool">序號池</option>' : '';
  var poolCardHtml = !_couponCanUsePool ? '' :
    '<div class="card" style="margin-top:20px;">' +
      '<div class="toolbar toolbar-row">' +
        '<h3 style="margin:0;">序號池活動</h3>' +
        '<button class="btn btn-primary" onclick="openCreateCouponModal(\'pool\')">+ 新增序號池活動</button>' +
        '<input type="text" id="couponPoolSearch" class="toolbar-search" placeholder="搜尋活動名稱..." oninput="filterCouponPool()">' +
        '<button class="btn btn-sync" id="couponPoolToggleDisabledBtn" onclick="toggleCouponPoolShowDisabled()" style="display:none;"></button>' +
      '</div>' +
      '<div id="couponPoolTableWrap"></div>' +
      '<div id="couponPoolPager" style="display:flex;justify-content:center;' +
           'gap:6px;margin-top:16px;flex-wrap:wrap;"></div>' +
    '</div>';
  return '' +
    buildPageHeader('coupon', infoHtml) +
    '<p style="font-size:13px;color:#888;margin:-8px 0 16px;line-height:1.6;">' +
      'LINE 好友傳「' + escHtml(CONFIG.SYSTEM_KEYWORDS.couponQuery) + '」可查看自己已領取的優惠券；' +
      '核銷由優惠券卡片上的「使用」按鈕自動完成（會送出「' + escHtml(CONFIG.SYSTEM_KEYWORDS.couponUsePrefix) + ' ＋券號」）。' +
      '這兩個是系統固定關鍵字，不能設為優惠券、序號池或其他功能的觸發關鍵字。' +
    '</p>' +
    '<div class="card">' +
      '<div class="toolbar toolbar-row">' +
        '<h3 style="margin:0;">優惠券列表</h3>' +
        '<button class="btn btn-primary" onclick="openCreateCouponModal(\'discount\')">+ 新增優惠券</button>' +
        '<input type="text" id="couponSearch" class="toolbar-search" placeholder="搜尋優惠券名稱..." oninput="filterCoupon()">' +
        '<button class="btn btn-sync" id="couponToggleDisabledBtn" onclick="toggleCouponShowDisabled()" style="display:none;"></button>' +
        '<span id="couponTotalHint" class="toolbar-count"></span>' +
      '</div>' +
      '<div id="couponTableWrap"></div>' +
      '<div id="couponPager" style="display:flex;justify-content:center;' +
           'gap:6px;margin-top:16px;flex-wrap:wrap;"></div>' +
    '</div>' +
    poolCardHtml +    
    '<div class="modal-overlay" id="couponModal">' +
      '<div class="modal" style="max-height:85vh;overflow-y:auto;">' +
        '<h3 id="couponModalTitle">建立優惠券</h3>' +
        '<div class="form-group" style="display:none;">' +
          '<label>類別</label>' +
          '<select id="couponType" onchange="_toggleCouponTypeFields()">' +
            '<option value="discount">一般折扣券</option>' +
            poolTypeOption +
          '</select>' +
        '</div>' +
        '<div class="form-group">' +
          '<label id="couponNameLabel">優惠券名稱</label>' +
          '<input type="text" id="couponName" placeholder="例如：中秋限定9折券">' +
        '</div>' +
        '<div id="couponDiscountFields">' +
          '<div class="form-group">' +
            '<label>使用說明（選填）</label>' +
            '<textarea id="couponDescription" rows="2" placeholder="使用條件、備註等"></textarea>' +
          '</div>' +
          '<div class="form-group">' +
            '<label>折扣類型</label>' +
            '<select id="couponDiscountType" onchange="_updateDiscountValueLabel()">' +
              '<option value="fixed_amount">固定金額折抵</option>' +
              '<option value="percentage">百分比折扣</option>' +
            '</select>' +
          '</div>' +
          '<div class="form-group">' +
            '<label id="couponDiscountValueLabel">折抵金額</label>' +
            '<input type="number" id="couponDiscountValue" min="1" placeholder="例如：100">' +
          '</div>' +
          '<div class="form-group" style="display:flex;gap:12px;">' +
            '<div style="flex:1;">' +
              '<label>生效日（選填）</label>' +
              '<input type="date" id="couponValidFrom" style="width:100%;box-sizing:border-box;">' +
            '</div>' +
            '<div style="flex:1;">' +
              '<label>結束日（選填）</label>' +
              '<input type="date" id="couponValidUntil" style="width:100%;box-sizing:border-box;">' +
            '</div>' +
          '</div>' +
          '<div class="form-group" style="display:flex;gap:12px;">' +
            '<div style="flex:1;">' +
              '<label>總發放上限（留空＝不限）</label>' +
              '<input type="number" id="couponTotalQuota" min="1" style="width:100%;box-sizing:border-box;">' +
            '</div>' +
            '<div style="flex:1;">' +
              '<label>每人可領張數</label>' +
              '<input type="number" id="couponPerUserLimit" min="1" value="1" style="width:100%;box-sizing:border-box;">' +
            '</div>' +
          '</div>' +
          '<div class="form-group">' +
            '<label>觸發關鍵字（選填，客戶輸入此關鍵字可自動領取這張券）</label>' +
            '<input type="text" id="couponTriggerKeyword" placeholder="例如：領折扣券">' +
          '</div>' +
          '<div class="form-group">' +
            '<label>核銷成功自動貼標籤（選填）</label>' +
            '<select id="couponRedeemTag">' + tagOptions + '</select>' +
          '</div>' +
        '</div>' +
        '<div id="couponPoolFields" style="display:none;">' +
          '<div class="form-group">' +
            '<label>發放方式</label>' +
            '<select id="couponPoolIssueMode" onchange="_toggleCouponPoolIssueMode()">' +
              '<option value="keyword">關鍵字領取（好友傳關鍵字自己領）</option>' +
              '<option value="push">後台推播（由您發送給好友）</option>' +
            '</select>' +
          '</div>' +
          '<div class="form-group" id="couponPoolKeywordGroup">' +
            '<label>觸發關鍵字</label>' +
            '<input type="text" id="couponPoolKeyword" placeholder="例如：兌換好禮">' +
          '</div>' +
          '<div class="form-group" style="display:flex;gap:12px;">' +
            '<div style="flex:1;">' +
              '<label>活動生效日（選填）</label>' +
              '<input type="date" id="couponPoolValidFrom" style="width:100%;box-sizing:border-box;">' +
            '</div>' +
            '<div style="flex:1;">' +
              '<label>活動結束日（選填）</label>' +
              '<input type="date" id="couponPoolValidUntil" style="width:100%;box-sizing:border-box;">' +
            '</div>' +
          '</div>' +
          '<div class="form-group">' +
            '<label>發放上限（選填，留空＝依上傳的序號組數，不另設上限）</label>' +
            '<input type="number" id="couponPoolIssueLimit" min="1" placeholder="例如：50（可以比實際上傳序號組數少）">' +
          '</div>' +
          '<div class="form-group" id="couponPoolCodesGroup">' +
            '<label>序號清單（每行一組）</label>' +
            '<input type="file" id="couponPoolFileInput" accept=".csv,.txt" onchange="_handleCouponPoolFileUpload(event)" style="margin-bottom:8px;display:block;">' +
            '<textarea id="couponPoolCodes" rows="6" placeholder="一行一組序號，或上方選擇檔案自動帶入"></textarea>' +
            '<p style="font-size:12px;color:#888;margin:4px 0 0;">支援 .csv／.txt 檔案上傳，上傳後會自動帶入下方文字框，送出前可再自行編輯確認。若只有Excel檔，請先另存成CSV再上傳。</p>' +
          '</div>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>狀態</label>' +
          '<select id="couponStatus">' +
            '<option value="active">啟用</option>' +
            '<option value="inactive">停用</option>' +
          '</select>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeCreateCouponModal()">取消</button>' +
          '<button class="btn btn-primary" id="couponSaveBtn" onclick="saveCouponItem()">建立</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-overlay" id="couponPoolUploadModal">' +
      '<div class="modal">' +
        '<h3>上傳序號</h3>' +
        '<div class="form-group">' +
          '<label>序號清單（每行一組）</label>' +
          '<input type="file" id="couponPoolUploadFileInput" accept=".csv,.txt" onchange="_handleCouponPoolUploadFileChange(event)" style="margin-bottom:8px;display:block;">' +
          '<textarea id="couponPoolUploadCodes" rows="8" placeholder="一行一組序號，或上方選擇檔案自動帶入"></textarea>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeModal(\'couponPoolUploadModal\')">取消</button>' +
          '<button class="btn btn-primary" onclick="submitCouponPoolUpload()">上傳</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-overlay" id="couponPoolPushModal">' +
      '<div class="modal">' +
        '<h3>推播發券</h3>' +
        '<p id="couponPoolPushActivityName" style="margin:-8px 0 16px;color:#666;font-size:14px;"></p>' +
        '<div class="form-group">' +
          '<label>收件對象</label>' +
          '<select id="couponPoolPushMode" onchange="_toggleCouponPoolPushMode()">' +
            '<option value="audience">選擇受眾</option>' +
            '<option value="manual">手動貼上 UserID 清單</option>' +
          '</select>' +
        '</div>' +
        '<div class="form-group" id="couponPoolPushAudienceGroup">' +
          '<label>受眾</label>' +
          '<select id="couponPoolPushAudience">' + audienceOptions + '</select>' +
        '</div>' +
        '<div class="form-group" id="couponPoolPushManualGroup" style="display:none;">' +
          '<label>UserID 清單（每行一組）</label>' +
          '<textarea id="couponPoolPushManualUids" rows="6" placeholder="一行一組 UserID"></textarea>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>推播訊息範本</label>' +
          '<textarea id="couponPoolPushTemplate" rows="4" placeholder="例如：親愛的顧客您好，您的專屬序號是 {{序號}}，請至門市出示兌換。"></textarea>' +
          '<p style="font-size:12px;color:#888;margin:4px 0 0;">訊息裡必須包含 <code>{{序號}}</code>，系統會自動替換成每個人各自的序號</p>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeModal(\'couponPoolPushModal\')">取消</button>' +
          '<button class="btn btn-primary" onclick="submitCouponPoolPush()">確認推播</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-overlay" id="couponPushModal">' +
      '<div class="modal">' +
        '<h3>推播發券</h3>' +
        '<p id="couponPushActivityName" style="margin:-8px 0 16px;color:#666;font-size:14px;"></p>' +
        '<div class="form-group">' +
          '<label>收件對象</label>' +
          '<select id="couponPushMode" onchange="_toggleCouponPushMode()">' +
            '<option value="audience">選擇受眾</option>' +
            '<option value="manual">手動貼上 UserID 清單</option>' +
          '</select>' +
        '</div>' +
        '<div class="form-group" id="couponPushAudienceGroup">' +
          '<label>受眾</label>' +
          '<select id="couponPushAudience">' + audienceOptions + '</select>' +
        '</div>' +
        '<div class="form-group" id="couponPushManualGroup" style="display:none;">' +
          '<label>UserID 清單（每行一組）</label>' +
          '<textarea id="couponPushManualUids" rows="8" placeholder="一行一組 UserID"></textarea>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeModal(\'couponPushModal\')">取消</button>' +
          '<button class="btn btn-primary" onclick="submitCouponPush()">確認推播</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

function _updateDiscountValueLabel() {
  var type = document.getElementById('couponDiscountType').value;
  document.getElementById('couponDiscountValueLabel').textContent =
    type === 'percentage' ? '折扣百分比（例如：90 代表打9折的折抵10%）' : '折抵金額';
}

function filterCoupon() {
  _couponSearchKeyword = document.getElementById('couponSearch').value || '';
  _applyCouponFilter();
  _couponPage = 1;
  _renderCouponTable();
  _renderCouponPager();
}

function _renderCouponTable() {
  var wrap = document.getElementById('couponTableWrap');
  var hint = document.getElementById('couponTotalHint');
  if (!wrap) return;
  var total = _couponFiltered.length;
  if (hint) hint.textContent = '共 ' + total + ' 筆';
  if (total === 0) {
    wrap.innerHTML = '<p class="empty">沒有符合的優惠券</p>';
    return;
  }
  var start = (_couponPage - 1) * _couponPageSize;
  var end   = Math.min(start + _couponPageSize, total);
  var page  = _couponFiltered.slice(start, end);
  var rows = page.map(function(row) {
    var rowJson = escJsStr(encodeURIComponent(JSON.stringify(row)));
    var issuedCount = row.issued_count || 0;
    var usedCount   = row.used_count   || 0;
    var isActive    = row.status === 'active';
    var discountText = row.discount_type === 'percentage'
      ? (row.discount_value + '%')
      : ('$' + row.discount_value);
    // 2026-11-22 決定 35：有效期間以天計算，只顯示日期
    var periodText = (row.valid_from || row.valid_until)
      ? (escHtml(row.valid_from ? formatDateText(row.valid_from) : '不限') + ' ~ ' +
         escHtml(row.valid_until ? formatDateText(row.valid_until) : '不限'))
      : '不限期間';
    // ⚠️ 已發放過的券不可刪除，隱藏按鈕，比照 tag.js 使用人數>0隱藏刪除按鈕的做法
    var deleteBtn = issuedCount === 0
      ? '<button class="btn btn-danger" onclick="doDeleteCoupon(\'' + escHtml(row.coupon_id) + '\')">刪除</button>'
      : '<button class="btn btn-danger" disabled title="此優惠券已發放 ' + issuedCount + ' 張，無法刪除">刪除</button>';
    var toggleBtn = isActive
      ? '<button class="btn btn-disable" onclick="doToggleCouponStatus(\'' + escHtml(row.coupon_id) + '\')">停用</button>'
      : '<button class="btn btn-enable" onclick="doToggleCouponStatus(\'' + escHtml(row.coupon_id) + '\')">啟用</button>';
    var editBtn = '<button class="btn btn-edit" ' +
      'onclick="editCoupon(\'' + escHtml(row.coupon_id) + '\',\'' + rowJson + '\')">編輯</button>';
    // 2026-09-13新增：推播發券按鈕
    var pushBtn = '<button class="btn btn-sync" ' +
      'onclick="openCouponPushModal(\'' + escHtml(row.coupon_id) + '\',\'' + rowJson + '\')">推播發券</button>';
    return '<tr>' +
      '<td>' + escHtml(row.name) + '</td>' +
      '<td>' + discountText + '</td>' +
      '<td>' + periodText + '</td>' +
      '<td>' + _statusBadge(isActive) + '</td>' +
      '<td>' + (row.trigger_keyword ? escHtml(row.trigger_keyword) : '—') + '</td>' +
      '<td>' + issuedCount + ' 發放 / ' + usedCount + ' 已用</td>' +
      '<td style="font-size:12px;color:#888;white-space:nowrap;">' + escHtml(formatDateTimeText(row.created_at)) + '</td>' +
      '<td style="white-space:nowrap;">' +
        '<span style="display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          editBtn + pushBtn + toggleBtn + deleteBtn +
        '</span>' +
      '</td>' +
    '</tr>';
  }).join('');
  wrap.innerHTML =
    '<table>' +
      '<thead><tr>' +
        '<th>優惠券名稱</th>' +
        '<th>折扣</th>' +
        '<th>有效期間</th>' +
        '<th>狀態</th>' +
        '<th>關鍵字</th>' +
        '<th>發放／核銷</th>' +
        '<th>建立時間</th>' +
        '<th>操作</th>' +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table>';
}


async function doToggleCouponStatus(couponId) {
  var row = _couponAll.filter(function(c) { return c.coupon_id === couponId; })[0];
  var isEnabling = !!row && row.status !== 'active';
  var result = await apiCall({ action: 'toggleCouponStatus', coupon_id: couponId });
  if (result.success) {
    showToast(result.data.message + (isEnabling ? '，' + CONFIG.LINE_EFFECT_HINT : ''), 'success');
    loadCoupon(true);
  } else {
    showToast(result.message, 'error');
  }
}

function _renderCouponPager() {
  renderPager('couponPager', _couponFiltered.length, _couponPage, _couponPageSize, gotoCouponPage);
}

function gotoCouponPage(page) {
  var totalPages = Math.ceil(_couponFiltered.length / _couponPageSize);
  if (page < 1 || page > totalPages) return;
  _couponPage = page;
  _renderCouponTable();
  _renderCouponPager();
}

function openCreateCouponModal(defaultType) {
  couponEditId = null;
  couponPoolEditId = null;
  document.getElementById('couponModalTitle').textContent = defaultType === 'pool' ? '新增序號池活動' : '新增優惠券';
  document.getElementById('couponSaveBtn').textContent     = '建立';
  document.getElementById('couponType').value              = defaultType || 'discount';
  document.getElementById('couponType').disabled            = false;
  document.getElementById('couponName').value            = '';
  document.getElementById('couponDescription').value     = '';
  document.getElementById('couponDiscountType').value    = 'fixed_amount';
  document.getElementById('couponDiscountValue').value   = '';
  document.getElementById('couponValidFrom').value       = '';
  document.getElementById('couponValidUntil').value      = '';
  document.getElementById('couponTotalQuota').value      = '';
  document.getElementById('couponPerUserLimit').value    = '1';
  document.getElementById('couponTriggerKeyword').value  = '';
  document.getElementById('couponRedeemTag').innerHTML   = buildTagSelectOptions(_couponTagList, ''); // F69
  document.getElementById('couponPoolIssueMode').value   = 'keyword';
  document.getElementById('couponPoolKeyword').value     = '';
  document.getElementById('couponPoolValidFrom').value   = '';
  document.getElementById('couponPoolValidUntil').value  = '';
  document.getElementById('couponPoolIssueLimit').value  = '';
  document.getElementById('couponPoolCodes').value       = '';
  document.getElementById('couponPoolCodesGroup').style.display = '';
  document.getElementById('couponStatus').value           = 'active';
  _updateDiscountValueLabel();
  _toggleCouponTypeFields();
  openModal('couponModal');
}

function closeCreateCouponModal() {
  closeModal('couponModal');
  couponEditId = null;
  couponPoolEditId = null;
  document.getElementById('couponType').disabled = false;
  document.getElementById('couponPoolCodesGroup').style.display = '';
}

function editCoupon(couponId, rowJson) {
  var row = JSON.parse(decodeURIComponent(rowJson));
  couponEditId = couponId;
  couponPoolEditId = null;
  document.getElementById('couponModalTitle').textContent = '編輯優惠券';
  document.getElementById('couponSaveBtn').textContent     = '儲存';
  document.getElementById('couponType').value              = 'discount';
  document.getElementById('couponType').disabled            = true;
  document.getElementById('couponName').value            = row.name            || '';
  document.getElementById('couponDescription').value     = row.description     || '';
  document.getElementById('couponDiscountType').value    = row.discount_type   || 'fixed_amount';
  document.getElementById('couponDiscountValue').value   = row.discount_value  || '';
  document.getElementById('couponValidFrom').value       = row.valid_from      || '';
  document.getElementById('couponValidUntil').value      = row.valid_until     || '';
  document.getElementById('couponTotalQuota').value      = row.total_quota == null ? '' : row.total_quota;
  document.getElementById('couponPerUserLimit').value    = row.per_user_limit  || 1;
  document.getElementById('couponTriggerKeyword').value  = row.trigger_keyword || '';
  document.getElementById('couponRedeemTag').innerHTML   = buildTagSelectOptions(_couponTagList, row.redeem_tag_id); // F69
  document.getElementById('couponStatus').value           = row.status         || 'active';
  _updateDiscountValueLabel();
  _toggleCouponTypeFields();
  openModal('couponModal');
}

async function saveCouponItem() {
  var type = document.getElementById('couponType').value;
  if (type === 'pool') {
    await _saveCouponPoolItem();
  } else {
    await _saveDiscountCouponItem();
  }
}

async function _saveDiscountCouponItem() {
  var name           = document.getElementById('couponName').value.trim();
  var description    = document.getElementById('couponDescription').value.trim();
  var discountType   = document.getElementById('couponDiscountType').value;
  var discountValue  = document.getElementById('couponDiscountValue').value;
  var validFrom      = document.getElementById('couponValidFrom').value;
  var validUntil     = document.getElementById('couponValidUntil').value;
  var totalQuota     = document.getElementById('couponTotalQuota').value;
  var perUserLimit   = document.getElementById('couponPerUserLimit').value;
  var triggerKeyword = document.getElementById('couponTriggerKeyword').value.trim();
  var redeemTagId    = document.getElementById('couponRedeemTag').value;
  var status         = document.getElementById('couponStatus').value;
  if (!name)           { showToast('請填入優惠券名稱', 'error'); return; }
  if (!discountValue || Number(discountValue) <= 0) { showToast('請填入正確的折抵數值', 'error'); return; }
  var result = await apiCall({
    action:          'saveCoupon',
    coupon_id:       couponEditId || '',
    name:            name,
    description:     description,
    discount_type:   discountType,
    discount_value:  discountValue,
    valid_from:      validFrom,
    valid_until:     validUntil,
    total_quota:     totalQuota,
    per_user_limit:  perUserLimit,
    redemption_mode: 'self_liff',
    trigger_keyword: triggerKeyword,
    redeem_tag_id:   redeemTagId,
    status:          status
  });
  if (result.success) {
    closeCreateCouponModal();
    showToast(((result.data && result.data.message) || '儲存成功') + (status === 'active' ? '，' + CONFIG.LINE_EFFECT_HINT : ''), 'success');
    loadCoupon(true);
  } else {
    showToast(result.message, 'error');
  }
}

async function _saveCouponPoolItem() {
  var name       = document.getElementById('couponName').value.trim();
  var isPush     = document.getElementById('couponPoolIssueMode').value === 'push';
  var keyword    = isPush ? '' : document.getElementById('couponPoolKeyword').value.trim();
  var validFrom  = document.getElementById('couponPoolValidFrom').value;
  var validUntil = document.getElementById('couponPoolValidUntil').value;
  var issueLimit = document.getElementById('couponPoolIssueLimit').value;
  var codes      = document.getElementById('couponPoolCodes').value;
  var status     = document.getElementById('couponStatus').value;
  if (!name)    { showToast('請填入活動名稱', 'error'); return; }
  if (!isPush && !keyword) { showToast('請填入觸發關鍵字', 'error'); return; }
  var result = await apiCall({
    action:           'saveCouponPoolActivity',
    pool_id:          couponPoolEditId || '',
    name:             name,
    trigger_keyword:  keyword,
    valid_from:       validFrom,
    valid_until:      validUntil,
    issue_limit:      issueLimit,
    codes:            codes,
    status:           status
  });
  if (result.success) {
    closeCreateCouponModal();
    var importFailed = !!(result.data && result.data.import_failed);
    var showHint     = !importFailed && !isPush && status === 'active';
    showToast(((result.data && result.data.message) || '儲存成功') + (showHint ? '，' + CONFIG.LINE_EFFECT_HINT : ''), importFailed ? 'error' : 'success');
    loadCoupon(true);
  } else {
    showToast(result.message, 'error');
  }
}

async function doDeleteCoupon(couponId) {
  await confirmAndRun('確定要刪除這張優惠券嗎？此操作無法復原。', async function() {
    var result = await apiCall({ action: 'deleteCoupon', coupon_id: couponId });
    if (result.success) {
      showToast('優惠券已刪除', 'success');
      loadCoupon(true);
    } else {
      showToast(result.message, 'error');
    }
  });
}

function _toggleCouponTypeFields() {
  var type = document.getElementById('couponType').value;
  var isPool = type === 'pool';
  document.getElementById('couponDiscountFields').style.display = isPool ? 'none' : 'block';
  document.getElementById('couponPoolFields').style.display     = isPool ? 'block' : 'none';
  document.getElementById('couponNameLabel').textContent = isPool ? '序號池活動名稱' : '優惠券名稱';
  _toggleCouponPoolIssueMode();
}

// 2026-12-30：後台推播的活動不設觸發關鍵字
function _toggleCouponPoolIssueMode() {
  var isPush = document.getElementById('couponPoolIssueMode').value === 'push';
  document.getElementById('couponPoolKeywordGroup').style.display = isPush ? 'none' : 'block';
}

function _applyCouponPoolFilter() {
  var keyword = _couponPoolSearch.trim().toLowerCase();
  var base = _couponPoolShowDisabled ? _couponPoolAll : _couponPoolAll.filter(function(row) { return row.status === 'active'; });
  _couponPoolFiltered = !keyword ? base.slice() : base.filter(function(row) {
    return (row.name || '').toLowerCase().includes(keyword);
  });
}

function _clampCouponPoolPage() {
  var totalPages = Math.max(1, Math.ceil(_couponPoolFiltered.length / _couponPoolPageSize));
  if (_couponPoolPage > totalPages) _couponPoolPage = totalPages;
  if (_couponPoolPage < 1) _couponPoolPage = 1;
}

function filterCouponPool() {
  _couponPoolSearch = document.getElementById('couponPoolSearch').value || '';
  _applyCouponPoolFilter();
  _couponPoolPage = 1;
  _renderCouponPoolTable();
  _renderCouponPoolPager();
}

function _renderCouponPoolTable() {
  var wrap = document.getElementById('couponPoolTableWrap');
  if (!wrap) return;
  // 2026-11-22 FE-C：載入失敗時顯示錯誤，不當成「沒有序號池活動」
  if (_couponPoolLoadError) {
    wrap.innerHTML = '<p class="empty">序號池活動載入失敗：' + escHtml(_couponPoolLoadError) + '</p>';
    return;
  }
  var total = _couponPoolFiltered.length;
  if (total === 0) {
    wrap.innerHTML = '<p class="empty">沒有序號池活動</p>';
    return;
  }
  var start = (_couponPoolPage - 1) * _couponPoolPageSize;
  var end   = Math.min(start + _couponPoolPageSize, total);
  var page  = _couponPoolFiltered.slice(start, end);
  var rows = page.map(function(row) {
    var rowJson = escJsStr(encodeURIComponent(JSON.stringify(row)));
    var isActive = row.status === 'active';
    // 2026-11-22 決定 35：有效期間以天計算，只顯示日期（取代原本的 split('T') 權宜寫法）
    var periodText = (row.valid_from || row.valid_until)
      ? (escHtml(row.valid_from ? formatDateText(row.valid_from) : '不限') + ' ~ ' +
         escHtml(row.valid_until ? formatDateText(row.valid_until) : '不限'))
      : '不限期間';
    var limitText = row.issue_limit == null ? '不限' : row.issue_limit;
    var deleteBtn = row.issued_count === 0
      ? '<button class="btn btn-danger" onclick="doDeleteCouponPool(\'' + escHtml(row.pool_id) + '\')">刪除</button>'
      : '<button class="btn btn-danger" disabled title="此活動已發放 ' + row.issued_count + ' 組序號，無法刪除">刪除</button>';
    var toggleBtn = isActive
      ? '<button class="btn btn-disable" onclick="doToggleCouponPoolStatus(\'' + escHtml(row.pool_id) + '\')">停用</button>'
      : '<button class="btn btn-enable" onclick="doToggleCouponPoolStatus(\'' + escHtml(row.pool_id) + '\')">啟用</button>';
    var editBtn = '<button class="btn btn-edit" ' +
      'onclick="editCouponPoolActivity(\'' + escHtml(row.pool_id) + '\',\'' + rowJson + '\')">編輯</button>';
    var uploadBtn = '<button class="btn btn-sync" onclick="openCouponPoolUploadModal(\'' + escHtml(row.pool_id) + '\')">上傳序號</button>';
    // 2026-12-30：發放方式二選一，關鍵字領取的活動不能推播（後端也會擋）
    var pushBtn = row.trigger_keyword
      ? '<button class="btn btn-sync" disabled title="此活動的發放方式是「關鍵字領取」，不能推播">推播發券</button>'
      : '<button class="btn btn-sync" onclick="openCouponPoolPushModal(\'' + escHtml(row.pool_id) + '\')">推播發券</button>';
    return '<tr>' +
      '<td>' + escHtml(row.name) + '</td>' +
      '<td>' + (row.trigger_keyword ? '關鍵字：' + escHtml(row.trigger_keyword) : '後台推播') + '</td>' +
      '<td>' + periodText + '</td>' +
      '<td>' + limitText + '</td>' +
      '<td>' + _statusBadge(isActive) + '</td>' +
      '<td>' + row.total_count + ' 組 / 已發 ' + row.issued_count + ' / 剩 ' + row.remaining_count + '</td>' +
      '<td style="font-size:12px;color:#888;white-space:nowrap;">' + escHtml(formatDateTimeText(row.created_at)) + '</td>' +
      '<td style="white-space:nowrap;">' +
        '<span style="display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          editBtn + uploadBtn + pushBtn + toggleBtn + deleteBtn +
        '</span>' +
      '</td>' +
    '</tr>';
  }).join('');
  wrap.innerHTML =
    '<table>' +
      '<thead><tr>' +
        '<th>活動名稱</th><th>發放方式</th><th>有效期間</th><th>發放上限</th>' +
        '<th>狀態</th><th>序號數量</th><th>建立時間</th><th>操作</th>' +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table>';
}


function _renderCouponPoolPager() {
  renderPager('couponPoolPager', _couponPoolFiltered.length, _couponPoolPage, _couponPoolPageSize, gotoCouponPoolPage);
}

function gotoCouponPoolPage(page) {
  var totalPages = Math.ceil(_couponPoolFiltered.length / _couponPoolPageSize);
  if (page < 1 || page > totalPages) return;
  _couponPoolPage = page;
  _renderCouponPoolTable();
  _renderCouponPoolPager();
}

async function doToggleCouponPoolStatus(poolId) {
  var row = _couponPoolAll.filter(function(p) { return p.pool_id === poolId; })[0];
  var showHint = !!row && row.status !== 'active' && !!row.trigger_keyword;
  var result = await apiCall({ action: 'toggleCouponPoolStatus', pool_id: poolId });
  if (result.success) {
    showToast(result.data.message + (showHint ? '，' + CONFIG.LINE_EFFECT_HINT : ''), 'success');
    loadCoupon(true);
  } else {
    showToast(result.message, 'error');
  }
}

async function doDeleteCouponPool(poolId) {
  await confirmAndRun('確定要刪除這個序號池活動嗎？此操作無法復原。', async function() {
    var result = await apiCall({ action: 'deleteCouponPoolActivity', pool_id: poolId });
    if (result.success) {
      showToast('序號池活動已刪除', 'success');
      loadCoupon(true);
    } else {
      showToast(result.message, 'error');
    }
  });
}

function editCouponPoolActivity(poolId, rowJson) {
  var row = JSON.parse(decodeURIComponent(rowJson));
  couponEditId = null;
  couponPoolEditId = poolId;
  document.getElementById('couponModalTitle').textContent = '編輯序號池活動';
  document.getElementById('couponSaveBtn').textContent     = '儲存';
  document.getElementById('couponType').value              = 'pool';
  document.getElementById('couponType').disabled            = true;
  document.getElementById('couponName').value             = row.name             || '';
  document.getElementById('couponPoolIssueMode').value    = row.trigger_keyword ? 'keyword' : 'push';
  document.getElementById('couponPoolKeyword').value      = row.trigger_keyword  || '';
  document.getElementById('couponPoolValidFrom').value    = row.valid_from       || '';
  document.getElementById('couponPoolValidUntil').value   = row.valid_until      || '';
  document.getElementById('couponPoolIssueLimit').value   = row.issue_limit == null ? '' : row.issue_limit;
  document.getElementById('couponPoolCodes').value        = ''; // 編輯不重貼序號，序號另外走「上傳序號」
  document.getElementById('couponStatus').value            = row.status          || 'active';
  document.getElementById('couponPoolCodesGroup').style.display = 'none'; // 編輯時不重複顯示上傳欄位
  _toggleCouponTypeFields();
  openModal('couponModal');
}

// ── 檔案上傳（純前端解析：每行視為一組序號，若有逗號取第一欄） ──
function _parseCouponPoolFile(text) {
  var lines = text.split(/\r\n|\n|\r/);
  var codes = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    var firstField = line.split(',')[0].trim().replace(/^"|"$/g, '');
    if (firstField) codes.push(firstField);
  }
  return codes;
}

function _handleCouponPoolFileUpload(evt) {
  var file = evt.target.files && evt.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    var codes = _parseCouponPoolFile(e.target.result || '');
    var textarea = document.getElementById('couponPoolCodes');
    var existing = textarea.value.trim();
    textarea.value = existing ? (existing + '\n' + codes.join('\n')) : codes.join('\n');
    showToast('已從檔案帶入 ' + codes.length + ' 組序號，請確認內容後再送出', 'success');
  };
  reader.readAsText(file);
}

function _handleCouponPoolUploadFileChange(evt) {
  var file = evt.target.files && evt.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    var codes = _parseCouponPoolFile(e.target.result || '');
    var textarea = document.getElementById('couponPoolUploadCodes');
    var existing = textarea.value.trim();
    textarea.value = existing ? (existing + '\n' + codes.join('\n')) : codes.join('\n');
    showToast('已從檔案帶入 ' + codes.length + ' 組序號，請確認內容後再送出', 'success');
  };
  reader.readAsText(file);
}

// ── 上傳序號 Modal ──
function openCouponPoolUploadModal(poolId) {
  _couponPoolUploadTargetId = poolId;
  document.getElementById('couponPoolUploadCodes').value = '';
  document.getElementById('couponPoolUploadFileInput').value = '';
  openModal('couponPoolUploadModal');
}

async function submitCouponPoolUpload() {
  var codes = document.getElementById('couponPoolUploadCodes').value;
  if (!codes.trim()) { showToast('請貼上或上傳序號清單', 'error'); return; }
  var result = await apiCall({
    action:  'uploadCouponPoolCodes',
    pool_id: _couponPoolUploadTargetId,
    codes:   codes
  });
  if (result.success) {
    closeModal('couponPoolUploadModal');
    showToast((result.data && result.data.message) || '上傳成功', 'success');
    loadCoupon(true);
  } else {
    showToast(result.message, 'error');
  }
}

// ── 序號池推播發券 Modal ──
function openCouponPoolPushModal(poolId) {
  _couponPoolPushTargetId = poolId;
  var row = _couponPoolAll.filter(function(p) { return p.pool_id === poolId; })[0];
  document.getElementById('couponPoolPushActivityName').textContent = row ? ('活動：' + row.name) : '';
  document.getElementById('couponPoolPushMode').value = 'audience';
  document.getElementById('couponPoolPushAudience').value = '';
  document.getElementById('couponPoolPushManualUids').value = '';
  document.getElementById('couponPoolPushTemplate').value = '親愛的顧客您好，您的專屬序號是 {{序號}}，請至門市出示兌換。';
  _toggleCouponPoolPushMode();
  openModal('couponPoolPushModal');
}

function _toggleCouponPoolPushMode() {
  var mode = document.getElementById('couponPoolPushMode').value;
  var isManual = mode === 'manual';
  document.getElementById('couponPoolPushAudienceGroup').style.display = isManual ? 'none' : 'block';
  document.getElementById('couponPoolPushManualGroup').style.display   = isManual ? 'block' : 'none';
}

async function submitCouponPoolPush() {
  var mode     = document.getElementById('couponPoolPushMode').value;
  var template = document.getElementById('couponPoolPushTemplate').value.trim();
  if (!template) { showToast('請填入推播訊息範本', 'error'); return; }
  if (template.indexOf('{{序號}}') === -1) { showToast('訊息範本必須包含 {{序號}}', 'error'); return; }
  var params = {
    action:           'pushCouponPoolCodes',
    pool_id:          _couponPoolPushTargetId,
    message_template: template
  };
  if (mode === 'manual') {
    var manualUids = document.getElementById('couponPoolPushManualUids').value.trim();
    if (!manualUids) { showToast('請貼上 UserID 清單', 'error'); return; }
    params.manual_uids = manualUids;
  } else {
    var audienceId = document.getElementById('couponPoolPushAudience').value;
    if (!audienceId) { showToast('請選擇受眾', 'error'); return; }
    params.audience_id = audienceId;
  }
  await confirmAndRun('確定要發送這批推播嗎？已經領過序號的人不會重複發送。', async function() {
    var result = await apiCall(params);
    if (result.success) {
      closeModal('couponPoolPushModal');
      showToast((result.data && result.data.message) || '推播完成', result.data && result.data.stopped ? 'error' : 'success');
      loadCoupon(true);
    } else {
      showToast(result.message, 'error');
    }
  });
}

// ── 一般折扣券推播發券 Modal（2026-09-13新增；支援選受眾與手動貼UserID清單） ──
function openCouponPushModal(couponId, rowJson) {
  var row = JSON.parse(decodeURIComponent(rowJson));
  _couponPushTargetId = couponId;
  document.getElementById('couponPushActivityName').textContent = '優惠券：' + (row.name || '');
  document.getElementById('couponPushMode').value = 'audience';
  document.getElementById('couponPushAudience').value = '';
  document.getElementById('couponPushManualUids').value = '';
  _toggleCouponPushMode();
  openModal('couponPushModal');
}

function _toggleCouponPushMode() {
  var mode = document.getElementById('couponPushMode').value;
  var isManual = mode === 'manual';
  document.getElementById('couponPushAudienceGroup').style.display = isManual ? 'none' : 'block';
  document.getElementById('couponPushManualGroup').style.display   = isManual ? 'block' : 'none';
}

async function submitCouponPush() {
  var mode = document.getElementById('couponPushMode').value;
  var params = {
    action:    'pushCouponCodes',
    coupon_id: _couponPushTargetId
  };
  if (mode === 'manual') {
    var manualUids = document.getElementById('couponPushManualUids').value.trim();
    if (!manualUids) { showToast('請貼上 UserID 清單', 'error'); return; }
    params.manual_uids = manualUids;
  } else {
    var audienceId = document.getElementById('couponPushAudience').value;
    if (!audienceId) { showToast('請選擇受眾', 'error'); return; }
    params.audience_id = audienceId;
  }
  await confirmAndRun('確定要發送這批優惠券嗎？已推播過這張券，或已達領取上限的人不會重複發送。', async function() {
    var result = await apiCall(params);
    if (result.success) {
      closeModal('couponPushModal');
      showToast((result.data && result.data.message) || '推播完成', result.data && result.data.stopped ? 'error' : 'success');
      loadCoupon(true);
    } else {
      showToast(result.message, 'error');
    }
  });
}

function _renderCouponToggleBtn() {
  var btn = document.getElementById('couponToggleDisabledBtn');
  if (!btn) return;
  var disabledCount = _couponAll.filter(function(row) { return row.status !== 'active'; }).length;
  if (disabledCount === 0) { btn.style.display = 'none'; return; }
  btn.style.display = '';
  btn.textContent = _couponShowDisabled ? '隱藏已停用' : '顯示已停用（' + disabledCount + '）';
}

function toggleCouponShowDisabled() {
  _couponShowDisabled = !_couponShowDisabled;
  _applyCouponFilter();
  _couponPage = 1;
  _renderCouponTable();
  _renderCouponPager();
  _renderCouponToggleBtn();
}

function _renderCouponPoolToggleBtn() {
  var btn = document.getElementById('couponPoolToggleDisabledBtn');
  if (!btn) return;
  var disabledCount = _couponPoolAll.filter(function(row) { return row.status !== 'active'; }).length;
  if (disabledCount === 0) { btn.style.display = 'none'; return; }
  btn.style.display = '';
  btn.textContent = _couponPoolShowDisabled ? '隱藏已停用' : '顯示已停用（' + disabledCount + '）';
}

function toggleCouponPoolShowDisabled() {
  _couponPoolShowDisabled = !_couponPoolShowDisabled;
  _applyCouponPoolFilter();
  _couponPoolPage = 1;
  _renderCouponPoolTable();
  _renderCouponPoolPager();
  _renderCouponPoolToggleBtn();
}
