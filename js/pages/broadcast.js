// js/pages/broadcast.js
// ⚠️ 已套用 CODE_STYLE.md 規範：escHtml / confirmAndRun
// ⚠️ 修正：原版樣板字串插值未轉義使用者輸入（受眾名稱、推播紀錄摘要等），已全面補上 escHtml
// ⚠️ 2026-07-31 新增：供小遊戲頁面「前往推播」捷徑使用。
// 小遊戲頁面點擊捷徑時，會設定 window._pendingBroadcastAudienceId 再呼叫 loadBroadcast()，
// 這裡進頁面時檢查一次、若有值就自動預選，選完立刻清空避免下次進入此頁被誤觸發。
// ⚠️ 2026-12-01 第 5g-5b 批：
//   ① 標題改用 buildPageHeader＋ⓘ 說明（原 page-header／page-desc 無 CSS 定義）
//   ② 內嵌 <style> 搬到 css/pages.css，通用名稱改加 bc- 前綴；
//      其餘改用共用樣式：搜尋框 .toolbar-search、載入中 .loading、空狀態 .empty、ID .uid-cell、
//      「新增訊息」btn-sync（原 btn-secondary 無定義）、推播紀錄改用一般 table
//   ③ FE-C：推播紀錄讀取失敗時顯示錯誤（原本當成「尚無推播紀錄」）；受眾讀取失敗附原因
//   ④ 受眾清單排除 deleted（原本只排除 disabled，受眾狀態值為 active／deleted；getAudienceList 本來就不回傳 deleted，此為保險）
//   ⑤ 推播紀錄時間改用 formatDateTimeText
//   ⑥ 訊息類型加「文字」按鈕，三個按鈕點哪個切到哪個（原本要再點一次目前類型才切回文字）
// ⚠️ 2026-12-30 API 寫入安全（第 2 批）：推播結果改用後端組好的訊息（含補送說明）；有人未送達時以錯誤樣式顯示

var _broadcastAudienceData = [];
var _selectedAudience = null;
var _bcMessages = [];
var BC_MAX_MESSAGES = 5;

var FLEX_SIMULATOR_URL = 'https://developers.line.biz/flex-simulator/';

var FLEX_TEMPLATES = [
  {
    label: '🎉 促銷公告',
    json: JSON.stringify({
      type: 'bubble',
      hero: {
        type: 'image',
        url: 'https://scdn.line-apps.com/n/channel_devcenter/img/fx/01_1_cafe.png',
        size: 'full', aspectRatio: '20:13', aspectMode: 'cover'
      },
      body: {
        type: 'box', layout: 'vertical',
        contents: [
          { type: 'text', text: '🎉 限時優惠', weight: 'bold', size: 'xl' },
          { type: 'text', text: '點擊下方按鈕查看詳情', size: 'sm', color: '#888888', margin: 'md' }
        ]
      },
      footer: {
        type: 'box', layout: 'vertical',
        contents: [
          { type: 'button', style: 'primary', action: { type: 'uri', label: '立即查看', uri: 'https://example.com' } }
        ]
      }
    }, null, 2)
  },
  {
    label: '📋 活動報名',
    json: JSON.stringify({
      type: 'bubble',
      body: {
        type: 'box', layout: 'vertical',
        contents: [
          { type: 'text', text: '📋 活動報名', weight: 'bold', size: 'xl' },
          { type: 'text', text: '活動日期：2026/07/01', size: 'sm', color: '#888888', margin: 'md' },
          { type: 'text', text: '地點：台北市中正區', size: 'sm', color: '#888888' }
        ]
      },
      footer: {
        type: 'box', layout: 'vertical',
        contents: [
          { type: 'button', style: 'primary', color: '#00B900', action: { type: 'uri', label: '立即報名', uri: 'https://example.com' } }
        ]
      }
    }, null, 2)
  },
  {
    label: '📦 訂單通知',
    json: JSON.stringify({
      type: 'bubble',
      body: {
        type: 'box', layout: 'vertical',
        contents: [
          { type: 'text', text: '📦 訂單狀態更新', weight: 'bold', size: 'lg' },
          {
            type: 'box', layout: 'vertical', margin: 'md', spacing: 'sm',
            contents: [
              { type: 'box', layout: 'baseline', contents: [
                { type: 'text', text: '訂單編號', color: '#aaaaaa', size: 'sm', flex: 1 },
                { type: 'text', text: '#123456', wrap: true, color: '#666666', size: 'sm', flex: 3 }
              ]},
              { type: 'box', layout: 'baseline', contents: [
                { type: 'text', text: '出貨狀態', color: '#aaaaaa', size: 'sm', flex: 1 },
                { type: 'text', text: '已出貨', wrap: true, color: '#00B900', size: 'sm', flex: 3 }
              ]}
            ]
          }
        ]
      }
    }, null, 2)
  }
];

async function loadBroadcast() {
  setContent('mainContent', '' +
    buildPageHeader('broadcast',
      '① 左側選擇要推播的受眾；② 右側編輯訊息，可用文字、圖片或 Flex，一次最多 5 則；③ 按「確認推播」。<br>' +
      '已封鎖本帳號或在黑名單中的用戶會自動略過。推播結果記錄在下方「推播紀錄」。') +

    '<div class="broadcast-layout">' +
      '<div class="card" id="audience-select-card">' +
        '<h3>① 選擇受眾</h3>' +
        '<input type="text" id="bc-search" class="toolbar-search" placeholder="搜尋受眾名稱、關鍵字或 ID..." oninput="filterBcAudience()">' +
        '<div id="bc-audience-list" class="bc-audience-list">' +
          '<div class="loading">載入中...</div>' +
        '</div>' +
      '</div>' +

      '<div class="card" id="message-compose-card">' +
        '<h3>② 編輯訊息</h3>' +

        '<div id="bc-messages-container" style="margin-top:12px"></div>' +

        '<button class="btn btn-sync btn-sm" onclick="addBcMessage()" id="add-msg-btn" style="margin-top:8px">' +
          '＋ 新增訊息（最多 5 則）' +
        '</button>' +

        '<div class="bc-target-info" id="bc-target-info">' +
          '請先從左側選擇受眾' +
        '</div>' +

        '<button class="btn btn-primary btn-block" onclick="submitBroadcast()" id="bc-send-btn" disabled>' +
          '🚀 確認推播' +
        '</button>' +
      '</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="toolbar-row bc-log-header">' +
        '<h3>📋 推播紀錄</h3>' +
        '<button class="btn btn-sync btn-sm" onclick="loadBroadcastLog()">重新整理</button>' +
      '</div>' +
      '<div id="bc-log-table"><div class="loading">載入中...</div></div>' +
    '</div>' +

    '<div class="modal-overlay" id="flexTemplateModal">' +
      '<div class="modal" style="max-width:520px">' +
        '<h3>📋 Flex 範本</h3>' +
        '<p style="font-size:13px;color:#888;margin:0 0 14px">' +
          '選擇範本後可在編輯區繼續修改，或前往' +
          '<a href="https://developers.line.biz/flex-simulator/" target="_blank" style="color:#06c755;text-decoration:none;font-weight:500">LINE Flex Simulator</a>' +
          '設計完整版面。' +
        '</p>' +
        '<div id="flex-template-list">' +
          '<div onclick="applyFlexTemplate(0)" class="bc-tpl-item">' +
            '<span>🎉 促銷公告</span><span class="bc-tpl-arrow">套用 →</span>' +
          '</div>' +
          '<div onclick="applyFlexTemplate(1)" class="bc-tpl-item">' +
            '<span>📋 活動報名</span><span class="bc-tpl-arrow">套用 →</span>' +
          '</div>' +
          '<div onclick="applyFlexTemplate(2)" class="bc-tpl-item">' +
            '<span>📦 訂單通知</span><span class="bc-tpl-arrow">套用 →</span>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeModal(\'flexTemplateModal\')">關閉</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );

  _selectedAudience = null;
  _bcMessages = [];
  addBcMessage();

  var res = await apiCall({ action: 'getAudienceList' });
  if (res.success) {
    var raw = Array.isArray(res.data) ? res.data : ((res.data && res.data.list) || []);
    // 受眾狀態值為 active／deleted（disabled 一併排除以防萬一）
    _broadcastAudienceData = raw.filter(function(a) { return a.status !== 'deleted' && a.status !== 'disabled'; });
    renderBcAudienceList(_broadcastAudienceData);

    // ⚠️ 新增：檢查是否有待預選的受眾（來自小遊戲頁面的捷徑）
    if (window._pendingBroadcastAudienceId) {
      var pendingId = window._pendingBroadcastAudienceId;
      window._pendingBroadcastAudienceId = null; // 用完即清空，避免殘留影響下次進頁
      selectBcAudience(pendingId);
    }
  } else {
    setContent('bc-audience-list', '<div class="empty">載入受眾失敗：' + escHtml(res.message || '') + '</div>');
  }

  loadBroadcastLog();
}

function renderBcAudienceList(list) {
  var el = document.getElementById('bc-audience-list');
  if (!el) return;
  if (!list || !list.length) {
    el.innerHTML = '<div class="empty">' + (_broadcastAudienceData.length ? '沒有符合的受眾' : '尚無受眾') + '</div>';
    return;
  }
  el.innerHTML = list.map(function(a) {
    var isSelected = _selectedAudience && String(_selectedAudience.audience_id) === String(a.audience_id);
    return '<div class="bc-audience-item' + (isSelected ? ' selected' : '') + '"' +
        ' id="bc-aud-' + escHtml(a.audience_id) + '"' +
        ' onclick="selectBcAudience(\'' + escHtml(a.audience_id) + '\')">' +
      '<div class="bc-aud-name">' + escHtml(a.name || a.keyword || '（無名稱）') + '</div>' +
      '<div class="bc-aud-meta">' +
        '<span class="uid-cell">' + escHtml(a.audience_id) + '</span>' +
        '<span>👥 ' + (a.count || 0) + ' 人</span>' +
      '</div>' +
    '</div>';
  }).join('');
}

function filterBcAudience() {
  var q = (document.getElementById('bc-search').value || '').trim().toLowerCase();
  var filtered = _broadcastAudienceData.filter(function(a) {
    return (a.name || '').toLowerCase().includes(q) ||
           (a.keyword || '').toLowerCase().includes(q) ||
           String(a.audience_id || '').includes(q);
  });
  renderBcAudienceList(filtered);
}

function selectBcAudience(audienceId) {
  _selectedAudience = _broadcastAudienceData.find(function(a) { return String(a.audience_id) === String(audienceId); });
  if (!_selectedAudience) return;

  document.querySelectorAll('.bc-audience-item').forEach(function(el) { el.classList.remove('selected'); });
  var item = document.getElementById('bc-aud-' + audienceId);
  if (item) item.classList.add('selected');

  var info = document.getElementById('bc-target-info');
  if (info) {
    var name = _selectedAudience.name || _selectedAudience.keyword || audienceId;
    info.innerHTML =
      '<span class="bc-target-label">目標受眾：</span>' +
      '<strong>' + escHtml(name) + '</strong>' +
      '<span class="bc-target-count">（預計推播 <strong>' + (_selectedAudience.count || 0) + '</strong> 人）</span>';
    info.className = 'bc-target-info selected';
  }

  var sendBtn = document.getElementById('bc-send-btn');
  if (sendBtn) sendBtn.disabled = false;
}

function addBcMessage() {
  if (_bcMessages.length >= BC_MAX_MESSAGES) {
    showToast('最多只能加 ' + BC_MAX_MESSAGES + ' 則訊息', 'warning');
    return;
  }
  var id = Date.now();
  _bcMessages.push({ id: id, type: 'text', text: '', originalContentUrl: '', previewImageUrl: '', flexJson: '' });
  renderBcMessages();
}

function removeBcMessage(id) {
  if (_bcMessages.length <= 1) {
    showToast('至少需要 1 則訊息', 'warning');
    return;
  }
  _bcMessages = _bcMessages.filter(function(m) { return m.id !== id; });
  renderBcMessages();
}

function renderBcMessages() {
  var container = document.getElementById('bc-messages-container');
  if (!container) return;

  container.innerHTML = _bcMessages.map(function(m, idx) {
    return '<div class="bc-msg-block" id="bc-msg-' + m.id + '">' +
      '<div class="bc-msg-header">' +
        '<span class="bc-msg-index">訊息 ' + (idx + 1) + '</span>' +
        '<div class="bc-msg-type-tabs">' +
          '<button class="bc-type-tab' + (m.type === 'text'  ? ' active' : '') + '" onclick="setBcMsgType(' + m.id + ',\'text\')">文字</button>' +
          '<button class="bc-type-tab' + (m.type === 'image' ? ' active' : '') + '" onclick="setBcMsgType(' + m.id + ',\'image\')">圖片</button>' +
          '<button class="bc-type-tab' + (m.type === 'flex'  ? ' active' : '') + '" onclick="setBcMsgType(' + m.id + ',\'flex\')">Flex</button>' +
        '</div>' +
        '<button class="bc-msg-remove" onclick="removeBcMessage(' + m.id + ')" title="移除此訊息">✕</button>' +
      '</div>' +
      '<div class="bc-msg-body">' + renderMsgInput(m) + '</div>' +
    '</div>';
  }).join('');

  var addBtn = document.getElementById('add-msg-btn');
  if (addBtn) addBtn.disabled = _bcMessages.length >= BC_MAX_MESSAGES;
}

function renderMsgInput(m) {
  if (m.type === 'text') {
    return '<textarea class="bc-textarea" rows="4" placeholder="輸入文字訊息…" ' +
      'oninput="saveBcMsgValue(' + m.id + ',\'text\',this.value)">' + escHtml(m.text || '') + '</textarea>';
  }
  if (m.type === 'image') {
    return '' +
      '<div class="bc-input-group">' +
        '<label>原始圖片 URL（需為公開 https）</label>' +
        '<input type="text" class="bc-input" placeholder="https://…/image.jpg" value="' + escHtml(m.originalContentUrl || '') + '" ' +
          'oninput="saveBcMsgValue(' + m.id + ',\'originalContentUrl\',this.value)">' +
      '</div>' +
      '<div class="bc-input-group">' +
        '<label>縮圖 URL（可與原始相同）</label>' +
        '<input type="text" class="bc-input" placeholder="https://…/thumb.jpg" value="' + escHtml(m.previewImageUrl || '') + '" ' +
          'oninput="saveBcMsgValue(' + m.id + ',\'previewImageUrl\',this.value)">' +
      '</div>';
  }
  if (m.type === 'flex') {
    return '' +
      '<div class="bc-flex-toolbar">' +
        '<a href="' + FLEX_SIMULATOR_URL + '" target="_blank">🔗 LINE Flex Simulator</a>' +
        '<button onclick="openFlexTemplateModal(' + m.id + ')">📋 套用範本</button>' +
      '</div>' +
      '<textarea class="bc-textarea bc-textarea-mono" rows="10" id="flex-textarea-' + m.id + '" ' +
        'placeholder=\'{"type":"bubble","body":{…}}\' ' +
        'oninput="saveBcMsgValue(' + m.id + ',\'flexJson\',this.value)">' + escHtml(m.flexJson || '') + '</textarea>' +
      '<div class="bc-flex-hint">貼上 Flex Message Simulator 產生的 JSON，或套用上方範本後修改</div>';
  }
  return '';
}

// 5g-5b：三個類型按鈕（文字／圖片／Flex）點哪個切到哪個；
// 原本是「再點一次目前類型才切回文字」，畫面上沒有文字按鈕，使用者看不出來
function setBcMsgType(id, type) {
  var m = _bcMessages.find(function(m) { return m.id === id; });
  if (!m || m.type === type) return;
  m.type = type;
  renderBcMessages();
}

function saveBcMsgValue(id, key, value) {
  var m = _bcMessages.find(function(m) { return m.id === id; });
  if (m) m[key] = value;
}

var _flexTemplateTargetId = null;

function openFlexTemplateModal(msgId) {
  _flexTemplateTargetId = msgId;
  openModal('flexTemplateModal');
}

function applyFlexTemplate(templateIdx) {
  var tpl = FLEX_TEMPLATES[templateIdx];
  if (!tpl || _flexTemplateTargetId === null) return;
  var m = _bcMessages.find(function(m) { return m.id === _flexTemplateTargetId; });
  if (m) {
    m.flexJson = tpl.json;
    renderBcMessages();
  }
  closeModal('flexTemplateModal');
  showToast('已套用範本「' + tpl.label + '」，可繼續修改', 'success');
}

async function submitBroadcast() {
  if (!_selectedAudience) {
    showToast('請先選擇受眾', 'warning');
    return;
  }

  var messages = [];
  for (var i = 0; i < _bcMessages.length; i++) {
    var m = _bcMessages[i];
    if (m.type === 'text') {
      var text = (m.text || '').trim();
      if (!text) { showToast('第 ' + (i + 1) + ' 則文字訊息不能為空', 'warning'); return; }
      messages.push({ type: 'text', text: text });
    } else if (m.type === 'image') {
      var orig = (m.originalContentUrl || '').trim();
      var prev = (m.previewImageUrl || '').trim();
      if (!orig || !prev) { showToast('第 ' + (i + 1) + ' 則圖片 URL 不能為空', 'warning'); return; }
      messages.push({ type: 'image', originalContentUrl: orig, previewImageUrl: prev });
    } else if (m.type === 'flex') {
      var contents;
      try { contents = JSON.parse(m.flexJson || ''); }
      catch (e) { showToast('第 ' + (i + 1) + ' 則 Flex JSON 格式錯誤', 'error'); return; }
      messages.push({ type: 'flex', altText: '推播訊息', contents: contents });
    }
  }

  if (!messages.length) { showToast('請至少編輯一則訊息', 'warning'); return; }

  var name = _selectedAudience.name || _selectedAudience.keyword || _selectedAudience.audience_id;

  await confirmAndRun(
    '確定要推播給「' + name + '」受眾嗎？\n受眾共 ' + (_selectedAudience.count || 0) + ' 人（已封鎖或在黑名單的用戶會自動略過）。',
    async function() {
      var sendBtn = document.getElementById('bc-send-btn');
      if (sendBtn) sendBtn.disabled = true;

      var res = await apiCall({
        action: 'broadcastToAudience',
        audience_id: _selectedAudience.audience_id,
        messages: messages
      });

      if (sendBtn) sendBtn.disabled = false;

      if (res.success) {
        var d = res.data;
        if (d.fail > 0) showToast('推播未全部完成：' + d.message, 'error');
        else showToast('✅ 推播完成！' + d.message, 'success');
        loadBroadcastLog();
      } else {
        showToast(res.message || '推播失敗', 'error');
      }
    }
  );
}

async function loadBroadcastLog() {
  var el = document.getElementById('bc-log-table');
  if (!el) return;
  el.innerHTML = '<div class="loading">載入中...</div>';

  var res = await apiCall({ action: 'getBroadcastLog' });
  if (!res.success) {
    // 5g-5b FE-C：原本讀取失敗也顯示「尚無推播紀錄」
    el.innerHTML = '<div class="empty">載入失敗：' + escHtml(res.message || '') + '</div>';
    return;
  }
  var list = (res.data && res.data.list) || [];
  if (!list.length) {
    el.innerHTML = '<div class="empty">尚無推播紀錄</div>';
    return;
  }

  el.innerHTML =
    '<table>' +
      '<thead>' +
        '<tr>' +
          '<th>時間</th><th>受眾ID</th><th>訊息摘要</th>' +
          '<th>總人數</th><th>成功</th><th>失敗</th>' +
        '</tr>' +
      '</thead>' +
      '<tbody>' +
        list.map(function(r) {
          return '<tr>' +
            '<td style="white-space:nowrap;">' + escHtml(formatDateTimeText(r.time)) + '</td>' +
            '<td class="uid-cell">' + escHtml(r.audience_id) + '</td>' +
            '<td>' + escHtml(r.msg_summary) + '</td>' +
            '<td>' + (r.total || 0) + '</td>' +
            '<td class="bc-num-success">' + (r.success || 0) + '</td>' +
            '<td class="' + (r.fail > 0 ? 'bc-num-fail' : '') + '">' + (r.fail || 0) + '</td>' +
          '</tr>';
        }).join('') +
      '</tbody>' +
    '</table>';
}
