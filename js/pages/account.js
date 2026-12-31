// js/pages/account.js
// ⚠️ 已套用 CODE_STYLE.md 規範：openModal/closeModal（取代動態建立 global-modal 容器）
// ⚠️ 注意：此頁面無對應的 loadAccount()，Modal 需確保 'globalModalRoot' 容器已存在於 index.html 主版面中
//    （建議在 index.html 的 <body> 內、router 容器之外，固定放一個 <div id="globalModalRoot"></div>）
// ⚠️ 2026-11-14 第 4d 批 F04：新密碼長度改用共用 passwordLengthError，輸入時即時提示（dom.js）
// ⚠️ 2026-12-30 第 4 批 W72：改密碼後目前裝置保持登入（後端本來就保留），並顯示後端回傳的實際訊息
// ⚠️ 2026-12-31 W86：新舊密碼相同時提示

function openChangePasswordModal() {
  var root = document.getElementById('globalModalRoot');
  if (!root) {
    var div = document.createElement('div');
    div.id = 'globalModalRoot';
    document.body.appendChild(div);
    root = div;
  }

  root.innerHTML =
    '<div class="modal-overlay" id="changePasswordModal" style="display:flex">' +
      '<div class="modal">' +
        '<h3>🔑 修改密碼</h3>' +
        '<div class="form-group">' +
          '<label>舊密碼</label>' +
          '<input id="cp-old" type="password" placeholder="輸入舊密碼">' +
        '</div>' +
        '<div class="form-group">' +
          '<label>新密碼</label>' +
          '<input id="cp-new" type="password" placeholder="至少 ' + CONFIG.MIN_PASSWORD_LEN + ' 個字元"' +
            ' oninput="updatePasswordLengthHint(\'cp-new\', \'cp-new-hint\')">' +
          '<div id="cp-new-hint" style="font-size:12px;margin-top:4px;color:#e67e22"></div>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>確認新密碼</label>' +
          '<input id="cp-confirm" type="password" placeholder="再輸入一次">' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn-cancel" onclick="closeGlobalModal()">取消</button>' +
          '<button class="btn btn-primary" onclick="submitChangePassword()">確認修改</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

async function submitChangePassword() {
  var oldPw     = document.getElementById('cp-old').value;
  var newPw     = document.getElementById('cp-new').value;
  var confirmPw = document.getElementById('cp-confirm').value;

  if (!oldPw || !newPw || !confirmPw) { showToast('請填寫所有欄位', 'error'); return; }
  if (newPw !== confirmPw) { showToast('新密碼兩次輸入不一致', 'error'); return; }
  if (newPw.trim() === oldPw.trim()) { showToast('新密碼不能和舊密碼相同', 'error'); return; }
  var lenErr = passwordLengthError(newPw);
  if (lenErr) { showToast(lenErr, 'error'); return; }

  var res = await apiCall({
    action:       'changePassword',
    old_password: oldPw,
    new_password: newPw
  });

  if (res.success) {
    var warning = res.data && res.data.warning;
    showToast(warning || (res.data && res.data.message) || '密碼已更新', warning ? 'error' : 'success');
    closeGlobalModal();
  } else {
    // ⚠️ 資安：修改失敗時清空欄位，避免密碼殘留在 DOM 中
    document.getElementById('cp-old').value     = '';
    document.getElementById('cp-new').value     = '';
    document.getElementById('cp-confirm').value = '';
    showToast(res.message || '修改失敗', 'error');
  }
}

function closeGlobalModal() {
  var root = document.getElementById('globalModalRoot');
  if (root) root.innerHTML = '';
}
