import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const PROVINCES = ['Adana','Adıyaman','Afyonkarahisar','Ağrı','Aksaray','Amasya','Ankara','Antalya','Ardahan','Artvin','Aydın','Balıkesir','Bartın','Batman','Bayburt','Bilecik','Bingöl','Bitlis','Bolu','Burdur','Bursa','Çanakkale','Çankırı','Çorum','Denizli','Diyarbakır','Düzce','Edirne','Elazığ','Erzincan','Erzurum','Eskişehir','Gaziantep','Giresun','Gümüşhane','Hakkâri','Hatay','Iğdır','Isparta','İstanbul','İzmir','Kahramanmaraş','Karabük','Karaman','Kars','Kastamonu','Kayseri','Kırıkkale','Kırklareli','Kırşehir','Kilis','Kocaeli','Konya','Kütahya','Malatya','Manisa','Mardin','Mersin','Muğla','Muş','Nevşehir','Niğde','Ordu','Osmaniye','Rize','Sakarya','Samsun','Siirt','Sinop','Sivas','Şanlıurfa','Şırnak','Tekirdağ','Tokat','Trabzon','Tunceli','Uşak','Van','Yalova','Yozgat','Zonguldak'];

const CATEGORIES = [
  ['Taze meyve ve sebze', '🍎'], ['Doğadan toplanan', '🌿'], ['Kuruyemiş', '🌰'],
  ['Kuru meyve ve sebze', '🍇'], ['Bakliyat ve tahıl', '🌾'], ['Bal ve arı ürünleri', '🍯'],
  ['Pekmez, reçel, salça', '🫙'], ['Zeytin ve zeytinyağı', '🫒'], ['Süt ürünleri', '🧀'],
  ['Baharat ve bitki', '🌶️'], ['Diğer', '🧺'],
];
const ICON = Object.fromEntries(CATEGORIES);
const PAGE = 15;
const MAX_PHOTOS = 6;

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
  toastTimer = setTimeout(() => (t.hidden = true), 4500);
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
  const cameFromLink = /access_token|refresh_token|type=magiclink/.test(location.hash);
  let linkToastShown = false;
  // Bu geri çağrımın içinde Supabase'e bekleyerek istek atılmaz; ertelenir.
  sb.auth.onAuthStateChange((event, session) => {
    user = session?.user ?? null;
    updateMenu();
    setTimeout(refreshAdmin, 0);
    if (event === 'SIGNED_IN' && user) {
      const dlg = $('#dlg-auth');
      if (dlg.open) dlg.close();
      if (cameFromLink && !linkToastShown) {
        linkToastShown = true;
        toast('Giriş yapıldı. Hoş geldiniz!');
        history.replaceState(null, '', location.pathname + location.search);
      }
    }
  });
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
$('#brand').addEventListener('click', (e) => { e.preventDefault(); resetAll(); });

/* ---------- Giriş (e-posta kodu / bağlantısı) ---------- */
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
  const { error } = await sb.auth.signInWithOtp({
    email: pendingEmail,
    options: { shouldCreateUser: true, emailRedirectTo: location.origin + '/' },
  });
  btn.disabled = false;
  if (error) { toast('Mail gönderilemedi: ' + error.message); return; }
  $('#code-hint').textContent = pendingEmail + ' adresine bir giriş kodu gönderdik. Maildeki kodu aşağıya yazın ya da mailin içindeki bağlantıya basın. Mail gelmediyse gereksiz (spam) klasörüne bakın.';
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

/* ---------- Yardımcılar ---------- */
function photosOf(r) {
  if (Array.isArray(r.images) && r.images.length) return r.images;
  return r.image_url ? [r.image_url] : [];
}
function priceText(r) {
  return r.price == null ? 'Pazarlıklı' : `${Number(r.price).toLocaleString('tr-TR')} ₺ / ${r.unit || 'kg'}`;
}
function where(r) { return r.district ? `${r.district}, ${r.province}` : r.province; }
function fullPlace(r) { return (r.address ? r.address + ', ' : '') + where(r); }
function ago(iso) {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  if (days <= 0) return 'Bugün';
  if (days === 1) return 'Dün';
  if (days < 7) return days + ' gün önce';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}
function fullDate(iso) {
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}
function pathFromUrl(url) {
  const i = (url || '').indexOf('/ilan-foto/');
  return i > -1 ? decodeURIComponent(url.slice(i + 11)) : null;
}
async function removeImages(r) {
  const paths = photosOf(r).map(pathFromUrl).filter(Boolean);
  if (paths.length) await sb.storage.from('ilan-foto').remove(paths);
}

/* ---------- Kategoriler, arama, filtre ---------- */
const EMPTY = { q: '', category: '', province: '', district: '', pmin: '', pmax: '', photo: false, sort: 'new' };
let filters = { ...EMPTY };
let offset = 0;

function clean(s) { return s.replace(/[,()%*\\_]/g, ' ').trim(); }

function renderCats() {
  const go = (c) => (e) => { e.preventDefault(); filters.category = c; renderCats(); run(true); };
  $('#cats').replaceChildren(
    h('a', { href: '#', class: filters.category ? '' : 'on', onclick: go('') }, 'Tümü'),
    ...CATEGORIES.map(([n, i]) => h('a', { href: '#', class: filters.category === n ? 'on' : '', onclick: go(n) }, i + ' ' + n)),
  );
}

function row(r) {
  const imgs = photosOf(r);
  return h('button', { class: 'li', type: 'button', onclick: () => openDetail(r) },
    h('div', { class: 'pic' }, imgs.length ? h('img', { src: imgs[0], alt: r.title, loading: 'lazy' }) : (ICON[r.category] || '🧺')),
    h('div', { class: 'body' },
      h('h3', {}, r.title),
      r.description && h('p', { class: 'desc' }, r.description),
      h('div', { class: 'place' }, '📍 ' + where(r) + (imgs.length > 1 ? ` · 📷 ${imgs.length}` : '') + (r.lat != null ? ' · 🗺️ Haritada' : '')),
    ),
    h('div', { class: 'side' },
      h('span', { class: 'price' }, priceText(r)),
      h('span', { class: 'when' }, ago(r.created_at)),
    ));
}

async function loadListings(reset) {
  if (!sb) return;
  if (reset) { offset = 0; $('#list').replaceChildren(); }
  let q = sb.from('tb_listings').select('*', { count: 'exact' }).eq('status', 'active');
  if (filters.sort === 'asc') q = q.order('price', { ascending: true, nullsFirst: false });
  else if (filters.sort === 'desc') q = q.order('price', { ascending: false, nullsFirst: false });
  q = q.order('created_at', { ascending: false }).range(offset, offset + PAGE - 1);
  const t = clean(filters.q);
  if (t) q = q.or(`title.ilike.%${t}%,description.ilike.%${t}%,category.ilike.%${t}%`);
  if (filters.category) q = q.eq('category', filters.category);
  if (filters.province) q = q.eq('province', filters.province);
  const d = clean(filters.district);
  if (d) q = q.ilike('district', `%${d}%`);
  if (filters.pmin !== '') q = q.gte('price', Number(filters.pmin));
  if (filters.pmax !== '') q = q.lte('price', Number(filters.pmax));
  if (filters.photo) q = q.not('image_url', 'is', null);
  const { data, error, count } = await q;
  if (error) { toast('İlanlar yüklenemedi.'); return; }
  for (const r of data) $('#list').append(row(r));
  offset += data.length;
  if (reset) $('#count').textContent = (count ?? 0) + ' ilan';
  $('#more').hidden = data.length < PAGE;
  $('#empty').hidden = $('#list').children.length > 0;
}

function run(scroll) {
  const any = filters.q || filters.province || filters.district || filters.pmin !== '' || filters.pmax !== '' || filters.photo;
  $('#results-title').textContent = filters.category || (any ? 'Arama sonuçları' : 'Son ilanlar');
  return loadListings(true).then(() => {
    if (scroll) $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function resetAll() {
  filters = { ...EMPTY };
  $('#q').value = ''; $('#province').value = ''; $('#district').value = '';
  $('#pmin').value = ''; $('#pmax').value = ''; $('#onlyphoto').checked = false; $('#sort').value = 'new';
  renderCats();
  run(false);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$('#search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (needSetup()) return;
  filters.q = $('#q').value;
  run(true);
});
$('#filter-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (needSetup()) return;
  filters.province = $('#province').value;
  filters.district = $('#district').value;
  filters.pmin = $('#pmin').value;
  filters.pmax = $('#pmax').value;
  filters.photo = $('#onlyphoto').checked;
  $('#filters').classList.remove('open');
  $('#btn-filters').setAttribute('aria-expanded', 'false');
  run(true);
});
$('#reset').addEventListener('click', resetAll);
$('#sort').addEventListener('change', () => { filters.sort = $('#sort').value; run(false); });
$('#btn-filters').addEventListener('click', () => {
  const open = $('#filters').classList.toggle('open');
  $('#btn-filters').setAttribute('aria-expanded', String(open));
});
$('#more').addEventListener('click', () => loadListings(false));

/* ---------- İlan detayı ---------- */
function waLink(r) {
  const text = encodeURIComponent(`Merhaba, TarladanBahçeden'deki "${r.title}" ilanınız için yazıyorum.`);
  return `https://wa.me/${r.phone}?text=${text}`;
}
function mapBlock(r) {
  const lat = Number(r.lat), lng = Number(r.lng);
  const has = r.lat != null && r.lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  const q = encodeURIComponent(fullPlace(r) + ', Türkiye');
  const href = has
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : `https://www.google.com/maps/search/?api=1&query=${q}`;
  let map = null;
  if (has) {
    const d = 0.01;
    const bbox = [lng - d, lat - d, lng + d, lat + d].join(',');
    map = h('iframe', {
      class: 'map', loading: 'lazy', title: 'Konum haritası', referrerpolicy: 'no-referrer',
      src: `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat}%2C${lng}`,
    });
  }
  return h('div', { class: 'mapbox' }, map,
    h('a', { class: 'btn ghost wide', href, target: '_blank', rel: 'noopener noreferrer' }, has ? '🧭 Yol tarifi al' : '🗺️ Haritada göster'));
}

function openDetail(r) {
  const imgs = photosOf(r);
  let gallery = null;
  if (imgs.length) {
    const main = h('img', { class: 'detail-img', src: imgs[0], alt: r.title });
    gallery = h('div', { class: 'gallery' }, main,
      imgs.length > 1 && h('div', { class: 'thumbs' },
        imgs.map((u, i) => h('button', {
          type: 'button', class: 'thumb' + (i === 0 ? ' on' : ''), 'aria-label': 'Fotoğraf ' + (i + 1),
          onclick: (e) => {
            main.src = u;
            e.currentTarget.parentElement.querySelectorAll('.thumb').forEach((b) => b.classList.remove('on'));
            e.currentTarget.classList.add('on');
          },
        }, h('img', { src: u, alt: '' })))));
  }
  $('#d-heading').textContent = r.title;
  $('#d-body').replaceChildren(
    gallery,
    h('div', { class: 'detail-price' }, priceText(r)),
    h('dl', { class: 'info' },
      h('dt', {}, 'İlan tarihi'), h('dd', {}, fullDate(r.created_at)),
      h('dt', {}, 'Kategori'), h('dd', {}, r.category),
      h('dt', {}, 'İl / ilçe'), h('dd', {}, where(r)),
      r.address && h('dt', {}, 'Adres tarifi'), r.address && h('dd', {}, r.address),
      h('dt', {}, 'Üretici'), h('dd', {}, r.seller_name),
    ),
    mapBlock(r),
    r.description && h('p', { class: 'detail-desc' }, r.description),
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

let photoFiles = [];
let previewUrls = [];
function renderPreview() {
  previewUrls.forEach((u) => URL.revokeObjectURL(u));
  previewUrls = photoFiles.map((f) => URL.createObjectURL(f));
  $('#photo-preview').replaceChildren(...previewUrls.map((u, i) =>
    h('div', { class: 'pv' }, h('img', { src: u, alt: 'Seçilen fotoğraf ' + (i + 1) }),
      h('button', { type: 'button', class: 'pv-x', 'aria-label': 'Kaldır', onclick: () => { photoFiles.splice(i, 1); renderPreview(); } }, '×'))));
  $('#photo-count').textContent = photoFiles.length ? `${photoFiles.length} / ${MAX_PHOTOS} fotoğraf seçildi. İlk fotoğraf kapak olur.` : '';
}
$('#p-photo').addEventListener('change', () => {
  const picked = [...$('#p-photo').files].filter((f) => f.type.startsWith('image/'));
  let all = photoFiles.concat(picked);
  if (all.length > MAX_PHOTOS) { toast(`En fazla ${MAX_PHOTOS} fotoğraf ekleyebilirsiniz.`); all = all.slice(0, MAX_PHOTOS); }
  photoFiles = all;
  $('#p-photo').value = '';
  renderPreview();
});

let pin = null;
function setPin(p) {
  pin = p;
  $('#pin-status').textContent = p ? `📍 Konum işaretlendi (${p.lat.toFixed(5)}, ${p.lng.toFixed(5)})` : 'Konum işaretlenmedi.';
  $('#pin-clear').hidden = !p;
}
$('#pin-btn').addEventListener('click', () => {
  if (!navigator.geolocation) { toast('Tarayıcınız konum özelliğini desteklemiyor.'); return; }
  $('#pin-status').textContent = 'Konum alınıyor…';
  navigator.geolocation.getCurrentPosition(
    (pos) => setPin({ lat: Number(pos.coords.latitude.toFixed(5)), lng: Number(pos.coords.longitude.toFixed(5)) }),
    (err) => { setPin(null); toast(err.code === 1 ? 'Konum izni verilmedi. Tarayıcı ayarlarından konuma izin verin.' : 'Konum alınamadı, tekrar deneyin.'); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  );
});
$('#pin-clear').addEventListener('click', () => { setPin(null); $('#pin-text').value = ''; });

// "36.2105, 36.4872", "36,2105 36,4872" ya da @36.2,36.4 içeren Google Haritalar bağlantısı
function parseCoords(text) {
  const t = (text || '').trim();
  let m = t.match(/(-?\d{1,3}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/);
  if (!m) m = t.match(/(-?\d{1,3},\d+)\s+(-?\d{1,3},\d+)/);
  if (!m) return null;
  const lat = Number(m[1].replace(',', '.')), lng = Number(m[2].replace(',', '.'));
  if (!(lat >= 35.5 && lat <= 42.5 && lng >= 25.5 && lng <= 45)) return null;
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}
$('#pin-apply').addEventListener('click', () => {
  const raw = $('#pin-text').value;
  const p = parseCoords(raw);
  if (!p) {
    toast(/goo\.gl|maps\.app/.test(raw)
      ? 'Kısa bağlantı çözülemez. Haritalar\'da yere uzun basıp koordinatı kopyalayın.'
      : 'Koordinat okunamadı. Örnek: 36.2105, 36.4872 (Türkiye içinde olmalı).');
    return;
  }
  setPin(p);
});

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
  const uploaded = [];
  try {
    const urls = [];
    for (const file of photoFiles) {
      const blob = await compress(file);
      const path = `${user.id}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('ilan-foto').upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw new Error('Fotoğraf yüklenemedi: ' + up.error.message);
      uploaded.push(path);
      urls.push(sb.storage.from('ilan-foto').getPublicUrl(path).data.publicUrl);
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
      image_url: urls[0] || null,
      images: urls,
      address: $('#p-address').value.trim() || null,
      lat: pin ? pin.lat : null,
      lng: pin ? pin.lng : null,
    });
    if (error) throw new Error(error.message);
    $('#form-post').reset();
    $('#p-province').value = '';
    photoFiles = []; renderPreview(); setPin(null); $('#pin-text').value = '';
    $('#dlg-post').close();
    toast('İlanınız yayında.');
    run(false);
  } catch (ex) {
    if (uploaded.length) await sb.storage.from('ilan-foto').remove(uploaded);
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
      h('div', {}, h('b', {}, r.title, ' ', r.status !== 'active' && h('span', { class: 'badge off' }, 'Yönetici kaldırdı')),
        h('span', { class: 'tag' }, `${priceText(r)} · ${where(r)}`)),
      h('button', { class: 'btn danger', type: 'button', onclick: () => removeListing(r) }, 'Sil'),
    )));
}
async function removeListing(r) {
  if (!confirm(`"${r.title}" ilanı silinsin mi?`)) return;
  const { error } = await sb.from('tb_listings').delete().eq('id', r.id);
  if (error) { toast('Silinemedi.'); return; }
  await removeImages(r);
  toast('İlan silindi.');
  openMine(); run(false);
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
  const tab = (id, label) => h('button', { class: 'btn ghost small' + (adminTab === id ? ' on' : ''), type: 'button', onclick: () => { adminTab = id; renderAdmin(); } }, label);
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
          h('button', { class: 'btn ghost small', type: 'button', onclick: async () => { await sb.from('tb_listings').update({ status: 'hidden' }).eq('id', c.listing_id); await sb.from('tb_reports').delete().eq('id', c.id); toast('İlan kaldırıldı.'); renderAdmin(); run(false); } }, 'İlanı kaldır'),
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
        h('button', { class: 'btn ghost small', type: 'button', onclick: async () => { await sb.from('tb_listings').update({ status: off ? 'active' : 'hidden' }).eq('id', r.id); renderAdmin(); run(false); } }, off ? 'Yayına al' : 'Kaldır'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => adminDelete(r) }, 'Sil'),
      ));
  }));
}
async function adminDelete(r) {
  if (!confirm(`"${r.title}" kalıcı olarak silinsin mi?`)) return;
  const { error } = await sb.from('tb_listings').delete().eq('id', r.id);
  if (error) { toast('Silinemedi.'); return; }
  await removeImages(r);
  toast('İlan silindi.');
  renderAdmin(); run(false);
}

/* ---------- Başlangıç ---------- */
renderCats();
run(false);
