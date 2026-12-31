// ============================================================
// 檔案：js/pages/myaccount.js
// 路徑：js/pages/myaccount.js
// 功能：客戶查看自己的帳號資訊（公司名稱、方案、到期日、店家介紹點數）
// ⚠️ 2026-11-14 第 4b 批：到期日改顯示「服務至」（到期日前一天，後端 serviceUntil）
// ⚠️ 2026-12-16 第 5g-5c 批：樣板字串改 + 串接（CODE_STYLE 第二節 6）；
//    標題列改 buildPageHeader＋ⓘ（原為 🪪 emoji 標題）；數字欄也經 escHtml
// ⚠️ 2026-12-31 決定 88：「推薦計畫／您的推薦碼」改為「介紹其他店家使用 J COSMOS／您的店家代碼」，避免和好友推薦碼混淆
// ⚠️ 2026-12-31 W87：讀到最新公司名稱時同步側邊欄（auth.js updateAuthCompanyName）
// ============================================================

async function loadMyAccount() {
  setContent('<div class="loading">載入帳號資訊...</div>');
  var res = await apiCall({ action: 'getClientInfo' });
  if (!res.success) {
    setContent('<div class="empty">載入失敗：' + escHtml(res.message || '') + '</div>');
    return;
  }
  updateAuthCompanyName(res.data);
  renderMyAccount(res.data);
}

function renderMyAccount(d) {
  var expireStyle = '';
  var expireHint  = '';
  if (d.isExpired) {
    expireStyle = 'color:#e74c3c;font-weight:600';
  } else if (d.daysLeft !== null && d.daysLeft <= 14) {
    expireStyle = 'color:#e67e22;font-weight:600';
    expireHint  = '　<span style="font-size:12px">（剩 ' + escHtml(d.daysLeft) + ' 天）</span>';
  }

  var infoHtml =
    '「服務至」是可以使用的最後一天。<br>' +
    '要續約或變更繳費方式，請到「訂閱方案」。';

  setContent(
    buildPageHeader('myaccount', infoHtml) +

    '<div class="card" style="max-width:520px;padding:24px">' +
      '<div style="font-size:15px;font-weight:600;margin-bottom:16px">基本資訊</div>' +
      '<div style="display:grid;grid-template-columns:100px 1fr;row-gap:12px;font-size:14px">' +
        '<div style="color:#888">公司名稱</div>' +
        '<div>' + escHtml(d.company_name || '-') + '</div>' +
        '<div style="color:#888">登入 Email</div>' +
        '<div>' + escHtml(d.email || '-') + '</div>' +
        '<div style="color:#888">目前方案</div>' +
        '<div><span style="background:' + _planColor(d.plan) + ';color:#fff;padding:2px 8px;border-radius:10px;font-size:11px">' + escHtml(planLabel(d.plan)) + '</span></div>' +
        '<div style="color:#888">服務至</div>' +
        '<div style="' + expireStyle + '">' + escHtml(d.serviceUntil || '-') + expireHint + '</div>' +
      '</div>' +
    '</div>' +

    '<div class="card" style="max-width:520px;padding:24px;margin-top:16px">' +
      '<div style="font-size:15px;font-weight:600;margin-bottom:16px">🎯 介紹其他店家使用 J COSMOS</div>' +
      '<div style="display:grid;grid-template-columns:100px 1fr;row-gap:12px;font-size:14px">' +
        '<div style="color:#888">您的店家代碼</div>' +
        '<div style="font-weight:600">' + escHtml(d.clientId) + '</div>' +
        '<div style="color:#888">介紹成功次數</div>' +
        '<div>' + escHtml(d.referral_count || 0) + ' 次</div>' +
        '<div style="color:#888">目前介紹點數</div>' +
        '<div style="font-weight:600;color:#f39c12">' + escHtml(d.referral_credit || 0) + ' 點</div>' +
      '</div>' +
      '<p style="font-size:12px;color:#aaa;margin-top:16px">將您的店家代碼提供給有興趣的店家，介紹成功後可獲得 J COSMOS 給您的點數，詳情請聯繫 J COSMOS。這和您的好友使用的「好友推薦碼」是兩回事。</p>' +
    '</div>'
  );
}
