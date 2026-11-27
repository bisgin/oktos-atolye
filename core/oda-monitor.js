// Masadaki monitörlerde tasarım döngüsü (2026-11-03 v5, kullanıcı isteği; senaryo biggie-sunum.md "03.11 güncelleme").
// Faz 2 (2026-11-27): iki siyah kavisli monitör ('monitor_curved_sol_ekran', 'monitor_curved_sag_ekran')
// masa-ekran.mp4 ↔ masa-ekran-sculpt.mp4 videolarını kaydırılmış fazda oynatır; eğik eski monitör kendi dokusunda kalır.
// Eğri ekranlar bulunmazsa yedek olarak 'monitor_ekran' kullanılır. Çıktı: { basla(), dur(), get oynuyor, get sira, get kaynak, get masaVar, get video, get ekranlar }.
import * as THREE from 'three';

const TASARIMLAR = ['duck-hunt', 'super-mario-1-1', 'doom-1993-koridoru', 'itachi-nin-tahti', 'iroh-un-agidi',
  'mortal-kombat-the-pit', 'pokemon-karagoz-savasi', 'rock-lee-ve-gaara', 'kara-sakal-ve-hasir-sapkalilar', 'undertale-karanliklar-efendisi'];
const KOK = new URL('../assets/urunler/diorama/', import.meta.url);
const EN = 640, BOY = 360; // ekran 16:9
const MASA_EKRAN = new URL('../assets/oda/masa-ekran.mp4', import.meta.url).href;
// v8.1 (koordinatör): ikinci video, heykel yontma kaydı; ikisi sırayla (dönüş → yontma → dönüş …), her biri bitince
// ('ended', döngü kapalı) ötekine geçilir. Yontma dosyası yüklenemezse dönüş tek başına döngüde
const MASA_YONTMA = new URL('../assets/oda/masa-ekran-sculpt.mp4', import.meta.url).href;

export function odaMonitoru(scene, { reduce = false } = {}) {
  let sira = (() => { try { return Number(sessionStorage.getItem('oda-monitor-sira')) || 0; } catch { return 0; } })();
  let oynuyor = false;
  let kanallar = null;

  const hedefEkranlar = () => {
    const c = ['monitor_curved_sol_ekran', 'monitor_curved_sag_ekran']
      .map((ad) => scene.getObjectByName(ad))
      .filter(Boolean);
    if (c.length) return c;
    return [scene.getObjectByName('monitor_ekran')].filter(Boolean);
  };

  function kanalKur(ekran, ilkSira = 'donus') {
    const eskiMat = ekran.material;
    const ilk = eskiMat?.map ?? eskiMat?.emissiveMap ?? null;
    const procedural = !ilk;

    let mat = null, video = null, tuval = null, g = null, doku = null;
    let masaVar = null, vMat = null, vDoku = null, mVideo = null, kaynak = null, sira2 = ilkSira, yontmaVar = null;

    function ciz() {
      g.fillStyle = '#121416'; g.fillRect(0, 0, EN, BOY);
      const vw = video.videoWidth || 1, vh = video.videoHeight || 1, k = Math.min(EN / vw, BOY / vh);
      g.drawImage(video, (EN - vw * k) / 2, (BOY - vh * k) / 2, vw * k, vh * k);
      doku.needsUpdate = true;
    }

    function hazirla() {
      if (mat) return true;
      tuval = document.createElement('canvas');
      tuval.width = EN; tuval.height = BOY;
      g = tuval.getContext('2d');
      doku = new THREE.CanvasTexture(tuval);
      doku.colorSpace = THREE.SRGBColorSpace;
      if (ilk) { doku.flipY = ilk.flipY; doku.wrapS = ilk.wrapS; doku.wrapT = ilk.wrapT; doku.repeat.copy(ilk.repeat); doku.offset.copy(ilk.offset); }
      mat = eskiMat.clone();
      mat.map = doku;
      mat.emissiveMap = doku;
      mat.emissive = new THREE.Color(0xffffff);
      mat.emissiveIntensity = procedural ? 0.92 : (eskiMat.emissiveIntensity || 1);
      video = document.createElement('video');
      Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto', crossOrigin: 'anonymous' });
      const once = ekran.onBeforeRender;
      ekran.onBeforeRender = function (...a) {
        if (oynuyor && ekran.material === mat && video.readyState >= 2) ciz();
        return once?.apply(this, a);
      };
      return true;
    }

    function masaHazirla() {
      if (vMat || !hazirla()) return !!vMat;
      mVideo = document.createElement('video');
      Object.assign(mVideo, { muted: true, loop: false, playsInline: true, preload: 'auto', crossOrigin: 'anonymous' });
      mVideo.setAttribute('playsinline', '');
      vDoku = new THREE.VideoTexture(mVideo);
      vDoku.colorSpace = THREE.SRGBColorSpace;
      if (ilk) { vDoku.flipY = ilk.flipY; vDoku.wrapS = ilk.wrapS; vDoku.wrapT = ilk.wrapT; }
      vMat = eskiMat.clone();
      vMat.color = new THREE.Color(0xffffff);
      vMat.map = vDoku;
      vMat.emissiveMap = vDoku;
      vMat.emissive = new THREE.Color(0xffffff);
      vMat.emissiveIntensity = procedural ? 0.92 : (eskiMat.emissiveIntensity || 1);
      if (procedural) { vMat.roughness = 0.24; vMat.metalness = 0.05; }

      mVideo.addEventListener('ended', () => {
        if (!oynuyor || kaynak !== 'masa') return;
        const sonraki = sira2 === 'donus' && yontmaVar !== false ? 'yontma' : 'donus';
        sira2 = sonraki;
        const hedefSrc = sonraki === 'yontma' ? MASA_YONTMA : MASA_EKRAN;
        if (mVideo.src !== hedefSrc) mVideo.src = hedefSrc;
        else mVideo.currentTime = 0;
        if (!reduce) mVideo.play().catch(() => {});
      });

      mVideo.addEventListener('loadeddata', () => {
        if (sira2 === 'yontma') yontmaVar = true;
        masaVar = true;
        const va = (mVideo.videoWidth || 16) / (mVideo.videoHeight || 9), sa = EN / BOY;
        const r = ilk?.repeat ?? { x: 1, y: 1 }, o = ilk?.offset ?? { x: 0, y: 0 };
        const kx = va > sa ? sa / va : 1, ky = va > sa ? 1 : va / sa;
        vDoku.repeat.set(r.x * kx, r.y * ky);
        vDoku.offset.set(o.x + (r.x * (1 - kx)) / 2, o.y + (r.y * (1 - ky)) / 2);
      }, { once: true });

      mVideo.addEventListener('error', () => {
        if (sira2 === 'yontma') {
          yontmaVar = false; sira2 = 'donus'; mVideo.src = MASA_EKRAN;
          if (oynuyor && !reduce) mVideo.play().catch(() => {});
          return;
        }
        masaVar = false;
        if (oynuyor && kaynak === 'masa') { ekran.material = eskiMat; eskiBasla(true); }
      });
      return true;
    }

    function eskiBasla(zorla = false) {
      if ((!zorla && oynuyor) || !hazirla()) return false;
      const ad = TASARIMLAR[sira % TASARIMLAR.length];
      sira = (sira + 1) % TASARIMLAR.length;
      try { sessionStorage.setItem('oda-monitor-sira', String(sira)); } catch { /* yoksay */ }
      kaynak = 'diorama';
      video.src = new URL(`${ad}/donus.mp4`, KOK).href;
      g.fillStyle = '#121416'; g.fillRect(0, 0, EN, BOY); doku.needsUpdate = true;
      ekran.material = mat;
      if (!reduce) video.play().catch(() => {});
      else video.addEventListener('loadeddata', () => ciz(), { once: true });
      return ad;
    }

    return {
      ad: ekran.name,
      basla() {
        if (masaVar !== false && masaHazirla()) {
          kaynak = 'masa';
          if (!mVideo.src) mVideo.src = sira2 === 'yontma' && yontmaVar !== false ? MASA_YONTMA : MASA_EKRAN;
          ekran.material = vMat;
          if (!reduce) mVideo.play().catch(() => {});
          return 'masa-ekran';
        }
        return eskiBasla();
      },
      dur() {
        if (kaynak === 'masa') mVideo?.pause(); else video?.pause();
        if (ekran && eskiMat) ekran.material = eskiMat;
      },
      get kaynak() { return kaynak; },
      get masaVar() { return masaVar; },
      get video() { return kaynak === 'masa' ? sira2 : null; },
    };
  }

  function kurulum() {
    if (kanallar) return kanallar;
    const liste = hedefEkranlar();
    if (!liste.length) return [];
    kanallar = liste.map((ekran, idx) => kanalKur(ekran, idx === 1 ? 'yontma' : 'donus'));
    return kanallar;
  }

  return {
    basla() {
      if (oynuyor) return false;
      const k = kurulum();
      if (!k.length) return false;
      oynuyor = true;
      let ilkSonuc = false;
      for (const ch of k) {
        const r = ch.basla();
        if (!ilkSonuc && r) ilkSonuc = r;
      }
      if (!ilkSonuc) oynuyor = false;
      return ilkSonuc;
    },
    dur() {
      if (!oynuyor) return;
      oynuyor = false;
      for (const ch of (kanallar ?? [])) ch.dur();
    },
    get oynuyor() { return oynuyor; },
    get sira() { return sira; },
    get kaynak() { return oynuyor ? (kanallar?.[0]?.kaynak ?? null) : null; },
    get masaVar() { return kanallar?.[0]?.masaVar ?? null; },
    get video() { return oynuyor ? (kanallar?.[0]?.video ?? null) : null; },
    get ekranlar() { return (kanallar ?? hedefEkranlar()).map((x) => x.ad ?? x.name); },
  };
}
