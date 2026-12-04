import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const PROVINCES = ['Adana','Adıyaman','Afyonkarahisar','Ağrı','Aksaray','Amasya','Ankara','Antalya','Ardahan','Artvin','Aydın','Balıkesir','Bartın','Batman','Bayburt','Bilecik','Bingöl','Bitlis','Bolu','Burdur','Bursa','Çanakkale','Çankırı','Çorum','Denizli','Diyarbakır','Düzce','Edirne','Elazığ','Erzincan','Erzurum','Eskişehir','Gaziantep','Giresun','Gümüşhane','Hakkâri','Hatay','Iğdır','Isparta','İstanbul','İzmir','Kahramanmaraş','Karabük','Karaman','Kars','Kastamonu','Kayseri','Kırıkkale','Kırklareli','Kırşehir','Kilis','Kocaeli','Konya','Kütahya','Malatya','Manisa','Mardin','Mersin','Muğla','Muş','Nevşehir','Niğde','Ordu','Osmaniye','Rize','Sakarya','Samsun','Siirt','Sinop','Sivas','Şanlıurfa','Şırnak','Tekirdağ','Tokat','Trabzon','Tunceli','Uşak','Van','Yalova','Yozgat','Zonguldak'];

const CATEGORIES = [
  ['Meyve', '🍎'], ['Sebze', '🥕'], ['Kuruyemiş', '🌰'], ['Bakliyat ve tahıl', '🌾'],
  ['Bal ve arı ürünleri', '🍯'], ['Pekmez, reçel, salça', '🫙'], ['Zeytin ve zeytinyağı', '🫒'],
  ['Süt ürünleri', '🧀'], ['Baharat ve kuru otlar', '🌿'], ['Diğer', '🧺'],
];
const ICON = Object.fromEntries(CATEGORIES);
const PAGE = 12;

const $ = (s, r = document) => r.querySelector(s);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 4000);
}

const configured = SUPABASE_URL && !SUPABASE_URL.includes('BURAYA') && SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.includes('BURAYA');
$('#setup-warning').hidden = configured;
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

/* ---------- Seçenek listeleri ---------- */
for (const p of PROVINCES) {
  $('#province').append(h('option', { value: p }, p));
  $('#p-province').append(h('option', { value: p }, p));
}
$('#p-province').prepend(h('option', { value: '', selected: '', disabled: '' }, 'Seçin'));
$('#p-province').value = '';
for (const [name] of CATEGORIES) $('#p-category').append(h('option', { value: name }, name));

/* ---------- Oturum ---------- */
let user = null;
let admin = false;
function updateMenu() {
  $('#menu-auth').textContent = user ? 'Çıkış yap' : 'Giriş yap';
  $('#menu-admin').hidden = !admin;
}
async function refreshAdmin() {
  admin = false;
  if (user) {
    const { data } = await sb.rpc('tb_is_admin');
    admin = data === true;
  }
  updateMenu();
}
if (sb) {
  sb.auth.getSession().then(({ data }) => { user = data.session?.user ?? null; updateMenu(); refreshAdmin(); });
  // Bu geri çağrımın içinde Supabase'e bekleyerek istek atılmaz; ertelenir.
  sb.auth.onAuthStateChange((_e, session) => { user = session?.user ?? null; updateMenu(); setTimeout(refreshAdmin, 0); });
}

function needSetup() {
  if (!sb) { toast('Önce config.js dosyasını doldurun.'); return true; }
  return false;
}

/* ---------- Menü ---------- */
const menu = $('#menu');
$('#btn-menu').addEventListener('click', () => {
  menu.hidden = !menu.hidden;
  $('#btn-menu').setAttribute('aria-expanded', String(!menu.hidden));
});
document.addEventListener('click', (e) => {
  if (!menu.hidden && !e.target.closest('#menu') && !e.target.closest('#btn-menu')) menu.hidden = true;
});
menu.addEventListener('click', async (e) => {
  const a = e.target.closest('a[data-go]');
  if (!a) return;
  e.preventDefault();
  menu.hidden = true;
  const go = a.dataset.go;
  if (go === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
  if (go === 'mine') openMine();
  if (go === 'admin') openAdmin();
  if (go === 'auth') {
    if (user) { await sb.auth.signOut(); toast('Çıkış yapıldı.'); }
    else openAuth();
  }
});
$('#brand').addEventListener('click', (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); });

/* ---------- Giriş (e-posta kodu) ---------- */
let pendingEmail = '';
let afterLogin = null;
function openAuth(next) {
  if (needSetup()) return;
  afterLogin = next || null;
  $('#form-email').hidden = false;
  $('#form-code').hidden = true;
  $('#dlg-auth').showModal();
}
$('#form-email').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true;
  pendingEmail = $('#auth-email').value.trim().toLowerCase();
  const { error } = await sb.auth.signInWithOtp({ email: pendingEmail, options: { shouldCreateUser: true } });
  btn.disabled = false;
  if (error) { toast('Kod gönderilemedi: ' + error.message); return; }
  $('#code-hint').textContent = pendingEmail + ' adresine gelen kodu yazın. Gelmediyse gereksiz (spam) klasörüne bakın.';
  $('#form-email').hidden = true;
  $('#form-code').hidden = false;
  $('#auth-code').value = '';
  $('#auth-code').focus();
});
$('#code-back').addEventListener('click', () => {
  $('#form-code').hidden = true;
  $('#form-email').hidden = false;
});
$('#form-code').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true;
  const { error } = await sb.auth.verifyOtp({ email: pendingEmail, token: $('#auth-code').value.trim(), type: 'email' });
  btn.disabled = false;
  if (error) { toast('Kod geçersiz ya da süresi dolmuş.'); return; }
  $('#dlg-auth').close();
  toast('Giriş yapıldı.');
  const fn = afterLogin; afterLogin = null;
  if (fn) fn();
});

/* ---------- Arama ve liste ---------- */
let filters = { q: '', province: '', district: '' };
let offset = 0;

function clean(s) { return s.replace(/[,()%*\\_]/g, ' ').trim(); }

async function loadListings(reset) {
  if (!sb) return;
  if (reset) { offset = 0; $('#grid').replaceChildren(); }
  let q = sb.from('tb_listings').select('*').eq('status', 'active')
    .order('created_at', { ascending: false }).range(offset, offset + PAGE - 1);
  const t = clean(filters.q);
  if (t) q = q.or(`title.ilike.%${t}%,description.ilike.%${t}%,category.ilike.%${t}%`);
  if (filters.province) q = q.eq('province', filters.province);
  const d = clean(filters.district);
  if (d) q = q.ilike('district', `%${d}%`);
  const { data, error } = await q;
  if (error) { toast('İlanlar yüklenemedi.'); return; }
  for (const row of data) $('#grid').append(card(row));
  offset += data.length;
  $('#more').hidden = data.length < PAGE;
  $('#empty').hidden = $('#grid').children.length > 0;
}

function priceText(r) {
  return r.price == null ? 'Pazarlıklı' : `${Number(r.price).toLocaleString('tr-TR')} ₺ / ${r.unit || 'kg'}`;
}
function where(r) { return r.district ? `${r.district}, ${r.province}` : r.province; }

function card(r) {
  return h('button', { class: 'item', type: 'button', onclick: () => openDetail(r) },
    r.image_url
      ? h('img', { src: r.image_url, alt: r.title, loading: 'lazy' })
      : h('div', { class: 'ph', 'aria-hidden': 'true' }, ICON[r.category] || '🧺'),
    h('div', { class: 'meta' },
      h('h3', {}, r.title),
      h('div', { class: 'price' }, priceText(r)),
      h('div', { class: 'tag' }, '📍 ' + where(r)),
    ));
}

$('#search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (needSetup()) return;
  filters = { q: $('#q').value, province: $('#province').value, district: $('#district').value };
  const any = filters.q || filters.province || filters.district;
  $('#results-title').textContent = any ? 'Arama sonuçları' : 'Son ilanlar';
  loadListings(true).then(() => $('#results').scrollIntoView({ behavior: 'smooth' }));
});
$('#more').addEventListener('click', () => loadListings(false));

async function loadStats() {
  if (!sb) return;
  const { count } = await sb.from('tb_listings').select('id', { count: 'exact', head: true }).eq('status', 'active');
  const { data } = await sb.from('tb_listings').select('province').eq('status', 'active').limit(1000);
  $('#stat-count').textContent = count ?? 0;
  $('#stat-prov').textContent = new Set((data || []).map((x) => x.province)).size;
}

/* ---------- İlan detayı ---------- */
function waLink(r) {
  const text = encodeURIComponent(`Merhaba, TarladanBahçeden'deki "${r.title}" ilanınız için yazıyorum.`);
  return `https://wa.me/${r.phone}?text=${text}`;
}
function openDetail(r) {
  $('#d-heading').textContent = r.title;
  $('#d-body').replaceChildren(
    r.image_url && h('img', { class: 'detail-img', src: r.image_url, alt: r.title }),
    h('div', { class: 'price' }, priceText(r)),
    h('div', { class: 'tag' }, `${r.category} · 📍 ${where(r)}`),
    r.description && h('p', { class: 'detail-desc' }, r.description),
    h('p', {}, h('b', {}, 'Üretici: '), r.seller_name),
    h('div', { class: 'detail-actions' },
      h('a', { class: 'btn call', href: 'tel:+' + r.phone }, '📞 Ara'),
      h('a', { class: 'btn wa', href: waLink(r), target: '_blank', rel: 'noopener noreferrer' }, 'WhatsApp'),
    ),
    h('button', { class: 'btn link', type: 'button', onclick: () => openReport(r) }, 'Bu ilanı bildir'),
  );
  $('#dlg-detail').showModal();
}

/* ---------- İlan verme ---------- */
$('#btn-post').addEventListener('click', () => {
  if (needSetup()) return;
  if (!user) { openAuth(openPost); return; }
  openPost();
});
function openPost() {
  $('#post-error').hidden = true;
  $('#dlg-post').showModal();
}

function normalizePhone(raw) {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('0090')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return /^90[0-9]{10}$/.test(d) && d[2] === '5' ? d : null;
}

async function compress(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Fotoğraf işlenemedi'))), 'image/jpeg', 0.82));
}

$('#form-post').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#post-error');
  err.hidden = true;
  const fail = (m) => { err.textContent = m; err.hidden = false; };
  if (!user) return fail('Oturum süresi dolmuş, lütfen tekrar giriş yapın.');

  const phone = normalizePhone($('#p-phone').value);
  if (!phone) return fail('Geçerli bir cep telefonu yazın (örn. 05XX XXX XX XX).');

  const btn = $('#post-submit');
  btn.disabled = true; btn.textContent = 'Yayınlanıyor…';
  try {
    let image_url = null;
    const file = $('#p-photo').files[0];
    if (file) {
      if (!file.type.startsWith('image/')) throw new Error('Lütfen bir fotoğraf seçin.');
      const blob = await compress(file);
      const path = `${user.id}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('ilan-foto').upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw new Error('Fotoğraf yüklenemedi: ' + up.error.message);
      image_url = sb.storage.from('ilan-foto').getPublicUrl(path).data.publicUrl;
    }
    const priceRaw = $('#p-price').value;
    const { error } = await sb.from('tb_listings').insert({
      title: $('#p-title').value.trim(),
      category: $('#p-category').value,
      description: $('#p-desc').value.trim() || null,
      price: priceRaw === '' ? null : Number(priceRaw),
      unit: $('#p-unit').value,
      province: $('#p-province').value,
      district: $('#p-district').value.trim() || null,
      seller_name: $('#p-seller').value.trim(),
      phone,
      image_url,
    });
    if (error) throw new Error(error.message);
    $('#form-post').reset();
    $('#p-province').value = '';
    $('#dlg-post').close();
    toast('İlanınız yayında.');
    loadListings(true); loadStats();
  } catch (ex) {
    fail(ex.message || 'Bir hata oluştu.');
  } finally {
    btn.disabled = false; btn.textContent = 'Yayınla';
  }
});

/* ---------- İlanlarım ---------- */
async function openMine() {
  if (needSetup()) return;
  if (!user) { openAuth(openMine); return; }
  const body = $('#mine-body');
  body.replaceChildren(h('p', { class: 'hint' }, 'Yükleniyor…'));
  $('#dlg-mine').showModal();
  const { data, error } = await sb.from('tb_listings').select('*').eq('user_id', user.id).order('created_at', { ascending: false });
  if (error) { body.replaceChildren(h('p', { class: 'error' }, 'İlanlar yüklenemedi.')); return; }
  if (!data.length) { body.replaceChildren(h('p', { class: 'hint' }, 'Henüz ilanınız yok.')); return; }
  body.replaceChildren(...data.map((r) =>
    h('div', { class: 'mine-row' },
      h('div', {}, h('b', {}, r.title), h('span', { class: 'tag' }, `${priceText(r)} · ${where(r)}`)),
      h('button', { class: 'btn danger', type: 'button', onclick: () => removeListing(r) }, 'Sil'),
    )));
}
async function removeListing(r) {
  if (!confirm(`"${r.title}" ilanı silinsin mi?`)) return;
  const { error } = await sb.from('tb_listings').delete().eq('id', r.id);
  if (error) { toast('Silinemedi.'); return; }
  if (r.image_url) {
    const i = r.image_url.indexOf('/ilan-foto/');
    if (i > -1) await sb.storage.from('ilan-foto').remove([decodeURIComponent(r.image_url.slice(i + 11))]);
  }
  toast('İlan silindi.');
  openMine(); loadListings(true); loadStats();
}

/* ---------- Şikâyet ---------- */
let reportTarget = null;
function openReport(r) {
  if (!user) { $('#dlg-detail').close(); openAuth(() => openReport(r)); return; }
  reportTarget = r;
  $('#report-title').textContent = r.title;
  $('#r-note').value = '';
  $('#dlg-detail').close();
  $('#dlg-report').showModal();
}
$('#form-report').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!reportTarget || !user) return;
  const btn = e.submitter; btn.disabled = true;
  const { error } = await sb.from('tb_reports').insert({
    listing_id: reportTarget.id,
    reason: $('#r-reason').value,
    note: $('#r-note').value.trim() || null,
  });
  btn.disabled = false;
  if (error) { toast('Gönderilemedi, lütfen tekrar deneyin.'); return; }
  $('#dlg-report').close();
  toast('Bildiriminiz yöneticiye iletildi. Teşekkürler.');
});

/* ---------- Yönetim ---------- */
let adminTab = 'listings';
async function openAdmin() {
  if (!admin) { toast('Bu bölüm yalnızca yöneticiler içindir.'); return; }
  $('#dlg-admin').showModal();
  renderAdmin();
}
async function renderAdmin() {
  const body = $('#admin-body');
  const tab = (id, label) => h('button', { class: 'btn ghost' + (adminTab === id ? ' on' : ''), type: 'button', onclick: () => { adminTab = id; renderAdmin(); } }, label);
  const tabs = h('div', { class: 'admin-tabs' }, tab('listings', 'İlanlar'), tab('reports', 'Şikâyetler'));
  body.replaceChildren(tabs, h('p', { class: 'hint' }, 'Yükleniyor…'));

  if (adminTab === 'reports') {
    const { data, error } = await sb.from('tb_reports').select('*, tb_listings(title, status)').order('created_at', { ascending: false }).limit(100);
    if (error) { body.replaceChildren(tabs, h('p', { class: 'error' }, 'Şikâyetler yüklenemedi.')); return; }
    if (!data.length) { body.replaceChildren(tabs, h('p', { class: 'hint' }, 'Şikâyet yok.')); return; }
    body.replaceChildren(tabs, ...data.map((c) =>
      h('div', { class: 'mine-row' },
        h('div', {}, h('b', {}, c.tb_listings?.title || '(silinmiş ilan)'),
          h('span', { class: 'tag' }, c.reason + (c.note ? ' — ' + c.note : ''))),
        h('div', { class: 'mine-actions' },
          h('button', { class: 'btn ghost', type: 'button', onclick: async () => { await sb.from('tb_listings').update({ status: 'hidden' }).eq('id', c.listing_id); await sb.from('tb_reports').delete().eq('id', c.id); toast('İlan kaldırıldı.'); renderAdmin(); loadListings(true); loadStats(); } }, 'İlanı kaldır'),
          h('button', { class: 'btn danger', type: 'button', onclick: async () => { await sb.from('tb_reports').delete().eq('id', c.id); renderAdmin(); } }, 'Yoksay'),
        ))));
    return;
  }

  const { data, error } = await sb.from('tb_listings').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) { body.replaceChildren(tabs, h('p', { class: 'error' }, 'İlanlar yüklenemedi.')); return; }
  if (!data.length) { body.replaceChildren(tabs, h('p', { class: 'hint' }, 'İlan yok.')); return; }
  body.replaceChildren(tabs, ...data.map((r) => {
    const off = r.status !== 'active';
    return h('div', { class: 'mine-row' },
      h('div', {}, h('b', {}, r.title, ' ', off && h('span', { class: 'badge off' }, 'Kaldırıldı')),
        h('span', { class: 'tag' }, `${r.seller_name} · ${where(r)} · 0${r.phone.slice(2)}`)),
      h('div', { class: 'mine-actions' },
        h('button', { class: 'btn ghost', type: 'button', onclick: async () => { await sb.from('tb_listings').update({ status: off ? 'active' : 'hidden' }).eq('id', r.id); renderAdmin(); loadListings(true); loadStats(); } }, off ? 'Yayına al' : 'Kaldır'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => adminDelete(r) }, 'Sil'),
      ));
  }));
}
async function adminDelete(r) {
  if (!confirm(`"${r.title}" kalıcı olarak silinsin mi?`)) return;
  const { error } = await sb.from('tb_listings').delete().eq('id', r.id);
  if (error) { toast('Silinemedi.'); return; }
  if (r.image_url) {
    const i = r.image_url.indexOf('/ilan-foto/');
    if (i > -1) await sb.storage.from('ilan-foto').remove([decodeURIComponent(r.image_url.slice(i + 11))]);
  }
  toast('İlan silindi.');
  renderAdmin(); loadListings(true); loadStats();
}

/* ---------- Başlangıç ---------- */
loadListings(true);
loadStats();
