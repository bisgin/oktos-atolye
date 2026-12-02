// Kamera çizim arayüzü (yalnız ?kamera=1 ile açılır; sitede normal ziyaretçi görmez).
// Amaç: her durağın kadrajını (yatay ve dikey ekran ayrı) elle kurup kaydetmek, JSON olarak dışa vermek.
// Kamera sunumdan alınır: sahne çizim dışında dokunulmaz, tıklamalar araya girmez (kendi tutma katmanı var).
// Kayıt: tarayıcıda localStorage (oktos.kamera.v1) + "Dışa ver" (panoya kopyala, dosya indir).
// Birim mm, Z yukarı. Çıktı biçimi: { "<durak>": { "yatay": { pos, target, fov, not }, "dikey": { ... } } }
import { FOCUS, SHOTS, FOV } from './oda-yerler.js';

const ANAHTAR = 'oktos.kamera.v1';
const DURAKLAR = [
  ['intro', 'Giriş uçuşu'], ['main', 'Genel plan'], ['armut', 'Hakkımda (Biggie)'], ['kitaplik', 'Çalışmalarım'],
  ['oyunlar', 'Tamamlanan Projeler'], ['ekran', 'Ürünler / ekran'], ['masa', 'Masa'], ['buzdolabi', 'Buzdolabı'],
];

const oku = () => { try { return JSON.parse(localStorage.getItem(ANAHTAR) || '{}'); } catch { return {}; } };
const yaz = (v) => {
  try { localStorage.setItem(ANAHTAR, JSON.stringify(v)); } catch { /* özel pencere */ }
  // Sunucuya da gönder (arac/lan-serve.py yazar); sunucu yoksa sessizce geçer
  return fetch('/__kamera', { method: 'POST', body: JSON.stringify(v) }).then((r) => r.ok).catch(() => false);
};
const yuvarla = (a) => a.map((x) => Math.round(x));

export function kameraEditor(story) {
  const { camera } = story;
  const dbg = story.debug;
  // Fare paralaksı, nefes ve kenardan bakma kapalı: görülen kadraj kaydedilen kadraj olsun
  Object.assign(dbg.TUNE, { parallaxYaw: 0, parallaxPitch: 0, focusYaw: 0, focusPitch: 0, breathe: 0 });
  if (dbg.look) { dbg.look.speed = 0; dbg.look.edge = 0; }

  story.drive(true); // giriş uçuşu ve sunum kamerayı bırakır (giriş bitmemişse bitirir)
  let kayit = oku();
  let secili = 'main';
  const v0 = story.view();
  const durum = { pos: [...v0.pos], target: [...v0.target] };
  const tus = new Set();
  let hiz = 1;

  // ---- arayüz ----
  const css = document.createElement('style');
  css.textContent = `
  .kam-tut{position:fixed;inset:0;z-index:9000;touch-action:none;cursor:grab}
  .kam-tut:active{cursor:grabbing}
  body.kam-gizle .pin,body.kam-gizle .chip,body.kam-gizle .story-card,body.kam-gizle .story-copy,body.kam-gizle #liste-ac{visibility:hidden!important}
  .kam{position:fixed;top:8px;right:8px;z-index:9100;width:min(340px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;
    background:rgba(18,20,24,.92);color:#e8eaee;font:12px/1.4 system-ui,sans-serif;border:1px solid #3a3f4a;border-radius:10px;padding:10px;backdrop-filter:blur(6px)}
  .kam h3{margin:0 0 6px;font-size:13px}
  .kam button,.kam select,.kam input,.kam textarea{font:inherit;color:inherit;background:#2a2e37;border:1px solid #444a57;border-radius:6px;padding:5px 7px}
  .kam button{cursor:pointer}.kam button:hover{background:#363b47}
  .kam .sat{display:flex;gap:6px;margin:6px 0;flex-wrap:wrap;align-items:center}
  .kam .sat>*{flex:1 1 auto}
  .kam .say{display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:4px;align-items:center}
  .kam .say input{width:100%;min-width:0}
  .kam .kayit{color:#8bd48b}.kam .yok{color:#999}
  .kam .yon{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
  .kam .yon button{padding:9px 4px;touch-action:none;user-select:none}
  .kam textarea{width:100%;box-sizing:border-box;min-height:44px}
  .kam small{color:#9aa0ac}
  .kam-kapali .kam>*:not(.kam-baslik){display:none}
  .kam-baslik{display:flex;justify-content:space-between;align-items:center;cursor:pointer}
  .kam-kadraj{position:fixed;z-index:9050;pointer-events:none;border:1px dashed #ffd24a;display:none}`;
  document.head.appendChild(css);
  document.body.classList.add('kam-gizle');

  const tut = document.createElement('div');
  tut.className = 'kam-tut';
  document.body.appendChild(tut);

  const kp = document.createElement('div');
  kp.className = 'kam';
  kp.innerHTML = `
  <div class="kam-baslik"><h3>Kamera çizimi</h3><button data-a="kapa">daralt</button></div>
  <div class="sat"><select data-r="durak"></select><select data-r="yuva"><option value="yatay">yatay ekran</option><option value="dikey">dikey ekran</option></select></div>
  <div data-r="bilgi"></div>
  <div class="say"><span></span><b>x</b><b>y</b><b>z</b>
    <span>kamera</span><input data-r="p0" type="number" step="10"><input data-r="p1" type="number" step="10"><input data-r="p2" type="number" step="10">
    <span>baktığı nokta</span><input data-r="t0" type="number" step="10"><input data-r="t1" type="number" step="10"><input data-r="t2" type="number" step="10"></div>
  <div class="sat"><label>Görüş açısı <b data-r="fov"></b>° (ekran oranına göre sabit)</label></div>
  <div class="yon">
    <button data-h="sol">sol</button><button data-h="ileri">ileri</button><button data-h="sag">sağ</button>
    <button data-h="don-sol">sola dön</button><button data-h="geri">geri</button><button data-h="don-sag">sağa dön</button>
    <button data-h="asagi">aşağı</button><button data-h="bak-yukari">yukarı bak</button><button data-h="yukari">yukarı</button>
    <button data-h="bak-asagi">aşağı bak</button><span></span><span></span>
  </div>
  <div class="sat"><small>Fare: sürükle = bakış, Shift+sürükle = kaydır, tekerlek = ileri/geri, W A S D = hareket, Q E = alçal/yüksel, Shift = hızlı. Dokunmatik: bir parmak bakış, iki parmak sıkıştırma ileri/geri.</small></div>
  <div class="sat"><label>Hız <input data-r="hiz" type="range" min="0.2" max="4" step="0.1" value="1"></label></div>
  <textarea data-r="not" placeholder="Not: bu kadraj için ne istediğini yaz (ör. rafın üstü görünsün, kart örtmesin)"></textarea>
  <div class="sat"><button data-a="kaydet">Bu kadrajı kaydet</button><button data-a="git">Kayıtlıya git</button><button data-a="varsayilan">Şimdiki site kadrajı</button></div>
  <div class="sat"><button data-a="sil">Kaydı sil</button><button data-a="arayuz">Site arayüzünü göster/gizle</button></div>
  <div class="sat"><button data-a="kopyala">JSON'u panoya kopyala</button><button data-a="indir">JSON indir</button><button data-a="iceri">JSON yükle</button></div>
  <div data-r="ozet"></div>`;
  document.body.appendChild(kp);
  const $ = (s) => kp.querySelector(`[data-r="${s}"]`);

  const sel = $('durak');
  sel.innerHTML = DURAKLAR.map(([id, ad]) => `<option value="${id}">${ad}</option>`).join('');
  sel.value = secili;
  const yuvaSel = $('yuva');
  const autoYuva = () => (camera.aspect < 0.9 ? 'dikey' : 'yatay');
  yuvaSel.value = autoYuva();

  // ---- kamera durumu ----
  const bak = () => {
    const f = [durum.target[0] - durum.pos[0], durum.target[1] - durum.pos[1], durum.target[2] - durum.pos[2]];
    const L = Math.hypot(...f) || 1;
    return { f, L, yaw: Math.atan2(f[1], f[0]), pitch: Math.asin(f[2] / L) };
  };
  const bakAyarla = (yaw, pitch, L) => {
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
    durum.target = [durum.pos[0] + Math.cos(pitch) * Math.cos(yaw) * L, durum.pos[1] + Math.cos(pitch) * Math.sin(yaw) * L, durum.pos[2] + Math.sin(pitch) * L];
  };
  const oteleme = (d) => { // d: dünyada kayma vektörü; kamera ve hedef birlikte
    for (let i = 0; i < 3; i++) { durum.pos[i] += d[i]; durum.target[i] += d[i]; }
  };
  const bazlar = () => {
    const { f, L } = bak();
    const fx = [f[0] / L, f[1] / L, f[2] / L];
    const yatayL = Math.hypot(fx[0], fx[1]) || 1;
    const ileri = [fx[0] / yatayL, fx[1] / yatayL, 0]; // yatay düzlemde ileri
    const sag = [ileri[1], -ileri[0], 0];
    return { fx, ileri, sag };
  };
  const uygula = () => { story.setView(durum.pos, durum.target); };

  function yazAlan() {
    ['p', 't'].forEach((k) => [0, 1, 2].forEach((i) => {
      const el = $(`${k}${i}`);
      if (document.activeElement !== el) el.value = Math.round((k === 'p' ? durum.pos : durum.target)[i]);
    }));
    $('fov').textContent = camera.fov.toFixed(0);
  }
  kp.addEventListener('change', (e) => {
    const r = e.target.dataset.r;
    if (!r || !/^[pt][0-2]$/.test(r)) return;
    const dz = r[0] === 'p' ? durum.pos : durum.target;
    dz[+r[1]] = Number(e.target.value) || 0;
    uygula();
  });

  // ---- tuş ve fare ----
  addEventListener('keydown', (e) => {
    if (/input|textarea|select/i.test(document.activeElement?.tagName || '')) return;
    tus.add(e.key.toLowerCase());
    if (e.key === 'Shift') hiz = 3;
  });
  addEventListener('keyup', (e) => { tus.delete(e.key.toLowerCase()); if (e.key === 'Shift') hiz = 1; });

  const ptr = new Map();
  let pinch0 = 0;
  tut.addEventListener('pointerdown', (e) => { tut.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } });
  tut.addEventListener('pointerup', (e) => ptr.delete(e.pointerId));
  tut.addEventListener('pointercancel', (e) => ptr.delete(e.pointerId));
  tut.addEventListener('pointermove', (e) => {
    const o = ptr.get(e.pointerId);
    if (!o) return;
    const dx = e.clientX - o.x, dy = e.clientY - o.y;
    o.x = e.clientX; o.y = e.clientY;
    if (ptr.size === 2) {
      const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      const { ileri, fx } = bazlar();
      const adim = (d - pinch0) * 4 * hiz; pinch0 = d;
      oteleme(fx.map((x) => x * adim));
      void ileri;
      uygula();
      return;
    }
    const b = bak();
    if (e.shiftKey || e.buttons === 4) { // kaydır
      const { sag } = bazlar();
      const s = (b.L / 900) * hiz;
      oteleme([-sag[0] * dx * s, -sag[1] * dx * s, dy * s]);
    } else { // bakış (fare yönüne sürükleme: sahne sürüklenir gibi)
      const dur = 0.0035 / Math.max(0.5, 58 / camera.fov);
      bakAyarla(b.yaw + dx * dur, b.pitch + dy * dur, b.L);
    }
    uygula();
  });
  tut.addEventListener('wheel', (e) => { e.preventDefault(); const { fx } = bazlar(); const s = -e.deltaY * 1.2 * hiz; oteleme(fx.map((x) => x * s)); uygula(); }, { passive: false });
  tut.addEventListener('contextmenu', (e) => e.preventDefault());

  // ekrandaki yön düğmeleri (basılı tut)
  const basili = new Set();
  kp.querySelectorAll('[data-h]').forEach((b) => {
    const a = () => basili.add(b.dataset.h), z = () => basili.delete(b.dataset.h);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); a(); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => b.addEventListener(n, z));
  });

  let sonT = performance.now();
  const dongu = (t) => {
    const dt = Math.min(0.05, (t - sonT) / 1000); sonT = t;
    const ileriK = (tus.has('w') || basili.has('ileri') ? 1 : 0) - (tus.has('s') || basili.has('geri') ? 1 : 0);
    const sagK = (tus.has('d') || basili.has('sag') ? 1 : 0) - (tus.has('a') || basili.has('sol') ? 1 : 0);
    const yukK = (tus.has('e') || basili.has('yukari') ? 1 : 0) - (tus.has('q') || basili.has('asagi') ? 1 : 0);
    const donK = (basili.has('don-sol') ? 1 : 0) - (basili.has('don-sag') ? 1 : 0);
    const egK = (basili.has('bak-yukari') ? 1 : 0) - (basili.has('bak-asagi') ? 1 : 0);
    if (ileriK || sagK || yukK || donK || egK) {
      const { ileri, sag } = bazlar(), v = 900 * hiz * dt;
      oteleme([(ileri[0] * ileriK + sag[0] * sagK) * v, (ileri[1] * ileriK + sag[1] * sagK) * v, yukK * v]);
      if (donK || egK) { const b = bak(); bakAyarla(b.yaw + donK * 0.9 * dt * hiz, b.pitch + egK * 0.7 * dt * hiz, b.L); }
      uygula();
    }
    yazAlan();
    requestAnimationFrame(dongu);
  };
  $('hiz').addEventListener('input', (e) => { hiz = Number(e.target.value); });

  // ---- kayıt ----
  const guncelBilgi = () => {
    const k = kayit[secili]?.[yuvaSel.value];
    $('bilgi').innerHTML = k ? `<span class="kayit">Kayıtlı (${k.zaman || ''}, ${k.aspect || '?'})</span>` : '<span class="yok">Bu durak ve ekran için kayıt yok.</span>';
    $('not').value = k?.not || '';
    const say = DURAKLAR.map(([id, ad]) => `${ad}: ${['yatay', 'dikey'].map((y) => (kayit[id]?.[y] ? '✓' : '·') + y[0]).join(' ')}`).join('<br>');
    $('ozet').innerHTML = `<small>${say}</small>`;
  };
  sel.addEventListener('change', () => { secili = sel.value; guncelBilgi(); });
  yuvaSel.addEventListener('change', guncelBilgi);

  const goster = (pos, target, sure = 1.1) => {
    // Uçuş: kendi ara değerlerimizle (sunum kamerayı bırakmış olmalı)
    const bas = { p: [...durum.pos], t: [...durum.target] }, o = { u: 0 };
    window.gsap?.killTweensOf(o);
    const ani = (u) => { durum.pos = bas.p.map((x, i) => x + (pos[i] - x) * u); durum.target = bas.t.map((x, i) => x + (target[i] - x) * u); uygula(); };
    const t0 = performance.now();
    const adim = () => { const u = Math.min(1, (performance.now() - t0) / (sure * 1000)), e = u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2; ani(e); if (u < 1) requestAnimationFrame(adim); };
    adim();
  };

  const kopyala = async (m) => { try { await navigator.clipboard.writeText(m); return true; } catch { return false; } };
  const json = () => JSON.stringify(kayit, null, 2);
  const bildir = (m) => { $('bilgi').innerHTML = `<span class="kayit">${m}</span>`; setTimeout(guncelBilgi, 2200); };

  kp.addEventListener('click', async (e) => {
    const a = e.target.dataset.a;
    if (!a) return;
    if (a === 'kapa') { document.body.classList.toggle('kam-kapali'); e.target.textContent = document.body.classList.contains('kam-kapali') ? 'aç' : 'daralt'; }
    if (a === 'kaydet') {
      const cp = camera.position.toArray();
      (kayit[secili] ??= {})[yuvaSel.value] = {
        pos: yuvarla(cp), target: yuvarla(durum.target), fov: Math.round(camera.fov),
        aspect: Number(camera.aspect.toFixed(2)), not: $('not').value.trim(), zaman: new Date().toLocaleTimeString('tr-TR'),
      };
      const ok = await yaz(kayit); guncelBilgi(); bildir(ok ? 'Kaydedildi, Claude iletildi' : 'Yalnız bu tarayıcıya kaydedildi (sunucuya gitmedi): JSON kopyala');
    }
    if (a === 'git') { const k = kayit[secili]?.[yuvaSel.value]; if (k) goster(k.pos, k.target); else bildir('Kayıt yok'); }
    if (a === 'varsayilan') {
      const s = secili === 'main' ? story.shotOf(null) : secili === 'intro' ? SHOTS.intro : (FOCUS[secili] ? story.shotOf(secili) : null);
      if (s) goster(s.pos, s.target); else bildir('Bu durağın site kadrajı yok');
    }
    if (a === 'sil') { if (kayit[secili]) delete kayit[secili][yuvaSel.value]; yaz(kayit); guncelBilgi(); }
    if (a === 'arayuz') document.body.classList.toggle('kam-gizle');
    if (a === 'kopyala') bildir((await kopyala(json())) ? 'Panoya kopyalandı' : 'Pano kapalı: "JSON indir" kullan');
    if (a === 'indir') {
      const b = new Blob([json()], { type: 'application/json' }), l = document.createElement('a');
      l.href = URL.createObjectURL(b); l.download = 'oktos-kameralar.json'; l.click(); URL.revokeObjectURL(l.href);
    }
    if (a === 'iceri') {
      const m = prompt('JSON yapıştır:');
      if (m) { try { kayit = JSON.parse(m); yaz(kayit); guncelBilgi(); } catch { bildir('JSON okunamadı'); } }
    }
  });

  guncelBilgi();
  uygula();
  requestAnimationFrame(dongu);
  void FOV;
  return { kayit: () => kayit };
}
