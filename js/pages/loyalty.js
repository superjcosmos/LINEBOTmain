// ============================================================
// js/pages/loyalty.js
// 多張點數卡管理頁
// ⚠️ 2026-08-27 修正（自動貼標問題排查清單第5項）：submitAdjustPoints() 加/扣點
//   成功後呼叫 viewLoyaltyCard() 重新整理會員點數清單，原本會無條件把分頁
//   重置回第1頁、同時清空搜尋框，跟useroverview.js/tag.js/coupon.js/audience.js
//   修過的同一根因。改為 viewLoyaltyCard(idx, preserveView)，只有真正點擊
//   「會員點數」按鈕打開Modal（非preserveView）才重置分頁與搜尋字，
//   Modal內操作後的刷新一律保留目前頁碼與搜尋字。
// ⚠️ 2026-11-14 第 4e 批 F69：兌換貼標下拉改用 buildTagSelectOptions（已停用的既有設定不會被清掉）
// ⚠️ 2026-11-22 第 5g-3 批：
//   ① _renderLoyaltyMain 拆成 _buildLoyaltyShell（外框與 Modal 只建一次）＋
//      _renderLoyaltyCardTable（表格依搜尋／顯示停用重畫）；新增點數卡搜尋；
//      新增與顯示停用按鈕移到工具列；操作後 loadLoyalty(true) 保留搜尋字
//   ② 清單新增「建立時間」欄；狀態改用 _statusBadge；會員「最後記錄」改用 formatDateTimeText
//   ③ FE-C：清單、會員點數、貼標用標籤清單讀取失敗時顯示錯誤；
//      用戶搜尋快取只存成功結果（原本失敗一次後永遠是空清單）
// ⚠️ 2026-12-16 第 5g-5c 批：標題列改 buildPageHeader＋ⓘ（標題依側邊欄改為「點數卡」）；
//    工具列改用 .toolbar-row／.toolbar-search／.toolbar-count；「調整點數」改 btn btn-edit btn-sm、
//    「手動加/扣點」改 btn-sm（原為手刻 inline 樣式）；兩個 Modal 改用 .modal-scrollable
// ⚠️ 2026-12-31 前端小批：儲存、啟用／停用、刪除成功後提示生效時間（CONFIG.LINE_EFFECT_HINT）
// ============================================================

var _loyaltyCards      = [];
var _loyaltyUserAll    = [];
var _loyaltyUserFilt   = [];
var _loyaltyUserPage   = 1;
var _loyaltyPageSize   = 15;
var _loyaltySearchKeyword = '';  // 會員點數 Modal 的搜尋字
var _loyaltyActiveCard = null;   // 目前查看的卡
var _loyaltyShowDisabled = false; // 顯示已停用點數卡開關（2026-08-30 新增）
var _loyaltyCardKeyword  = '';    // 點數卡清單的搜尋字（2026-11-22）

async function loadLoyalty(preserveView) {
  if (!preserveView) setContent('<div class="loading">載入點數卡管理...</div>');
  var res = await apiCall({ action: 'getLoyaltyCardList' });
  if (!res.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(res.message || '') + '</div>');
    return;
  }
  _loyaltyCards = res.data || [];
  if (!preserveView) _loyaltyCardKeyword = '';
  setContent(_buildLoyaltyShell());
  document.getElementById('loyaltyCardSearch').value = _loyaltyCardKeyword;
  _renderLoyaltyCardTable();
}

// ══════════════════════════════════════════
// 主頁：外框（只建一次）＋ 點數卡清單
// ══════════════════════════════════════════
function _buildLoyaltyShell() {
  var infoHtml =
    '三種模式：消費集點、儲值扣點、雙模式。<br>' +
    '用戶傳設定的關鍵字即可集點、查詢、兌換或扣點；後台可在「會員點數」手動加／扣點。<br>' +
    '已有集點或兌換紀錄的點數卡不能刪除，請改用停用。';
  return '' +
    buildPageHeader('loyalty', infoHtml) +
    '<div class="card">' +
      '<div class="toolbar toolbar-row">' +
        '<button class="btn btn-primary" onclick="openCardModal()">＋ 新增點數卡</button>' +
        '<input type="text" id="loyaltyCardSearch" class="toolbar-search"' +
          ' placeholder="搜尋卡片名稱、ID 或關鍵字..."' +
          ' oninput="filterLoyaltyCards()">' +
        '<button class="btn btn-sync" id="loyaltyToggleDisabledBtn" onclick="toggleShowDisabledCards()" style="display:none;"></button>' +
        '<span id="loyaltyCardHint" class="toolbar-count"></span>' +
      '</div>' +
      '<div id="loyaltyCardTableWrap"></div>' +
    '</div>' +
    '<div class="modal-overlay" id="cardModal">' +
      '<div class="modal modal-scrollable" style="max-width:540px">' +
        '<h3 id="cardModalTitle">新增點數卡</h3>' +
        '<div id="cardModalForm"></div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeCardModal()">取消</button>' +
          '<button class="btn btn-primary" onclick="submitCardModal()">儲存</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-overlay" id="userPointsModal">' +
      '<div class="modal modal-scrollable" style="max-width:640px">' +
        '<h3 id="userPointsTitle">會員點數</h3>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
          '<input type="text" id="loyaltySearch" placeholder="搜尋姓名 / UID" oninput="filterLoyaltyUsers()"' +
            ' style="padding:7px 12px;border:1.5px solid #e0e0e0;border-radius:8px;font-size:13px;outline:none;width:200px">' +
          '<button class="btn btn-primary btn-sm" onclick="openAdjustModalNew()">手動加/扣點</button>' +
        '</div>' +
        '<span id="loyaltyUserHint" style="color:#888;font-size:12px;display:block;margin-bottom:8px"></span>' +
        '<div id="loyaltyUserTable"></div>' +
        '<div id="loyaltyUserPager" style="display:flex;justify-content:center;gap:6px;margin-top:12px;flex-wrap:wrap"></div>' +
        '<div class="modal-footer"><button class="btn-cancel" onclick="closeUserPointsModal()">關閉</button></div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-overlay" id="adjustPointsModal">' +
      '<div class="modal" style="max-width:420px">' +
        '<h3 id="adjustModalTitle">手動加/扣點</h3>' +
        '<input type="hidden" id="adjustCardId">' +
        '<input type="hidden" id="adjustUserId">' +
        '<input type="hidden" id="adjustDisplayName">' +
        '<div class="form-group">' +
          '<label>選擇用戶</label>' +
          '<input type="text" id="adjustUserSearch" placeholder="輸入姓名或 UID 搜尋" oninput="searchUserLogForAdjust()" autocomplete="off">' +
          '<div id="adjustUserDropdown" style="position:relative;max-height:180px;overflow-y:auto;border:1px solid #e0e0e0;border-radius:8px;margin-top:4px;display:none;background:#fff"></div>' +
        '</div>' +
        '<div class="form-group"><label>操作</label>' +
          '<select id="adjustAction"><option value="add">加點（儲值）</option><option value="deduct">扣點</option></select></div>' +
        '<div class="form-group"><label>點數</label><input type="number" id="adjustPoints" min="1" value="1"></div>' +
        '<div class="form-group"><label>備註</label><input type="text" id="adjustNote" placeholder="後台手動調整"></div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeAdjustModal()">取消</button>' +
          '<button class="btn btn-primary" onclick="submitAdjustPoints()">確認</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

function _renderLoyaltyCardTable() {
  var wrap = document.getElementById('loyaltyCardTableWrap');
  var hint = document.getElementById('loyaltyCardHint');
  if (!wrap) return;
  var keyword = _loyaltyCardKeyword.trim().toLowerCase();
  var disabledCount = _loyaltyCards.filter(function(c) { return c.status !== 'active'; }).length;
  // visibleIdx 存的是 _loyaltyCards 的原始索引，按鈕的 idx 參數照舊對應
  var visibleIdx = [];
  _loyaltyCards.forEach(function(c, idx) {
    if (!_loyaltyShowDisabled && c.status !== 'active') return;
    if (keyword) {
      var text = [c.card_name, c.card_id, c.stamp_keyword, c.check_keyword, c.redeem_keyword, c.deduct_keyword]
        .join(' ').toLowerCase();
      if (text.indexOf(keyword) === -1) return;
    }
    visibleIdx.push(idx);
  });
  if (hint) hint.textContent = '共 ' + visibleIdx.length + ' 張';

  var btn = document.getElementById('loyaltyToggleDisabledBtn');
  if (btn) {
    if (disabledCount === 0) {
      btn.style.display = 'none';
    } else {
      btn.style.display = '';
      btn.textContent = _loyaltyShowDisabled ? '隱藏已停用' : '顯示已停用（' + disabledCount + '）';
    }
  }

  if (visibleIdx.length === 0) {
    var emptyText = _loyaltyCards.length === 0 ? '尚未建立任何點數卡，點「＋ 新增點數卡」建立'
      : keyword ? '沒有符合的點數卡'
      : '目前沒有啟用中的點數卡';
    wrap.innerHTML = '<p class="empty">' + emptyText + '</p>';
    return;
  }

  var cardRows = visibleIdx.map(function(idx) {
    var c = _loyaltyCards[idx];
    var modeLbl = c.mode === 'stamp' ? '集點' : c.mode === 'deduct' ? '儲值扣點' : '雙模式';
    var modeColor = c.mode === 'stamp' ? '#D85A30' : c.mode === 'deduct' ? '#1D9E75' : '#534AB7';
    var antiTags = [];
    if (c.daily_limit      > 0) antiTags.push('每日 ' + c.daily_limit + ' 點上限');
    if (c.cooldown_minutes > 0) antiTags.push('冷卻 ' + c.cooldown_minutes + ' 分');
    if (c.manual_only)          antiTags.push('手動模式');
    var antiHtml = antiTags.length ? antiTags.map(function(t) {
      return '<span style="background:#f0eeff;color:#534AB7;border-radius:10px;padding:1px 8px;font-size:11px">' + t + '</span>';
    }).join(' ') : '-';
    var logCount  = c.log_count || 0;
    var usageHtml = logCount > 0
      ? '<span style="color:#534AB7;font-size:12px">已有 ' + logCount + ' 筆記錄</span>'
      : '<span style="color:#aaa;font-size:12px">尚未使用</span>';
    var deleteBtn = logCount === 0
      ? '<button class="btn btn-danger btn-sm" onclick="deleteCard(' + idx + ')">刪除</button>'
      : '<button class="btn btn-danger btn-sm" disabled title="此點數卡已有 ' + logCount + ' 筆集點/兌換紀錄，無法刪除，請改用停用">刪除</button>';
    var toggleBtn = c.status === 'active'
      ? '<button class="btn btn-disable btn-sm" onclick="toggleCard(' + idx + ')">停用</button>'
      : '<button class="btn btn-enable btn-sm" onclick="toggleCard(' + idx + ')">啟用</button>';
    return '<tr>' +
      '<td><strong>' + escHtml(c.card_name) + '</strong><br><span style="font-size:11px;color:#aaa">' + escHtml(c.card_id) + '</span></td>' +
      '<td><span style="color:' + modeColor + ';font-weight:600">' + modeLbl + '</span></td>' +
      '<td style="font-size:12px">' +
        (c.stamp_keyword  ? '集點：' + escHtml(c.stamp_keyword)  + '<br>' : '') +
        (c.check_keyword  ? '查詢：' + escHtml(c.check_keyword)  + '<br>' : '') +
        (c.redeem_keyword ? '兌換：' + escHtml(c.redeem_keyword) + '<br>' : '') +
        (c.deduct_keyword ? '扣點：' + escHtml(c.deduct_keyword) : '') +
      '</td>' +
      '<td>' + antiHtml + '</td>' +
      '<td>' + _statusBadge(c.status === 'active') + '</td>' +
      '<td>' + usageHtml + '</td>' +
      '<td style="font-size:12px;color:#888;white-space:nowrap;">' + escHtml(formatDateTimeText(c.created_at)) + '</td>' +
      '<td style="text-align:center">' +
        '<span style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center">' +
          '<button class="btn btn-sync btn-sm" onclick="viewLoyaltyCard(' + idx + ')">會員點數</button>' +
          '<button class="btn btn-edit btn-sm" onclick="editLoyaltyCard(' + idx + ')">編輯</button>' +
          toggleBtn +
          deleteBtn +
        '</span>' +
      '</td>' +
    '</tr>';
  }).join('');

  wrap.innerHTML =
    '<table class="table"><thead><tr>' +
      '<th>卡片名稱</th><th>模式</th><th>關鍵字</th><th>防刷設定</th><th>狀態</th><th>使用狀況</th><th>建立時間</th><th style="text-align:center">操作</th>' +
    '</tr></thead><tbody>' + cardRows + '</tbody></table>';
}

function filterLoyaltyCards() {
  _loyaltyCardKeyword = document.getElementById('loyaltyCardSearch').value || '';
  _renderLoyaltyCardTable();
}

var _userLogCache = null;

async function _ensureUserLogCache() {
  if (_userLogCache) return _userLogCache;
  var res = await apiCall({ action: 'getUserLogListForLoyalty' });
  if (!res.success) {
    // 2026-11-22 FE-C：失敗時不存快取（原本存成空陣列，之後永遠搜不到人）
    showToast('用戶清單載入失敗：' + (res.message || ''), 'error');
    return [];
  }
  _userLogCache = res.data || [];
  return _userLogCache;
}

async function searchUserLogForAdjust() {
  var kw = (document.getElementById('adjustUserSearch').value || '').trim().toLowerCase();
  var dropdown = document.getElementById('adjustUserDropdown');
  if (!kw) { dropdown.style.display = 'none'; dropdown.innerHTML = ''; return; }
  var list = await _ensureUserLogCache();
  var matched = list.filter(function(u) {
    return (u.display_name || '').toLowerCase().includes(kw) || (u.user_id || '').toLowerCase().includes(kw);
  }).slice(0, 20);
  if (matched.length === 0) {
    dropdown.innerHTML = '<div style="padding:10px;font-size:12px;color:#aaa">找不到符合的用戶</div>';
    dropdown.style.display = 'block';
    return;
  }
  dropdown.innerHTML = matched.map(function(u) {
    return '<div onclick="selectAdjustUser(\'' + escJsStr(u.user_id) + '\',\'' + escJsStr(u.display_name || '') + '\')" ' +
      'style="padding:8px 12px;cursor:pointer;border-bottom:1px solid #f0f0f0;font-size:13px" ' +
      'onmouseover="this.style.background=\'#f5f5f5\'" onmouseout="this.style.background=\'#fff\'">' +
      '<strong>' + escHtml(u.display_name || '(無名稱)') + '</strong> ' +
      '<span style="color:#aaa;font-size:11px">' + escHtml(u.user_id) + '</span>' +
    '</div>';
  }).join('');
  dropdown.style.display = 'block';
}

function selectAdjustUser(userId, displayName) {
  document.getElementById('adjustUserId').value      = userId;
  document.getElementById('adjustDisplayName').value = displayName;
  document.getElementById('adjustUserSearch').value  = displayName ? (displayName + '（' + userId + '）') : userId;
  document.getElementById('adjustUserDropdown').style.display = 'none';
}

// ══════════════════════════════════════════
// 新增 / 編輯 Modal
// ══════════════════════════════════════════
var _editingCard = null;

async function openCardModal(card) {
  _editingCard = card || null;
  var c = card || {};
  var m = c.mode || 'stamp';
  document.getElementById('cardModalTitle').textContent = card ? '編輯點數卡' : '新增點數卡';
  document.getElementById('cardModalForm').innerHTML = '<div class="loading">載入中...</div>';
  openModal('cardModal');
  var tagRes  = await apiCall({ action: 'getTagList' });
  if (!tagRes.success) {
    // 既有設定仍會由 buildTagSelectOptions 保留為選項，儲存不會被清掉
    showToast('標籤清單載入失敗，「兌換成功自動貼標籤」的選項可能不完整：' + (tagRes.message || ''), 'error');
  }
  var tagList = tagRes.success ? (tagRes.data || []) : []; // F69：不先過濾，由 buildTagSelectOptions 處理
  document.getElementById('cardModalForm').innerHTML = _buildCardForm(c, m, tagList);
}

function editLoyaltyCard(idx) { openCardModal(_loyaltyCards[idx]); }

function closeCardModal()     { closeModal('cardModal'); }

function _buildCardForm(c, m, tagList) {
  var showStamp  = m === 'stamp'  || m === 'both';
  var showDeduct = m === 'deduct' || m === 'both';
  var tagOptions = buildTagSelectOptions(tagList, c.milestone_tag_id); // F69
  return '<div class="form-group"><label>點數卡名稱</label><input type="text" id="cfCardName" placeholder="咖啡集點卡" value="' + escHtml(c.card_name || '') + '"></div>' +
    '<div class="form-group"><label>模式</label>' +
      '<select id="cfMode" onchange="refreshCardForm()">' +
        '<option value="stamp"  ' + (m==='stamp'  ?'selected':'') + '>消費集點</option>' +
        '<option value="deduct" ' + (m==='deduct' ?'selected':'') + '>儲值扣點</option>' +
        '<option value="both"   ' + (m==='both'   ?'selected':'') + '>雙模式</option>' +
      '</select>' +
    '</div>' +
    '<div id="cfModeFields">' + _buildModeFields(c, m) + '</div>' +
    '<div class="form-group"><label>查詢點數關鍵字</label><input type="text" id="cfCheckKw" placeholder="查點數" value="' + escHtml(c.check_keyword || '') + '"></div>' +
    '<div class="form-group"><label>兌換成功自動貼標籤（選填）</label>' +
      '<select id="cfMilestoneTag">' + tagOptions + '</select>' +
    '</div>' +
    '<div style="border-top:1px solid #eee;margin:16px 0;padding-top:16px">' +
      '<div style="font-weight:600;font-size:14px;margin-bottom:12px">🛡️ 防刷設定</div>' +
      '<div class="form-group"><label>每日集點上限（0 = 不限）</label><input type="number" id="cfDailyLimit" min="0" value="' + (c.daily_limit || 0) + '"></div>' +
      '<div class="form-group"><label>冷卻時間（分鐘，0 = 不限）</label><input type="number" id="cfCooldown" min="0" value="' + (c.cooldown_minutes || 0) + '"></div>' +
      '<div class="form-group" style="display:flex;align-items:center;gap:10px">' +
        '<input type="checkbox" id="cfManualOnly" ' + (c.manual_only ? 'checked' : '') + ' style="width:16px;height:16px">' +
        '<label for="cfManualOnly" style="margin:0;cursor:pointer">純後台手動模式（關閉關鍵字集點）</label>' +
      '</div>' +
    '</div>';
}

function _buildModeFields(c, m) {
  var showStamp  = m === 'stamp'  || m === 'both';
  var showDeduct = m === 'deduct' || m === 'both';
  return (showStamp
    ? '<div class="form-group"><label>集點關鍵字</label><input type="text" id="cfStampKw" placeholder="集點" value="' + escHtml(c.stamp_keyword || '') + '"></div>' +
      '<div class="form-group"><label>兌換關鍵字</label><input type="text" id="cfRedeemKw" placeholder="兌換" value="' + escHtml(c.redeem_keyword || '') + '"></div>' +
      '<div class="form-group"><label>集滿幾點兌換</label><input type="number" id="cfStampGoal" min="1" value="' + (c.stamp_goal || 10) + '"></div>' +
      '<div class="form-group"><label>兌換成功訊息</label><textarea id="cfRewardMsg" rows="2" placeholder="恭喜集滿！請出示此訊息兌換獎勵">' + escHtml(c.reward_msg || '') + '</textarea></div>'
    : '') +
  (showDeduct
    ? '<div class="form-group"><label>扣點關鍵字</label><input type="text" id="cfDeductKw" placeholder="使用點數" value="' + escHtml(c.deduct_keyword || '') + '"></div>'
    : '') +
  '<div class="form-group"><label>點數有效天數（0 = 不限）</label><input type="number" id="cfExpireDays" min="0" value="' + (c.expire_days || 0) + '"></div>';
}

function refreshCardForm() {
  var m = document.getElementById('cfMode').value;
  var c = _editingCard || {};
  document.getElementById('cfModeFields').innerHTML = _buildModeFields(c, m);
}

function _getVal(id, def) { var el = document.getElementById(id); return el ? el.value : (def || ''); }

async function submitCardModal() {
  var m         = _getVal('cfMode', 'stamp');
  var cardName  = _getVal('cfCardName').trim();
  var checkKw   = _getVal('cfCheckKw').trim();
  var stampKw   = _getVal('cfStampKw').trim();
  var redeemKw  = _getVal('cfRedeemKw').trim();
  var deductKw  = _getVal('cfDeductKw').trim();
  var stampGoal = parseInt(_getVal('cfStampGoal')) || 10;
  var rewardMsg = _getVal('cfRewardMsg').trim();
  var expireDays= parseInt(_getVal('cfExpireDays')) || 0;
  var dailyLim  = parseInt(_getVal('cfDailyLimit')) || 0;
  var cooldown  = parseInt(_getVal('cfCooldown'))   || 0;
  var manualOnly= document.getElementById('cfManualOnly') ? document.getElementById('cfManualOnly').checked : false;
  var milestoneTagId = _getVal('cfMilestoneTag');
  if (!cardName) { showToast('請填寫點數卡名稱', 'error'); return; }
  if (!checkKw)  { showToast('請填寫查詢點數關鍵字', 'error'); return; }
  var res = await apiCall({
    action:           'saveLoyaltyCard',
    card_id:          _editingCard ? _editingCard.card_id : '',
    card_name:        cardName,
    mode:             m,
    stamp_keyword:    stampKw,
    check_keyword:    checkKw,
    redeem_keyword:   redeemKw,
    deduct_keyword:   deductKw,
    stamp_goal:       stampGoal,
    reward_msg:       rewardMsg,
    unit_cost:        0,
    expire_days:      expireDays,
    daily_limit:      dailyLim,
    cooldown_minutes: cooldown,
    manual_only:      manualOnly,
    milestone_tag_id: milestoneTagId
  });
  if (res.success) {
    showToast((_editingCard ? '已更新' : '新增成功') + '，' + CONFIG.LINE_EFFECT_HINT, 'success');
    closeCardModal();
    loadLoyalty(true);
  } else {
    showToast(res.message || '儲存失敗', 'error');
  }
}

// ── 停用/啟用 ──
async function toggleCard(idx) {
  var c   = _loyaltyCards[idx];
  var act = c.status === 'active' ? '停用' : '啟用';
  await confirmAndRun(act + '「' + c.card_name + '」？', async function() {
    var res = await apiCall({ action: 'toggleLoyaltyCard', card_id: c.card_id });
    if (res.success) { showToast(act + '成功' + '，' + CONFIG.LINE_EFFECT_HINT, 'success'); loadLoyalty(true); }
    else showToast(res.message || '操作失敗', 'error');
  });
}

// ── 顯示／隱藏已停用 ──
function toggleShowDisabledCards() {
  _loyaltyShowDisabled = !_loyaltyShowDisabled;
  _renderLoyaltyCardTable();
}

// ── 刪除 ──
async function deleteCard(idx) {
  var c = _loyaltyCards[idx];
  await confirmAndRun('確定刪除「' + c.card_name + '」？\n此點數卡尚無任何集點紀錄，刪除後無法復原。', async function() {
    var res = await apiCall({ action: 'deleteLoyaltyCard', card_id: c.card_id });
    if (res.success) { showToast('已刪除' + '，' + CONFIG.LINE_EFFECT_HINT, 'success'); loadLoyalty(true); }
    else showToast(res.message || '刪除失敗', 'error');
  });
}

// ══════════════════════════════════════════
// 會員點數查詢 Modal
// ══════════════════════════════════════════
async function viewLoyaltyCard(idx, preserveView) {
  var c = _loyaltyCards[idx];
  _loyaltyActiveCard = c;
  document.getElementById('userPointsTitle').textContent = '【' + c.card_name + '】會員點數';
  if (!preserveView) openModal('userPointsModal');
  document.getElementById('loyaltyUserTable').innerHTML = '<p style="color:#888;font-size:13px">載入中...</p>';
  var res = await apiCall({ action: 'getLoyaltyUserList', card_id: c.card_id });
  if (!res.success) {
    // 2026-11-22 FE-C：不當成「尚無點數記錄」
    document.getElementById('loyaltyUserHint').textContent = '';
    document.getElementById('loyaltyUserPager').innerHTML  = '';
    document.getElementById('loyaltyUserTable').innerHTML  = '<p class="empty">載入失敗：' + escHtml(res.message || '') + '</p>';
    return;
  }
  _loyaltyUserAll = res.data || [];
  if (!preserveView) {
    _loyaltySearchKeyword = '';
    _loyaltyUserPage = 1;
  }
  _applyLoyaltyUserFilter();
  document.getElementById('loyaltySearch').value = _loyaltySearchKeyword;
  _clampLoyaltyUserPage();
  _renderLoyaltyUserTable();
  _renderLoyaltyUserPager();
}

function _applyLoyaltyUserFilter() {
  var keyword = _loyaltySearchKeyword.trim().toLowerCase();
  _loyaltyUserFilt = !keyword ? _loyaltyUserAll.slice() : _loyaltyUserAll.filter(function(u) {
    return (u.display_name || '').toLowerCase().includes(keyword) || (u.user_id || '').toLowerCase().includes(keyword);
  });
}

function _clampLoyaltyUserPage() {
  var totalPages = Math.max(1, Math.ceil(_loyaltyUserFilt.length / _loyaltyPageSize));
  if (_loyaltyUserPage > totalPages) _loyaltyUserPage = totalPages;
  if (_loyaltyUserPage < 1) _loyaltyUserPage = 1;
}

function closeUserPointsModal() {
  closeModal('userPointsModal');
  _loyaltyActiveCard = null;
}

function _renderLoyaltyUserTable() {
  var wrap = document.getElementById('loyaltyUserTable');
  var hint = document.getElementById('loyaltyUserHint');
  if (!wrap) return;
  var total = _loyaltyUserFilt.length;
  if (hint) hint.textContent = '共 ' + total + ' 位會員';
  if (total === 0) { wrap.innerHTML = '<p class="empty">' + (_loyaltyUserAll.length === 0 ? '尚無點數記錄' : '沒有符合的會員') + '</p>'; return; }
  var start = (_loyaltyUserPage - 1) * _loyaltyPageSize;
  var page  = _loyaltyUserFilt.slice(start, start + _loyaltyPageSize);
  var rows  = page.map(function(u, idx) {
    return '<tr>' +
      '<td>' + escHtml(u.display_name || '-') + '</td>' +
      '<td style="font-size:11px;color:#888;word-break:break-all">' + escHtml(u.user_id) + '</td>' +
      '<td style="text-align:center;font-weight:600;color:#534AB7;font-size:16px">' + u.balance + '</td>' +
      '<td style="font-size:12px;color:#aaa;white-space:nowrap;">' + escHtml(formatDateTimeText(u.last_time)) + '</td>' +
      '<td style="text-align:center">' +
        '<button class="btn btn-edit btn-sm" onclick="openAdjustModalForUser(' + (start + idx) + ')">調整點數</button>' +
      '</td>' +
    '</tr>';
  }).join('');
  wrap.innerHTML = '<table class="table"><thead><tr><th>姓名</th><th>UID</th><th style="text-align:center">點數</th><th>最後記錄</th><th style="text-align:center">操作</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

function _renderLoyaltyUserPager() {
  renderPager('loyaltyUserPager', _loyaltyUserFilt.length, _loyaltyUserPage, _loyaltyPageSize, goLoyaltyPage);
}

function goLoyaltyPage(p) { _loyaltyUserPage = p; _renderLoyaltyUserTable(); _renderLoyaltyUserPager(); }

function filterLoyaltyUsers() {
  _loyaltySearchKeyword = document.getElementById('loyaltySearch').value || '';
  _applyLoyaltyUserFilter();
  _loyaltyUserPage = 1;
  _renderLoyaltyUserTable();
  _renderLoyaltyUserPager();
}

// ══════════════════════════════════════════
// 調整點數 Modal
// ══════════════════════════════════════════
function openAdjustModalForUser(idx) {
  var u = _loyaltyUserFilt[idx];
  if (!u || !_loyaltyActiveCard) return;
  document.getElementById('adjustCardId').value      = _loyaltyActiveCard.card_id;
  document.getElementById('adjustUserId').value      = u.user_id;
  document.getElementById('adjustDisplayName').value = u.display_name || '';
  document.getElementById('adjustUserSearch').value  = (u.display_name || u.user_id);
  document.getElementById('adjustModalTitle').textContent = '調整點數 — ' + (u.display_name || u.user_id);
  document.getElementById('adjustPoints').value = 1;
  document.getElementById('adjustNote').value   = '';
  openModal('adjustPointsModal');
}

function openAdjustModalNew() {
  if (!_loyaltyActiveCard) return;
  document.getElementById('adjustCardId').value      = _loyaltyActiveCard.card_id;
  document.getElementById('adjustUserId').value      = '';
  document.getElementById('adjustDisplayName').value = '';
  document.getElementById('adjustUserSearch').value  = '';
  document.getElementById('adjustModalTitle').textContent = '手動加/扣點';
  document.getElementById('adjustPoints').value = 1;
  document.getElementById('adjustNote').value   = '';
  openModal('adjustPointsModal');
}

function closeAdjustModal() { closeModal('adjustPointsModal'); }

async function submitAdjustPoints() {
  var cardId      = document.getElementById('adjustCardId').value;
  var userId      = document.getElementById('adjustUserId').value.trim();
  var displayName = document.getElementById('adjustDisplayName').value;
  var action      = document.getElementById('adjustAction').value;
  var points      = parseInt(document.getElementById('adjustPoints').value) || 0;
  var note        = document.getElementById('adjustNote').value.trim() || '後台手動調整';
  if (!userId) { showToast('請輸入 user_id', 'error'); return; }
  if (points <= 0) { showToast('請輸入有效點數', 'error'); return; }
  var res = await apiCall({ action: 'adjustLoyaltyPoints', card_id: cardId, user_id: userId, display_name: displayName, point_action: action, points: points, note: note });
  if (res.success) {
    showToast('點數已調整，新餘額：' + res.data.balance, 'success');
    closeAdjustModal();
    if (_loyaltyActiveCard) viewLoyaltyCard(_loyaltyCards.findIndex(function(c) { return c.card_id === _loyaltyActiveCard.card_id; }), true);
  } else {
    showToast(res.message || '調整失敗', 'error');
  }
}
