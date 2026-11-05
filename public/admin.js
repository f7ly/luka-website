(() => {
  const $ = (selector) => document.querySelector(selector);
  let items = [];

  const loginView = $('#loginView');
  const dashboard = $('#dashboard');
  const editor = $('#editor');
  const logoutBtn = $('#logout');

  const request = async (url, opts = {}) => {
    const res = await fetch(url, { credentials: 'same-origin', ...opts });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الطلب');
    return data;
  };

  const val = (id) => $('#' + id).value;

  function showDashboard() {
    loginView.classList.add('hidden');
    dashboard.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');
    loadItems();
    loadSettings();
  }

  function hideDashboard() {
    loginView.classList.remove('hidden');
    dashboard.classList.add('hidden');
    logoutBtn.classList.add('hidden');
  }

  async function boot() {
    try {
      const session = await request('/api/session');
      if (session.authenticated) showDashboard();
    } catch {
      hideDashboard();
    }
  }

  $('#loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = $('#username').value.trim();
    const password = $('#password').value;
    $('#loginError').textContent = '';

    try {
      await request('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      showDashboard();
    } catch (error) {
      $('#loginError').textContent = error.message;
    }
  });

  $('#logout').addEventListener('click', async () => {
    try {
      await request('/api/logout', { method: 'POST' });
    } catch {}
    location.reload();
  });

  document.querySelectorAll('.tab').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab === button));
      const card = button.dataset.tab;
      $('#contentTab').classList.toggle('hidden', card !== 'content');
      $('#linksTab').classList.toggle('hidden', card !== 'links');
    });
  });

  $('#newItem').addEventListener('click', () => openEditor());
  $('#cancelEdit').addEventListener('click', () => editor.classList.add('hidden'));

  function openEditor(item = null) {
    $('#contentForm').reset();
    $('#itemId').value = item?.id || '';
    $('#kind').value = item?.kind || 'release';
    $('#title').value = item?.title || '';
    $('#description').value = item?.description || '';
    $('#externalUrl').value = item?.external_url || '';
    $('#artworkUrl').value = item?.artwork_url || '';
    $('#sortOrder').value = item?.sort_order ?? 0;
    $('#published').checked = item ? Number(item.published) !== 0 : true;
    $('#editorTitle').textContent = item ? 'تعديل المحتوى' : 'إضافة محتوى جديد';
    editor.classList.remove('hidden');
  }

  async function loadItems() {
    try {
      const data = await request('/api/admin/content');
      items = data.content || [];
      $('#totalCount').textContent = items.filter((x) => Number(x.published) !== 0).length;
      renderItems();
    } catch (error) {
      $('#items').innerHTML = '<div class="empty">تعذّر تحميل المحتوى.</div>';
      $('#formError').textContent = error.message;
    }
  }

  function renderItems() {
    if (!items.length) {
      $('#items').innerHTML = '<div class="empty">ما أضفت أي محتوى حتى الآن. ابدأ بإضافة أول إصدار أو مقطع.</div>';
      return;
    }

    const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

    $('#items').innerHTML = items.map((item) => {
      const title = esc(item.title || 'بدون عنوان');
      const kind = item.kind === 'release' ? 'أغنية' : 'مرئي';
      const visible = Number(item.published) !== 0 ? 'مُعروض' : 'مخفي';
      const media = item.file_url || item.external_url || item.artwork_url || '#';
      return `
        <article class="item-card panel">
          <div class="item-header">
            <div>
              <span class="badge">${kind}</span>
              <h3>${title}</h3>
            </div>
            <span class="status-pill">${visible}</span>
          </div>
          <p>${esc(item.description || 'لا يوجد وصف')}</p>
          <div class="item-meta">
            <a href="${esc(media)}" target="_blank" rel="noopener">عرض</a>
            <button class="ghost small" type="button" data-edit="${item.id}">تعديل</button>
            <button class="ghost danger small" type="button" data-delete="${item.id}">حذف</button>
          </div>
        </article>
      `;
    }).join('');

    $('#items').querySelectorAll('[data-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const current = items.find((item) => String(item.id) === button.dataset.edit);
        openEditor(current);
      });
    });

    $('#items').querySelectorAll('[data-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = Number(button.dataset.delete);
        try {
          await request(`/api/admin/content/${id}`, { method: 'DELETE' });
          loadItems();
        } catch (error) {
          $('#formError').textContent = error.message;
        }
      });
    });
  }

  $('#contentForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('#formError').textContent = '';

    const saveBtn = $('#saveItem');
    saveBtn.disabled = true;
    $('#uploadStatus').textContent = 'جارٍ حفظ المحتوى...';

    try {
      const id = $('#itemId').value;
      const payload = {
        kind: $('#kind').value,
        title: $('#title').value,
        description: $('#description').value,
        file_url: $('#fileUrl').value || '',
        external_url: $('#externalUrl').value,
        artwork_url: $('#artworkUrl').value,
        sort_order: Number($('#sortOrder').value) || 0,
        published: $('#published').checked ? 1 : 0
      };

      const fileInput = $('#mediaFile');
      if (fileInput.files && fileInput.files[0]) {
        const upload = await request('/api/admin/upload', {
          method: 'POST',
          body: (() => {
            const formData = new FormData();
            formData.append('file', fileInput.files[0]);
            return formData;
          })()
        });
        payload.file_url = upload.url || '';
        $('#uploadStatus').textContent = 'تم رفع الملف بنجاح';
      }

      if (id) {
        await request(`/api/admin/content/${id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } else {
        await request('/api/admin/content', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }

      editor.classList.add('hidden');
      $('#contentForm').reset();
      loadItems();
    } catch (error) {
      $('#formError').textContent = error.message;
    } finally {
      saveBtn.disabled = false;
      $('#uploadStatus').textContent = '';
    }
  });

  async function loadSettings() {
    try {
      const data = await request('/api/admin/settings');
      const settings = data.settings || {};
      for (const key of ['artist_name', 'artist_bio', 'youtube', 'instagram', 'x', 'apple_music']) {
        const el = $('#' + key);
        if (el) el.value = settings[key] || '';
      }
    } catch (error) {
      $('#settingsStatus').textContent = error.message;
    }
  }

  $('#settingsForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = {};
    for (const key of ['artist_name', 'artist_bio', 'youtube', 'instagram', 'x', 'apple_music']) {
      body[key] = $('#' + key).value;
    }

    try {
      await request('/api/admin/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      $('#settingsStatus').textContent = 'تم حفظ الروابط والهوية.';
    } catch (error) {
      $('#settingsStatus').textContent = error.message;
    }
  });

  boot();
})();
