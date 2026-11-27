// Oda sunumunun ziyaretçi tarafı (açılış yazıları, kamera uçuşu, bağımsız büst ve kutu oyunu paneli, pasif Biggie
// eşlemeleri: monitör, fare, buzdolabı elmaları, "kobe" balonu). Rehberli tur ("tıkla → Biggie oraya gitsin")
// kaldırılmıştır: kamera ve paneller her zaman ziyaretçinindir; Biggie core/oda-karakter.js'te kendi otonom programında
// çalışır ve ziyaretçinin açık tuttuğu nesneyi almaz / açılınca yerine bırakır.
import * as THREE from 'three';
import { gsap } from 'gsap';
import * as YERLER from './oda-yerler.js';
import { OLCU } from './oda-olcu.js';
import * as PORTF from './oda-portfolyo.js';
import { odaMonitoru } from './oda-monitor.js';
import { kutuPaneli } from './oda-kutu-panel.js';

const AYAR = {
  isimGir: 1.4,          // sn: "Arda Bişgin" belirir (yavaş)
  unvanGecik: 0.45,      // sn: unvan satırı adın bu kadar ardından
  isimKal: 1.6,          // sn: iki satır tam göründükten sonra en az (dans daha uzunsa dans bitene dek)
  cik: 0.8,              // sn: birlikte kaybolma
  cumleGir: 1.0, cumleKal: 3.6,
  azGir: 0.25,           // hareket azaltmada fade
  dansBekle: 45,         // sn: dans başlamazsa (karakter geç ya da hiç) yazılar yine de başlar
  kameraDon: 1.8,        // sn: telefonda takipten genel plana
  durakUcus: 1.5,        // sn: odak kadrajına kamera geçişi
  balon: 1.5,            // sn: "kobe" balonu
  takipYay: 2.4,         // 1/sn: telefonda takip kamerasının yumuşaklığı
};
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

// root: .story.oda; t: i18n; giris: 'dans' | 'yukleme'; reduce
export function odaSunumu(root, { t, giris = 'dans', reduce = false, lang = 'tr' } = {}) {
  const t0 = performance.now(), simdi = () => Math.round(performance.now() - t0);
  const zaman = {}, kayit = [];
  const isaret = (ad) => { zaman[ad] ??= simdi(); };
  const logla = (ad, v) => { kayit.push({ t: simdi(), ad, ...(v || {}) }); };
  let story = null, karakter = null, hazirCb = null, hazirOldu = false;
  let karDurum = 'bekliyor'; // bekliyor | var | yok
  let acilis = 'bekliyor';   // bekliyor | yazi | bitti
  const portre = () => innerWidth / innerHeight < 0.9;

  // ---- açılış katmanları (oda/index.html) ----
  const kat = root.querySelector('.oda-acilis'), isim = kat?.querySelector('.oa-isim'), unvan = kat?.querySelector('.oa-unvan'), cumle = kat?.querySelector('.oa-cumle');
  const balon = root.querySelector('.oda-balon');
  if (isim) { isim.textContent = t('oda.sunum.ad'); unvan.textContent = t('oda.sunum.unvan'); cumle.textContent = t('oda.sunum.cumle'); }
  if (balon) balon.textContent = t('oda.sunum.kobe');
  root.classList.add('sunum-acilis');

  const anim = (el, gir, sureSn, gecik = 0) => {
    if (!el) return Promise.resolve();
    const kf = reduce ? [{ opacity: gir ? 0 : 1 }, { opacity: gir ? 1 : 0 }]
      : gir ? [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }]
        : [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-6px)' }];
    const a = el.animate(kf, { duration: (reduce ? AYAR.azGir : sureSn) * 1000, delay: gecik * 1000, easing: EASE_OUT, fill: 'both' });
    return a.finished.catch(() => {});
  };
  const sure = (s) => new Promise((r) => setTimeout(r, s * 1000));

  // ---- açılış dizisi ----
  let isimBasladi = false, dansBitti = false, dansBittiCb = null, kesildi = false;
  async function isimGoster() {
    if (isimBasladi || kesildi) return;
    isimBasladi = true;
    acilis = 'yazi';
    kat?.removeAttribute('hidden');
    isaret('isimBasla');
    logla('isim-basla');
    await Promise.all([anim(isim, true, AYAR.isimGir), anim(unvan, true, AYAR.isimGir, reduce ? 0 : AYAR.unvanGecik)]);
    if (kesildi) return;
    isaret('isimTam');
    await sure(AYAR.isimKal);
    if (giris === 'dans' && !dansBitti && zaman.dansBasla !== undefined) await new Promise((r) => { dansBittiCb = r; setTimeout(r, 8000); });
    if (kesildi) return;
    isaret('isimCik');
    await Promise.all([anim(isim, false, AYAR.cik), anim(unvan, false, AYAR.cik)]);
    isaret('isimBitti');
    logla('isim-bitti');
    if (kesildi) return;
    isaret('cumleBasla');
    logla('cumle-basla');
    kameraGenel();
    await anim(cumle, true, AYAR.cumleGir);
    await sure(AYAR.cumleKal);
    if (kesildi) return;
    isaret('cumleCik');
    await anim(cumle, false, AYAR.cik);
    isaret('cumleBitti');
    logla('cumle-bitti');
    acilisBitir();
  }
  if (giris === 'yukleme') isimGoster();
  let yedek = null;

  // Telefonda takip kamerası: yalnız açılış sırasında
  let takip = false;
  const kv = new THREE.Vector3(), tPos = new THREE.Vector3(), tHed = new THREE.Vector3();
  function takipKaresi(_, dms) {
    if (!takip || !story?.driven || !karakter) return;
    const p = karakter.kalcaNoktasi(kv), dt = Math.min(0.1, (dms || 16) / 1000);
    const hed = [p.x, p.y, Math.max(p.z, 650) + 220];
    const pos = [p.x * 0.6 - 120, Math.min(Math.max(p.y - 2300, -900), 300), 1380];
    const v = story.view(), k = 1 - Math.exp(-AYAR.takipYay * dt);
    tPos.fromArray(v.pos).lerp(kv.fromArray(pos), k);
    const ph = tPos.toArray();
    tHed.fromArray(v.target).lerp(kv.fromArray(hed), k);
    story.setView(ph, tHed.toArray());
  }
  gsap.ticker.add(takipKaresi);
  function takipBasla() {
    if (takip || !portre() || reduce || !karakter || !story || acilis === 'bitti' || zaman.cumleBasla) return;
    story.drive(true);
    takip = true;
    isaret('takip');
  }
  let genelTw = null;
  function kameraGenel() {
    if (!takip) return;
    takip = false;
    if (!story?.driven) return;
    const bas = story.view(), son = story.shotOf(null), o = { u: 0 };
    genelTw = gsap.to(o, {
      u: 1, duration: reduce ? 0.01 : AYAR.kameraDon, ease: 'power2.inOut',
      onUpdate: () => { const f = (a, b) => a.map((x, i) => x + (b[i] - x) * o.u); story.setView(f(bas.pos, son.pos), f(bas.target, son.target)); },
      onComplete: () => { genelTw = null; isaret('kameraGenel'); },
    });
  }
  function acilisBitir() {
    if (acilis === 'bitti') return;
    acilis = 'bitti';
    isaret('acilisBitti');
    logla('acilis-bitti');
    root.classList.remove('sunum-acilis');
    clearTimeout(yedek);
    kameraGenel();
    const bitir = () => { if (hazirOldu && hazirCb) { const cb = hazirCb; hazirCb = null; cb(); } };
    if (genelTw) genelTw.eventCallback('onComplete', () => { genelTw = null; isaret('kameraGenel'); bitir(); }); else bitir();
  }
  function kes() {
    if (acilis === 'bitti') return;
    kesildi = true;
    logla('acilis-kesildi');
    for (const el of [isim, unvan, cumle]) if (el) el.getAnimations().forEach((a) => a.cancel());
    takip = false;
    genelTw?.kill(); genelTw = null;
    acilis = 'bitti';
    isaret('acilisBitti');
    root.classList.remove('sunum-acilis');
    clearTimeout(yedek);
    if (hazirOldu && hazirCb) { const cb = hazirCb; hazirCb = null; cb(); }
  }
  root.addEventListener('pointerdown', kes, true);
  addEventListener('scroll', () => root.classList.remove('sunum-durakta'), { passive: true });
  addEventListener('wheel', kes, { passive: true });
  addEventListener('keydown', kes);

  // ---- karakter olayları (pasif eşleme; kamera ve panel hiçbir zaman Biggie'yi izlemez) ----
  let balonSon = 0, masada = false, monitor = null;
  function olay(ad, v) {
    logla(ad, v);
    if (ad === 'dans-basla') { isaret('dansBasla'); if (giris === 'dans') isimGoster(); }
    else if (ad === 'dans-bitti') { isaret('dansBitti'); dansBitti = true; dansBittiCb?.(); }
    else if (ad === 'kobe') balonGoster();
    else if (ad === 'oturdu') { masada = true; monitorGuncelle(); fareEvi(); }
    else if (ad === 'kalkti') { masada = false; monitorGuncelle(); }
    else if (ad === 'elma-al') buzElmalari(v?.kalan ?? 0);
  }

  // ---- buzdolabı elmaları + masadaki fare pasif eşlemesi ----
  const OLCU_F = OLCU.FRIDGE;
  function buzElmaYeri() {
    const n = karakter?.meta?.('buzdolabi_ac')?.elma?.buzdolabi_yerel_mm;
    if (!Array.isArray(n) || n.length < 2 || !story?.scene) return;
    const raf = (OLCU_F.shelf ?? 440) + 2;
    for (let i = 0; i < 2; i++) {
      const o = story.scene.getObjectByName(`buz_elma_${i}`);
      if (o) o.position.set(n[0], n[1] - i * 90, Math.max(n[2] ?? raf, raf));
    }
  }
  function buzElmalari(kalan) { for (let i = 0; i < 2; i++) { const o = story?.scene?.getObjectByName(`buz_elma_${i}`); if (o) o.visible = i < kalan; } }

  const yolNokta = (yol, f) => {
    if (!Array.isArray(yol) || !yol.length) return null;
    let i = 0;
    while (i < yol.length - 1 && yol[i + 1][0] <= f) i++;
    const [f0, a] = yol[i], [f1, b] = yol[Math.min(i + 1, yol.length - 1)], u = f1 > f0 ? Math.min(1, Math.max(0, (f - f0) / (f1 - f0))) : 0;
    return a.map((x, k) => x + (b[k] - x) * u);
  };
  function fareEvi() {
    const g = story?.scene?.getObjectByName('fare_grubu'), mc = karakter?.meta?.('fare')?.fare?.merkez_mm;
    if (!g?.userData.ev || !mc || g.userData.evKlip) return;
    const w = karakter.yerelDunya([mc[0], mc[1], 0]);
    g.userData.ev.set(Math.min(w[0], -620), w[1], g.userData.ev.z);
    g.position.copy(g.userData.ev);
    const yaw = karakter.meta('fare')?.fare?.yaw_derece;
    if (typeof yaw === 'number') g.rotation.z = (yaw * Math.PI) / 180;
    g.userData.evKlip = true;
  }
  function fareKaresi() {
    const kz = karakter?.klipZamani?.(), g = story?.scene?.getObjectByName('fare_grubu');
    if (!g?.userData.ev) return;
    const m = kz?.ad === 'fare' && kz.agirlik > 0.5 ? karakter.meta('fare')?.fare : null, n = m ? yolNokta(m.yol, kz.kare) : null, mc = m?.merkez_mm;
    if (!n || !mc) { if (g.userData.kaydi) { g.position.copy(g.userData.ev); g.userData.kaydi = false; } return; }
    const a = karakter.yerelDunya([n[0], n[1], 0]), b = karakter.yerelDunya([mc[0], mc[1], 0]);
    g.position.set(g.userData.ev.x + a[0] - b[0], g.userData.ev.y + a[1] - b[1], g.userData.ev.z);
    g.userData.kaydi = true;
  }

  // ---- kamera geçişi + Faz 2 Hakkımda canlı Biggie takibi ----
  const V = () => new THREE.Vector3();
  const hkKafa = new THREE.Vector3(), hkKalca = new THREE.Vector3(), hkPos = new THREE.Vector3(), hkTgt = new THREE.Vector3();
  const H_SINIR = { min: [OLCU.ROOM.x0 + 180, -4300, 350], max: [OLCU.ROOM.x1 - 180, OLCU.ROOM.y1 - 180, OLCU.ROOM.h - 180] };
  const ENGEL_KUTU = [
    [OLCU.DESK.x0 - 40, OLCU.DESK.x1 + 40, OLCU.DESK.y0 - 40, OLCU.DESK.y1 + 40, 0, 1280],
    [OLCU.ROOM.x0, OLCU.ROOM.x0 + 420, PORTF.PORT.kitaplik.y - 580, PORTF.PORT.kitaplik.y + 580, 0, 2360],
    [OLCU.FRIDGE.x - OLCU.FRIDGE.d / 2 - 40, OLCU.ROOM.x1, OLCU.FRIDGE.y - OLCU.FRIDGE.w / 2 - 40, OLCU.FRIDGE.y + OLCU.FRIDGE.w / 2 + 40, 0, OLCU.FRIDGE.h + 40],
    [OLCU.ROOM.x1 - 430, OLCU.ROOM.x1, PORTF.PORT.oyunRafi.y - 600, PORTF.PORT.oyunRafi.y + 600, 0, 460],
  ];
  const kutuIci = (p, [x0, x1, y0, y1, z0, z1], m = 110) =>
    p[0] > x0 - m && p[0] < x1 + m && p[1] > y0 - m && p[1] < y1 + m && p[2] > z0 - m && p[2] < z1 + m;
  function kutuKesisir(a, b, [x0, x1, y0, y1, z0, z1]) {
    let t0 = 0, t1 = 1;
    const bs = [[x0, x1], [y0, y1], [z0, z1]];
    for (let i = 0; i < 3; i++) {
      const d = b[i] - a[i];
      if (Math.abs(d) < 1e-6) { if (a[i] < bs[i][0] || a[i] > bs[i][1]) return false; continue; }
      let u0 = (bs[i][0] - a[i]) / d, u1 = (bs[i][1] - a[i]) / d;
      if (u0 > u1) [u0, u1] = [u1, u0];
      t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
      if (t0 > t1) return false;
    }
    return t1 >= 0.02 && t0 <= 0.96;
  }
  const kenetSinir = (p) => [
    Math.min(H_SINIR.max[0], Math.max(H_SINIR.min[0], p[0])),
    Math.min(H_SINIR.max[1], Math.max(H_SINIR.min[1], p[1])),
    Math.min(H_SINIR.max[2], Math.max(H_SINIR.min[2], p[2])),
  ];

  let durakTw = null, aktifDurak = null, hakkimdaTakip = false, takipAci = 0;
  function biggieKadraj() {
    if (!karakter || !story || karakter.durum.yer === 'ust') return story?.shotOf?.('armut') ?? { pos: [300, -1700, 1550], target: [-960, 812, 1080] };
    karakter.kafaUstu(hkKafa);
    const head = [hkKafa.x, hkKafa.y, hkKafa.z - 260];
    const baseTgt = [head[0], head[1], Math.max(520, head[2] - 55)];
    const psi = karakter.durum.psi, fx = Math.sin(psi), fy = -Math.cos(psi);
    const cam = story.camera, fov = cam?.fov || 55, aspect = cam?.aspect || (1440 / 846);
    const side = root.dataset.panel === 'side' && aspect >= 0.9;
    const tv = Math.tan((fov * Math.PI) / 360);
    const D = portre() ? 1560 : 1240;
    const camZ = Math.min(1750, Math.max(900, head[2] + 95));
    const adaylar = [0, 0.45, -0.45, 0.85, -0.85, 1.05, -1.05, 1.35, -1.35, 1.7, -1.7];
    let enIyi = null, enAzMaliyet = Infinity, secilenDa = 0;

    for (const da of adaylar) {
      const ca = Math.cos(da), sa = Math.sin(da);
      const dx = fx * ca - fy * sa, dy = fx * sa + fy * ca;
      let pos = [baseTgt[0] + dx * D, baseTgt[1] + dy * D, camZ];
      let tgt = [...baseTgt];
      const dv = [pos[0] - tgt[0], pos[1] - tgt[1], pos[2] - tgt[2]];
      const L = Math.hypot(...dv) || 1;
      const dn = dv.map((x) => x / L);
      const halfH = L * tv;
      if (side) {
        const rx = -dn[1], ry = dn[0], rl = Math.hypot(rx, ry) || 1;
        const s = -0.16 * 2 * halfH * aspect;
        pos[0] += (rx / rl) * s; pos[1] += (ry / rl) * s;
        tgt[0] += (rx / rl) * s; tgt[1] += (ry / rl) * s;
      } else {
        let ux = -dn[0] * dn[2], uy = -dn[1] * dn[2], uz = 1 - dn[2] * dn[2];
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
        tgt[0] += ux * (-0.48 * halfH); tgt[1] += uy * (-0.48 * halfH); tgt[2] += uz * (-0.48 * halfH);
      }
      const clamped = kenetSinir(pos);
      const sinirTas = Math.hypot(pos[0] - clamped[0], pos[1] - clamped[1], pos[2] - clamped[2]);
      let engel = 0;
      for (const k of ENGEL_KUTU) {
        if (kutuIci(clamped, k, 110) || kutuKesisir(clamped, head, k)) { engel = 100; break; }
      }
      const histerezis = Math.abs(da - takipAci) < 0.35 ? -0.25 : 0;
      const maliyet = engel + Math.abs(da) + sinirTas * 0.015 + histerezis;
      if (maliyet < enAzMaliyet) {
        enAzMaliyet = maliyet;
        enIyi = { pos: clamped, target: tgt };
        secilenDa = da;
      }
    }
    takipAci = secilenDa;
    return enIyi;
  }

  function kameraUc(son, sureSn) {
    if (!story?.driven) story?.drive(true);
    const bas = story.view(), o = { u: 0 };
    durakTw?.kill();
    durakTw = gsap.to(o, {
      u: 1, duration: reduce ? 0.01 : sureSn, ease: 'power2.inOut',
      onUpdate: () => { const f = (a, b) => a.map((x, i) => x + (b[i] - x) * o.u); story.setView(f(bas.pos, son.pos), f(bas.target, son.target)); },
      onComplete: () => { durakTw = null; },
    });
  }
  function kameraUcCanli(sonFn, sureSn) {
    if (!story?.driven) story?.drive(true);
    const bas = story.view(), o = { u: 0 };
    durakTw?.kill();
    durakTw = gsap.to(o, {
      u: 1, duration: reduce ? 0.01 : sureSn, ease: 'power2.inOut',
      onUpdate: () => { const son = sonFn(); const f = (a, b) => a.map((x, i) => x + (b[i] - x) * o.u); story.setView(f(bas.pos, son.pos), f(bas.target, son.target)); },
      onComplete: () => { durakTw = null; },
    });
  }

  // ---- kutu oyunu paneli (ziyaretçinin kendi seçimi: Biggie olmadan kutu rafın üstünde açılır/döner) ----
  const KS = { aktif: null };
  let kutuP = null;
  const Rz = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
  const rafOnX = () => { const R = PORTF.PORT?.oyunRafi; return R ? 2100 - 15 - R.derin : 1695; };
  const UST_Z = () => PORTF.OYUN_RAFI_UST ?? 420;
  function gozY(m) {
    const y = new THREE.Box3().setFromObject(m).getCenter(V()).y, R = PORTF.PORT?.oyunRafi ?? { y: -250, en: 1125 };
    let en = y, enD = Infinity;
    for (let i = 0; i < 3; i++) { const xc = -R.en / 2 + 38 + i * (339 + 16) + 339 / 2, gy = -xc + R.y; if (Math.abs(gy - y) < enD) { enD = Math.abs(gy - y); en = gy; } }
    return en;
  }
  function yolla(obj, ust, noktalar, q, sn, bitti = null) {
    if (!obj || !ust) return;
    gsap.killTweensOf(obj.position); gsap.killTweensOf(obj.quaternion);
    if (obj.parent !== ust) ust.attach(obj);
    const yol = [obj.position.clone(), ...noktalar.map((p) => p.clone())], q0 = obj.quaternion.clone();
    const uz = []; let top = 0;
    for (let i = 1; i < yol.length; i++) { top += yol[i].distanceTo(yol[i - 1]); uz.push(top); }
    const o = { u: 0 };
    gsap.to(o, {
      u: 1, duration: reduce ? 0.01 : sn, ease: 'power2.inOut',
      onUpdate: () => {
        const s = o.u * top;
        let i = 0; while (i < uz.length - 1 && uz[i] < s) i++;
        const a = i ? uz[i - 1] : 0, k = (s - a) / Math.max(1e-6, uz[i] - a);
        obj.position.lerpVectors(yol[i], yol[i + 1], Math.min(1, Math.max(0, k)));
        obj.quaternion.slerpQuaternions(q0, q, o.u);
      },
      onComplete: () => bitti?.(),
    });
  }
  function yariBoy(K, q) {
    const q0 = K.m.quaternion.clone(); K.m.quaternion.copy(q); K.m.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(K.m), y = b.getSize(V()).multiplyScalar(0.5);
    const alt = K.m.getWorldPosition(V()).z - b.min.z;
    K.m.quaternion.copy(q0); K.m.updateMatrixWorld(true);
    return { y, alt };
  }
  const donmeYari = (K) => Math.hypot(...(K.P.olcu ?? [300, 300, 80])) / 2;
  function rafaKoy(K, sn = 0.9, bitti = null) {
    const p = K.P.yuva.p, qy = K.P.yuva.q, cur = K.m.getWorldPosition(V()), qs = K.m.quaternion.clone(), U = UST_Z();
    const yr = yariBoy(K, qy).y, onde = rafOnX() - 9 - yr.x, zKalk = U + 25 + yr.z, zDon = U + 10 + donmeYari(K);
    const adim = [];
    if (cur.z > U - 20) {
      adim.push([[V().set(cur.x, cur.y, Math.max(cur.z, zDon))], qs, 0.2],
        [[V().set(cur.x, cur.y, Math.max(cur.z, zDon))], qy, 0.2],
        [[V().set(onde, p.y, zKalk)], qy, 0.2]);
    } else adim.push([[V().set(onde, p.y, Math.max(cur.z, p.z + 2))], qy, 0.3]);
    adim.push([[V().set(onde, p.y, p.z + 2)], qy, 0.15], [[V().set(p.x, p.y, p.z + 2), p], qy, 0.25]);
    const yuru = (i) => { if (i >= adim.length) { K.ustte = false; K.durum = 'rafta'; bitti?.(); return; } const [n, q, k] = adim[i]; yolla(K.m, K.ust, n, q, sn * k, () => yuru(i + 1)); };
    yuru(0);
  }
  function rafUstuneKoy(K, sn = 1.0) {
    const p = K.P.yuva.p, h = K.hedefP, qy = K.P.yuva.q, U = UST_Z();
    const yr = yariBoy(K, qy).y, onde = rafOnX() - 9 - yr.x, zKalk = U + 25 + yr.z, zDon = U + 10 + donmeYari(K);
    const cur = K.m.getWorldPosition(V());
    const alt = U + 1 + yariBoy(K, K.hedefQ).alt;
    K.hedefP.z = Math.max(K.hedefP.z, alt);
    const adim = cur.z > U - 20
      ? [
        [[V().set(h.x, h.y, Math.max(cur.z, zDon))], K.hedefQ, 0.45],
        [[V().set(h.x, h.y, h.z + 15), h], K.hedefQ, 0.55],
      ]
      : [
        [[V().set(p.x, p.y, p.z + 2), V().set(onde, p.y, p.z + 2)], qy, 0.22],
        [[V().set(onde, p.y, zKalk)], qy, 0.18],
        [[V().set(h.x, h.y, zKalk)], qy, 0.18],
        [[V().set(h.x, h.y, zDon)], qy, 0.1],
        [[V().set(h.x, h.y, zDon)], K.hedefQ, 0.17],
        [[V().set(h.x, h.y, h.z + 20), h], K.hedefQ, 0.15],
      ];
    const yuru = (i) => { if (i >= adim.length) { K.ustte = true; K.durum = 'ustte'; return; } const [n, q, k] = adim[i]; yolla(K.m, K.ust, n, q, sn * k, () => yuru(i + 1)); };
    yuru(0);
  }
  function kutuKaydi(m) {
    const P = m.userData.parca, km = karakter?.meta?.('kutu_al_diz')?.kutu ?? {}, gy = gozY(m);
    const onX = rafOnX(), xK = onX - (km.raf_on_mm ?? 415);
    const ileri = Array.isArray(km.ust_merkez) ? -km.ust_merkez[1] : 559.1;
    P.olcu ??= (() => { const b = new THREE.Box3().setFromObject(m).getSize(V()); return [b.x, b.y, b.z]; })();
    const q0 = P.ustQ ? P.ustQ.clone() : P.yuva.q.clone();
    return {
      m, P, ust: m.parent, sayfa: 0, don: 0, ustte: false, durum: 'aliniyor',
      hedefP: new THREE.Vector3(xK + ileri, gy, UST_Z() + P.kalin / 2 + 1), q0, hedefQ: q0.clone(),
    };
  }
  function kutuAl(m) {
    const P = m?.userData.parca;
    if (!P) return;
    karakter?.ziyaretciAldi?.('oyun', m); // Biggie aynı kutuyu ya da raf üstünü kullanıyorsa hemen bırakır/kalkar
    const K = kutuKaydi(m);
    KS.aktif = K;
    kutuP?.ac(K.P.no, 0);
    kutuP?.ipucu(null);
    root.classList.add('sunum-durakta');
    rafUstuneKoy(K, 0.9);
    logla('kutu-sec', { no: K.P.no + 1 });
  }
  function kutuSec(m) {
    if (!m?.userData.parca) return;
    const K = KS.aktif;
    if (K?.m === m) { kutuP?.ac(K.P.no, K.sayfa); return; }
    if (K) { kutuGeri({ sonra: () => kutuAl(m) }); return; }
    kutuAl(m);
  }
  function kutuCevir(yon) {
    const K = KS.aktif;
    if (!K) return;
    K.sayfa = (((K.sayfa + yon) % 4) + 4) % 4;
    K.don += yon;
    K.hedefQ = Rz((-K.don * Math.PI) / 2).multiply(K.q0);
    kutuP?.sayfaYap(K.sayfa);
    logla('kutu-sayfa', { sayfa: K.sayfa + 1, yon });
    if (!K.ustte) return;
    const q0 = K.m.quaternion.clone(), q1 = K.hedefQ.clone(), o = { u: 0 };
    gsap.killTweensOf(K.m.quaternion);
    gsap.to(o, { u: 1, duration: reduce ? 0.01 : 0.4, ease: 'power2.inOut', onUpdate: () => K.m.quaternion.slerpQuaternions(q0, q1, o.u) });
  }
  function kutuGeri({ sonra = null } = {}) {
    const K = KS.aktif;
    if (!K) { sonra?.(); return; }
    KS.aktif = null;
    if (!sonra) kutuP?.kapat();
    logla('kutu-geri', { no: K.P.no + 1 });
    K.durum = 'donuyor';
    rafaKoy(K, sonra ? 0.45 : 0.7, sonra);
  }
  const okKose = Array.from({ length: 8 }, V);
  function kutuKaresi() {
    if (!kutuP || !story) return;
    const K = KS.aktif;
    if (!K) { kutuP.oklar(null); return; }
    if (story.focusedId !== 'oyunlar' && !durakTw) { kutuGeri(); return; }
    const b = new THREE.Box3().setFromObject(K.m), cam = story.camera, rc = story.renderer.domElement.getBoundingClientRect(), hr = root.getBoundingClientRect();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = okKose[i].set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(cam);
      const sx = (p.x * 0.5 + 0.5) * rc.width + rc.left - hr.left, sy = (-p.y * 0.5 + 0.5) * rc.height + rc.top - hr.top;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const W = hr.width, pay = 14;
    kutuP.oklar({ x0: Math.max(56, x0 - pay), x1: Math.min(W - 56, x1 + pay), y: Math.min(Math.max(60, (y0 + y1) / 2), hr.height - 60) }, true);
  }

  // ---- kitaplık büst bilgi kartı (ziyaretçinin kendi seçimi: Biggie olmadan kart hemen açılır) ----
  const bust = { aktif: null };
  const bustOlay = (eser) => dispatchEvent(new CustomEvent('oda-bust', { detail: { eser: eser ?? null } }));
  function bustAl(obj) {
    const eser = obj?.userData?.parca?.eser;
    if (!obj || !eser) return;
    if (bust.aktif?.obj === obj) return;
    karakter?.ziyaretciAldi?.('bust', obj); // Biggie elindeyse kullanıcıyı bekletmeden yerine koyup başka eyleme geçer
    bust.aktif = { obj, eser };
    bustOlay(eser);
    logla('bust-panel', { eser: eser.id });
  }
  function bustKapat() {
    if (!bust.aktif) return;
    bust.aktif = null;
    bustOlay(null);
  }
  const noktaKat = root.querySelector('.oda-bust-noktalar');
  const noktalar = new Map();
  const cekNoktalar = new Map();
  const nv = new THREE.Vector3(), nb = new THREE.Box3();
  const cekmeceEtiket = (b, index, acik) => {
    const adTr = index === 1 ? (acik ? 'Üst çekmeceyi kapat' : 'Üst çekmeceyi aç') : (acik ? 'Alt çekmeceyi kapat' : 'Alt çekmeceyi aç');
    const adEn = index === 1 ? (acik ? 'Close top drawer' : 'Open top drawer') : (acik ? 'Close bottom drawer' : 'Open bottom drawer');
    const metin = lang === 'en' ? adEn : adTr;
    b.setAttribute('aria-label', metin);
    b.title = metin;
    b.setAttribute('aria-expanded', String(!!acik));
  };
  function cekmeceTikla(index) {
    const r = story?.api?.portfolyo?.cekmeceDegistir?.(index, { sure: reduce ? 0 : 0.6 });
    if (r) {
      logla('cekmece', { index: r.index, acik: r.acik });
      for (const [g, b] of cekNoktalar) if (g.userData.cekmece?.index === r.index) cekmeceEtiket(b, r.index, r.acik);
    }
    return r ?? null;
  }
  function noktaKaresi() {
    if (!noktaKat || !story) return;
    const pp = story.api?.portfolyo?.parcalar?.();
    const goster = story.focusedId === 'kitaplik' && !bust.aktif && !durakTw;
    const bustler = goster ? (pp?.eser ?? []).filter((o) => o.userData.parca?.bust) : [];
    const ceks = goster ? (pp?.cekmeceler ?? []) : [];
    noktaKat.hidden = !(bustler.length || ceks.length);
    if (!goster) {
      for (const b of noktalar.values()) b.hidden = true;
      for (const b of cekNoktalar.values()) b.hidden = true;
      return;
    }
    const rc = story.renderer.domElement.getBoundingClientRect(), hr = root.getBoundingClientRect();
    for (const o of bustler) {
      let b = noktalar.get(o);
      if (!b) {
        const e = o.userData.parca.eser;
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'oda-bust-nokta';
        b.setAttribute('aria-label', e.ad?.[lang] ?? e.ad?.tr ?? e.id);
        b.title = b.getAttribute('aria-label');
        b.addEventListener('click', (ev) => { ev.stopPropagation(); bustAl(o); });
        noktaKat.appendChild(b);
        noktalar.set(o, b);
      }
      nb.setFromObject(o);
      nv.set((nb.min.x + nb.max.x) / 2, (nb.min.y + nb.max.y) / 2, nb.max.z + 45).project(story.camera);
      const gor = nv.z < 1 && Math.abs(nv.x) < 0.98 && Math.abs(nv.y) < 0.98;
      b.hidden = !gor;
      if (gor) b.style.transform = `translate(${((nv.x * 0.5 + 0.5) * rc.width + rc.left - hr.left).toFixed(1)}px, ${((-nv.y * 0.5 + 0.5) * rc.height + rc.top - hr.top).toFixed(1)}px)`;
    }
    for (const g of ceks) {
      const c = g.userData.cekmece;
      if (!c) continue;
      let b = cekNoktalar.get(g);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'oda-bust-nokta';
        b.dataset.cekmece = String(c.index);
        cekmeceEtiket(b, c.index, c.acik);
        b.addEventListener('click', (ev) => { ev.stopPropagation(); cekmeceTikla(c.index); });
        noktaKat.appendChild(b);
        cekNoktalar.set(g, b);
      } else {
        cekmeceEtiket(b, c.index, c.acik);
      }
      nv.set(c.tutamacMerkez[0] + g.position.x, c.tutamacMerkez[1] + 150, c.tutamacMerkez[2]).project(story.camera);
      const gor = nv.z < 1 && Math.abs(nv.x) < 0.98 && Math.abs(nv.y) < 0.98;
      b.hidden = !gor;
      if (gor) b.style.transform = `translate(${((nv.x * 0.5 + 0.5) * rc.width + rc.left - hr.left).toFixed(1)}px, ${((-nv.y * 0.5 + 0.5) * rc.height + rc.top - hr.top).toFixed(1)}px)`;
    }
  }
  gsap.ticker.add(noktaKaresi);

  const ELIN_UST = 1750;
  const parcaRay = new THREE.Raycaster();
  function cekmeceBul(x, y, { dokun = false } = {}) {
    const ceks = story?.api?.portfolyo?.parcalar?.()?.cekmeceler ?? [];
    if (!ceks.length || !story?.renderer) return null;
    const el = story.renderer.domElement, rc = el.getBoundingClientRect();
    if (!rc.width || !rc.height) return null;
    parcaRay.setFromCamera(new THREE.Vector2(((x - rc.left) / rc.width) * 2 - 1, -((y - rc.top) / rc.height) * 2 + 1), story.camera);
    let ortuMesafe = Infinity;
    const armutObj = story.api?.portfolyo?.armut;
    if (armutObj) {
      const hits = [];
      armutObj.traverse((m) => { if (m.isMesh && m.visible) THREE.Mesh.prototype.raycast.call(m, parcaRay, hits); });
      for (const hit of hits) if (hit.distance < ortuMesafe) ortuMesafe = hit.distance;
    }
    const koltukObj = story.scene?.getObjectByName('koltuk');
    if (koltukObj) {
      const kh = parcaRay.intersectObject(koltukObj, true)[0];
      if (kh && kh.distance < ortuMesafe) ortuMesafe = kh.distance;
    }
    const h = parcaRay.intersectObjects(ceks, true)[0];
    if (h && h.distance < ortuMesafe) {
      let o = h.object;
      while (o && !o.userData.cekmece) o = o.parent;
      if (o) return o;
    }
    if (!dokun) return null;
    let enYakin = null, enUzak = 24; // dokunmatik: ≥ 44 px vuruş hedefi
    for (const g of ceks) {
      const c = g.userData.cekmece;
      if (!c) continue;
      nv.set(c.tutamacMerkez[0] + g.position.x, c.tutamacMerkez[1], c.tutamacMerkez[2]);
      const dKam = story.camera.position.distanceTo(nv);
      if (dKam >= ortuMesafe) continue;
      nv.project(story.camera);
      if (nv.z >= 1) continue;
      const sx = (nv.x * 0.5 + 0.5) * rc.width + rc.left;
      const sy = (-nv.y * 0.5 + 0.5) * rc.height + rc.top;
      const d = Math.hypot(x - sx, y - sy);
      if (d <= enUzak) { enUzak = d; enYakin = g; }
    }
    return enYakin;
  }
  function parcaBul(x, y) {
    const pp = story?.api?.portfolyo?.parcalar?.();
    if (!pp) return null;
    const odak = story.focusedId;
    const hedef = [...(odak === 'oyunlar' || KS.aktif ? pp.oyun : []), ...(odak === 'kitaplik' ? pp.eser.filter((o) => o.userData.parca?.bust) : [])];
    if (!hedef.length) return null;
    const el = story.renderer.domElement, rc = el.getBoundingClientRect();
    parcaRay.setFromCamera(new THREE.Vector2(((x - rc.left) / rc.width) * 2 - 1, -((y - rc.top) / rc.height) * 2 + 1), story.camera);
    const h = parcaRay.intersectObjects(hedef, true)[0];
    if (!h) return null;
    let o = h.object;
    while (o && !o.userData.parca) o = o.parent;
    if (!o) return null;
    if (o.userData.parca.tur === 'oyun') return { kutu: o };
    return new THREE.Box3().setFromObject(o).getCenter(V()).z > ELIN_UST ? null : { bust: o };
  }

  // ---- "kobe" balonu ----
  function balonGoster() {
    if (!balon || !story) return;
    balonSon = performance.now() + AYAR.balon * 1000;
    balon.hidden = false;
    balon.animate(reduce ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translate(-50%, -100%) scale(0.9)' }, { opacity: 1, transform: 'translate(-50%, -100%) scale(1)' }],
      { duration: reduce ? 150 : 220, easing: EASE_OUT, fill: 'both' });
  }
  const bv = new THREE.Vector3();
  gsap.ticker.add(() => {
    if (!balon || balon.hidden || !karakter || !story) return;
    if (performance.now() > balonSon) { balon.hidden = true; return; }
    karakter.kafaUstu(bv).project(story.camera);
    const rc = story.renderer.domElement.getBoundingClientRect(), hr = root.getBoundingClientRect();
    balon.style.left = `${((bv.x * 0.5 + 0.5) * rc.width + rc.left - hr.left).toFixed(1)}px`;
    balon.style.top = `${((-bv.y * 0.5 + 0.5) * rc.height + rc.top - hr.top).toFixed(1)}px`;
  });

  // ---- odak ve Geri (yalnız kart + kamera; Biggie'yi yönlendirmez) ----
  function sec(id) {
    if (!story) return false;
    if (id === null) { geri(); return true; }
    if (!story.hotspots?.some((h) => h.id === id)) return false;
    if (id === aktifDurak && story.focusedId === id) {
      if (id === 'ekran') story.api?.portfolyo?.ekran?.ileri?.();
      return true;
    }
    if (bust.aktif) bustKapat();
    if (id !== 'oyunlar' && KS.aktif) kutuGeri();
    aktifDurak = id;
    hakkimdaTakip = id === 'armut';
    if (!story.driven) story.drive(true);
    story.focusTo(id);
    root.classList.add('sunum-durakta');
    if (hakkimdaTakip) kameraUcCanli(biggieKadraj, 1.0);
    else kameraUc(story.shotOf(id), id === 'kitaplik' ? 1.2 : AYAR.durakUcus);
    logla('sec', { id });
    monitorGuncelle();
    return true;
  }
  function geri() {
    if (!story) return;
    if (bust.aktif) { bustKapat(); logla('geri', { bust: true }); return; }
    if (KS.aktif) { kutuGeri(); logla('geri', { kutu: true }); return; }
    if (kutuP?.acik) kutuP.kapat();
    aktifDurak = null;
    hakkimdaTakip = false;
    story.blur();
    root.classList.remove('sunum-durakta');
    if (!story.driven) story.drive(true);
    kameraUc(story.shotOf(null), AYAR.durakUcus);
    logla('geri', { bust: false });
    monitorGuncelle();
  }
  function monitorGuncelle() {
    if (!monitor) return;
    const ac = aktifDurak === 'masa' || aktifDurak === 'kitaplik' || masada;
    if (ac && !monitor.oynuyor) { const d = monitor.basla(); if (d) logla('monitor-basla', { tasarim: d }); }
    else if (!ac && monitor.oynuyor) { monitor.dur(); logla('monitor-dur'); }
  }

  let kaydirIpucu = null;
  const ROBOT_ENGEL = { ad: 'robot', get d() { const p = story?.api?.robot?.konum?.(); return p ? [p.x, p.y, p.r + 20] : [9e6, 9e6, 1]; } };
  function robotBagla() {
    const r = story?.api?.robot;
    if (!r || !karakter || r.biggieBagli) return;
    r.biggieBagli = true;
    r.biggieBagla(() => { const d = karakter.durum; return d.yer === 'ust' || d.yer === 'merdiven' ? null : { x: d.x, y: d.y, yol: karakter.yolKalan }; });
  }
  const mesgulKontrol = (tur, obj) => {
    if (tur === 'bust') return !!(bust.aktif && (!obj || bust.aktif.obj === obj));
    if (tur === 'oyun') return !!(KS.aktif && (!obj || KS.aktif.m === obj));
    return false;
  };
  const karakterAyarla = (k) => {
    k?.sunumAyar?.({
      engel: [...(Array.isArray(PORTF.ENGEL) ? PORTF.ENGEL : []), ROBOT_ENGEL],
      cop: () => { const a = story?.api?.nesne?.('cop')?.userData?.agiz; return a ? { x: a[0], y: a[1], z: a[2], r: (PORTF.PORT?.cop?.r ?? 130) - 20 } : null; },
      parcalar: () => story?.api?.portfolyo?.parcalar?.() ?? null,
      mesgul: mesgulKontrol,
      armut: story?.api?.portfolyo?.armut ?? null,
    });
  };

  return {
    zaman, kayit, t0,
    get acilis() { return acilis; },
    get aktifDurak() { return aktifDurak; },
    bagla(s) {
      story = s;
      robotBagla();
      buzElmaYeri();
      karakterAyarla(karakter);
      if (karakter) s.api?.kadraj?.kemikBagla(() => karakter.govdeKemikleri ?? [], () => karakter.deriAglari?.() ?? []);
      s.api?.kameraBagla?.(s.camera, root);
      kutuP = kutuPaneli(root, { t, lang, onOnceki: () => kutuCevir(-1), onSonraki: () => kutuCevir(1), onGeri: () => kutuGeri() });
      let gk = 0;
      gsap.ticker.add((_, dms) => {
        kutuKaresi();
        if (karakter && s.api?.hakkimdaGuncelle && karakter.durum.yer !== 'ust') {
          karakter.kafaUstu(hkKafa);
          karakter.kalcaNoktasi(hkKalca);
          s.api.hakkimdaGuncelle(hkKalca.x, hkKalca.y, Math.max(0, hkKalca.z - 620), hkKafa);
        }
        if (hakkimdaTakip && !durakTw && aktifDurak === 'armut' && s.focusedId === 'armut' && s.driven) {
          const hedef = biggieKadraj();
          if (reduce) s.setView(hedef.pos, hedef.target);
          else {
            const dt = Math.min(0.1, (dms || 16) / 1000), k = 1 - Math.exp(-5.0 * dt);
            const v = s.view();
            hkPos.fromArray(v.pos).lerp(kv.fromArray(hedef.pos), k);
            const np = hkPos.toArray();
            hkTgt.fromArray(v.target).lerp(kv.fromArray(hedef.target), k);
            s.setView(np, hkTgt.toArray());
          }
        }
        const sm = s.renderer?.shadowMap;
        if (!sm?.enabled) return;
        if (s.camera.aspect < 0.9 && s.focusedId) { sm.autoUpdate = false; if ((gk++ & 1) === 0) sm.needsUpdate = true; }
        else if (!sm.autoUpdate) sm.autoUpdate = true;
      });
      const host = s.renderer?.domElement?.parentElement;
      let asagi = null, cekAsagi = null;
      host?.addEventListener('pointerdown', (e) => { asagi = [e.clientX, e.clientY]; cekAsagi = [e.clientX, e.clientY]; }, true);
      host?.addEventListener('pointerup', (e) => {
        const ref = cekAsagi;
        cekAsagi = null;
        if (!ref || Math.hypot(e.clientX - ref[0], e.clientY - ref[1]) > 8) return;
        if (KS.aktif || bust.aktif) return;
        const cek = cekmeceBul(e.clientX, e.clientY, { dokun: e.pointerType === 'touch' });
        if (cek) {
          panB = null;
          e.stopPropagation();
          cekmeceTikla(cek.userData.cekmece.index);
        }
      }, true);
      monitor = odaMonitoru(s.scene, { reduce });
      const bak = s.debug?.look;
      if (bak && s.camera.aspect < 0.9) Object.assign(bak, YERLER.PORTRE_BAKIS ?? {});
      let panB = null;
      host?.addEventListener('pointerdown', (e) => { panB = e.pointerType === 'touch' && bak && s.camera.aspect < 0.9 && !s.focusedId ? { x: e.clientX, yaw: bak.yaw } : null; });
      host?.addEventListener('pointermove', (e) => {
        if (!panB || e.pointerType !== 'touch' || s.focusedId) return;
        const w = host.clientWidth || 390;
        bak.yaw = THREE.MathUtils.clamp(panB.yaw + ((e.clientX - panB.x) / w) * 1.3, bak.min, bak.max);
        if (Math.abs(e.clientX - panB.x) > 12) kaydirIpucu?.classList.add('gizli');
      });
      host?.addEventListener('pointerup', () => { panB = null; });
      host?.addEventListener('pointercancel', () => { panB = null; cekAsagi = null; });
      kaydirIpucu = s.camera.aspect < 0.9 && !reduce ? (() => { const el = document.createElement('p'); el.className = 'oda-kaydir'; el.textContent = t('oda.kaydir'); root.appendChild(el); return el; })() : null;
      let ipT = 0, ipDokun = null;
      const rafta = () => s.focusedId === 'oyunlar' || !!KS.aktif;
      host?.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || !kutuP) return;
        if (!rafta()) {
          if (kutuP.ipucuNo !== null) kutuP.ipucu(null);
          host.style.cursor = !bust.aktif && cekmeceBul(e.clientX, e.clientY) ? 'pointer' : '';
          return;
        }
        const hr = root.getBoundingClientRect(), x = e.clientX - hr.left, y = e.clientY - hr.top;
        if (performance.now() - ipT < 50) { if (kutuP.ipucuNo !== null) kutuP.ipucu(kutuP.ipucuNo, x, y); return; }
        ipT = performance.now();
        const P = parcaBul(e.clientX, e.clientY), no = P?.kutu?.userData.parca?.no;
        kutuP.ipucu(no ?? null, x, y);
        host.style.cursor = no !== undefined ? 'pointer' : '';
      });
      host?.addEventListener('pointerleave', (e) => { if (e.pointerType === 'touch') return; kutuP?.ipucu(null); host.style.cursor = ''; });
      host?.addEventListener('pointerup', (e) => {
        if (!asagi || Math.hypot(e.clientX - asagi[0], e.clientY - asagi[1]) > 8) return;
        const P = parcaBul(e.clientX, e.clientY);
        if (P) {
          if (P.kutu) {
            let no = P.kutu.userData.parca?.no, m = P.kutu;
            if (e.pointerType === 'touch' && ipDokun && kutuP?.ipucuNo !== null && Math.hypot(e.clientX - ipDokun[0], e.clientY - ipDokun[1]) < 40) {
              no = kutuP.ipucuNo; m = story.api.portfolyo.parcalar().oyun.find((x) => x.userData.parca?.no === no) ?? m;
            }
            if (e.pointerType === 'touch' && kutuP && kutuP.ipucuNo !== no && KS.aktif?.m !== m) {
              const hr = root.getBoundingClientRect();
              kutuP.ipucu(no, e.clientX - hr.left, e.clientY - hr.top, { dokun: true });
              ipDokun = [e.clientX, e.clientY];
              logla('kutu-ipucu', { no: no + 1, dokun: true });
              return;
            }
            ipDokun = null;
            kutuP?.ipucu(null);
            kutuSec(m);
          } else bustAl(P.bust);
          return;
        }
        if (e.pointerType === 'touch') kutuP?.ipucu(null);
      });
    },
    karakter(k) {
      karakter = k;
      karDurum = k ? 'var' : 'yok';
      if (!k) { if (giris === 'dans' && hazirOldu) isimGoster(); return; }
      k.dinle(olay);
      k.xrayHaric?.(['armut', 'masa', 'buzdolabi', 'ekran', 'oyunlar']);
      k.kareSonu?.(() => { fareKaresi(); });
      story?.api?.kadraj?.kemikBagla(() => k.govdeKemikleri ?? [], () => k.deriAglari?.() ?? []);
      robotBagla();
      buzElmaYeri();
      karakterAyarla(k);
      logla('karakter');
      if (hazirOldu && acilis !== 'bitti') takipBasla();
    },
    hazir(cb) {
      hazirOldu = true;
      hazirCb = cb;
      isaret('hazir');
      if (acilis === 'bitti') { hazirCb = null; cb(); return; }
      takipBasla();
      if (giris === 'dans') {
        if (reduce || karDurum === 'yok') isimGoster();
        else yedek = setTimeout(isimGoster, AYAR.dansBekle * 1000);
      }
    },
    basla() {
      if (!story) return;
      if (!story.driven) story.drive(true);
      const v = story.view(), g = story.shotOf(null);
      if (Math.hypot(...v.pos.map((x, i) => x - g.pos[i])) > 30) kameraUc(g, reduce ? 0.01 : 1.2);
      logla('basla');
    },
    sec,
    git(id) {
      if (!story?.hotspots?.some((h) => h.id === id)) return false;
      if (id === aktifDurak) aktifDurak = null;
      return sec(id);
    },
    geri,
    kes,
    parca(tur, i = 0) {
      const pp = story?.api?.portfolyo?.parcalar?.();
      if (!pp) return false;
      if (tur === 'kutu' && pp.oyun[i]) { kutuSec(pp.oyun[i]); return true; }
      if (tur === 'bust') { const b = pp.eser.filter((o) => o.userData.parca?.bust)[i]; if (b) { bustAl(b); return true; } }
      return false;
    },
    cekmece: (i = 0) => cekmeceTikla(i),
    get monitor() { return monitor; },
    get bust() { return bust.aktif ? { ad: bust.aktif.eser.id, durum: 'panel' } : null; },
    kutuOk: (yon) => kutuCevir(yon > 0 ? 1 : -1),
    kutuGeri: () => kutuGeri(),
    get kutu() { const K = KS.aktif; return K ? { no: K.P.no, sayfa: K.sayfa + 1, ustte: K.ustte, durum: K.durum, panel: !!kutuP?.acik, q: K.m.quaternion.toArray().map((x) => +x.toFixed(3)), z: Math.round(K.m.getWorldPosition(V()).z) } : null; },
    kutuIpucu: (no, x = 200, y = 200, o = {}) => kutuP?.ipucu(no, x, y, o),
    get kutuPanel() { return kutuP; },
    armutZorla: (u) => karakter?.armutZorla?.(u),
    get armut() { return karakter?.armut ?? null; },
    get hakkimdaTakip() { return hakkimdaTakip; },
    biggieKadraj,
    kameraUc: (k, sn = 1) => kameraUc(k, sn),
  };
}
