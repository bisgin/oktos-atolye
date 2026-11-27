// Oda karakterinin başsız durum makinesi testi (core/oda-karakter.js): iniş → masa, kenar ↔ üzerine gelince dönme,
// iptal (nesil), kalk ↔ otur, hareket azaltma. Sahte glTF: gerçek GLB'nin meta'sı ve klip adları/süreleri (yalnız JSON
// bölümü okunur, ağlar çözülmez), birkaç kemik ve yapay iniş eğrisi; sahte oda (katlı koltuk) ve sahte denetleyici
// (kamera, odak, duraklar). Saat sahte: her kare 1/60 sn, iki kare arasında bekleyen sözler boşaltılır (tarayıcının iki
// karesi arası gibi). Rastgele tohumlu; karakterin son seçimleri (localStorage) test bitince geri yazılır.
// Sayfa: lab/karakter-test.html (sonuç sayfada ve window.sonuc'ta). Görünmez Edge'de: python scripts/karakter-test.py
import * as THREE from 'three';
import { karakterOlustur, AYAR } from '../core/oda-karakter.js';
import { OLCU } from '../core/oda-olcu.js';
import { ENGEL, PORT, kitaplikCekmeceleri, portfolyoIskelet } from '../core/oda-portfolyo.js';
import { A, BIGGIE_DURAK, FOCUS } from '../core/oda-yerler.js';
import { robotSurucu, rotaPayi, ROTA, ROBOT_R } from '../core/oda-robot.js';
import { ESERLER } from '../core/cati-veri.js';
import { armut as armutModel } from '../core/cati-esya.js';

const KARE = 1 / 60;
const sonuc = [];
let grup = '';
const kontrol = (ad, kosul, ayrinti = '') => {
  sonuc.push({ grup, ad, gecti: !!kosul, ayrinti: typeof ayrinti === 'string' ? ayrinti : JSON.stringify(ayrinti) });
  return !!kosul;
};
const uzak = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const fark = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
const DANS = /^dans_/;
// İzdeki klipler bu sırayla geçiyor mu (aralarında başkaları olabilir); öğe ad ya da düzenli ifade
function sirali(iz, beklenen) {
  let i = 0;
  for (const e of iz) if (i < beklenen.length && (typeof beklenen[i] === 'string' ? e.klip === beklenen[i] : beklenen[i].test(e.klip ?? ''))) i++;
  return i === beklenen.length;
}
const klipler = (iz) => iz.map((e) => e.klip).filter((k, i, a) => k !== a[i - 1]).join(' → ');

// İki kare arası: bekleyen bütün sözler (görevlerin await zinciri) boşalır. MessageChannel zamanlayıcı gibi kısılmaz
const kanal = new MessageChannel();
let uyan = null;
kanal.port1.onmessage = () => uyan?.();
const bosalt = () => new Promise((r) => { uyan = r; kanal.port2.postMessage(0); });

function tohumla(tohum) {
  let x = tohum;
  const asil = Math.random;
  Math.random = () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
  return () => { Math.random = asil; };
}

// ---- gerçek GLB'den yalnız meta ve klip süreleri ----
let bilgi = null;
async function glbBilgi() {
  const b = await (await fetch('../assets/oda/karakter.glb')).arrayBuffer();
  const dv = new DataView(b), n = dv.getUint32(12, true); // ilk bölüm JSON: uzunluk 12'de, veri 20'den
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n)));
  const sure = {};
  for (const a of j.animations ?? []) sure[a.name] = Math.max(...a.samplers.map((s) => j.accessors[s.input].max[0]));
  return { meta: j.scenes[0].extras?.karakter_meta ?? '{}', sure };
}

// ---- sahte glTF: kök → kalça → göğüs → kafa; klipler kalçanın yüksekliğini sürer ----
function sahteGltf() {
  const M = JSON.parse(bilgi.meta), fps = M.fps ?? 30;
  const scene = new THREE.Group();
  scene.userData.karakter_meta = bilgi.meta;
  const kemik = (ad, z, ust) => { const b = new THREE.Bone(); b.name = ad; b.position.z = z; ust?.add(b); return b; };
  const kok = kemik('kök', 0), kalca = kemik(M.kalca ?? 'kalça', 0.6, kok), gogus = kemik('göğüs', 0.25, kalca);
  const kafa = kemik(M.kafa ?? 'kafa', 0.3, gogus);
  const geo = new THREE.BoxGeometry(0.2, 0.2, 0.2), n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  const govde = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
  govde.add(kok);
  govde.bind(new THREE.Skeleton([kok, kalca, gogus, kafa]));
  scene.add(govde);
  // İniş kliplerinde kalça döngü boyunca 250 mm iner, son bölümde ayakta duruş yüksekliğine gelir (karakter birimi m)
  const animations = Object.entries(bilgi.sure).map(([ad, T]) => {
    const k = M.klip?.[ad], yol = `${kalca.name}.position`;
    const iz = k?.dongu
      ? new THREE.VectorKeyframeTrack(yol, [0, Math.min((k.dongu[1] - 1) / fps, T * 0.9), T], [0, 0, 1.0, 0, 0, 0.75, 0, 0, 0.6])
      : new THREE.VectorKeyframeTrack(yol, [0, T], [0, 0, 0.6, 0, 0, 0.6]);
    return new THREE.AnimationClip(ad, T, [iz]);
  });
  return { scene, animations };
}
// Sahte oda: masanın altına itilmiş katlı koltuk; isteğe bağlı gerçek armut ağı, büst ve oyun kutuları
function sahteOda({ ek = false } = {}) {
  const scene = new THREE.Scene(), C = OLCU.CHAIR;
  const koltuk = new THREE.Group(), ust = new THREE.Group(), sirt = new THREE.Group();
  koltuk.name = 'koltuk'; ust.name = 'koltuk_ust'; sirt.name = 'koltuk_sirt';
  koltuk.position.set(C.x, C.y, 0);
  koltuk.rotation.z = C.rz;
  ust.position.z = -70;
  sirt.rotation.x = -Math.PI / 2;
  const oturak = new THREE.Mesh(new THREE.BoxGeometry(500, 500, 80).translate(0, 0, 40), new THREE.MeshStandardMaterial());
  oturak.name = 'koltuk_oturak';
  ust.add(oturak, sirt);
  koltuk.add(ust);
  scene.add(koltuk);
  let parcalar = null, armutObj = null;
  if (ek) {
    armutObj = armutModel({ seed: 1 });
    armutObj.name = 'armut';
    armutObj.position.set(PORT.armut.x, PORT.armut.y, 0);
    armutObj.rotation.z = PORT.armut.rz;
    scene.add(armutObj);
    const kit = new THREE.Group(), eser = [];
    const modelEserler = ESERLER.filter((e) => e.model);
    modelEserler.forEach((e, i) => {
      const kap = new THREE.Group();
      const boxM = new THREE.Mesh(new THREE.BoxGeometry(120, 120, 280), new THREE.MeshStandardMaterial());
      kap.add(boxM);
      const z0 = i === 0 ? 725 : 1105;
      kap.position.set(-1805, 220, z0 + 140);
      kap.rotation.z = Math.PI / 2;
      kap.userData.parca = { tur: 'eser', ad: e.id, bust: true, eser: e };
      kit.add(kap);
      eser.push(kap);
    });
    scene.add(kit);
    const raf = new THREE.Group(), oyun = [];
    (OLCU.OYUN_KUTU ?? []).forEach((k, i) => {
      const [w, d, h] = k.olcu;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), new THREE.MeshStandardMaterial());
      m.name = `oyun-${i + 1}`;
      m.position.fromArray(k.merkez);
      m.quaternion.fromArray(k.q).normalize();
      const ustQ = new THREE.Quaternion().fromArray(k.ust_q).normalize();
      m.userData.parca = { tur: 'oyun', no: i, yuva: { p: m.position.clone(), q: m.quaternion.clone() }, ustQ, kalin: Math.min(w, d, h), olcu: [w, d, h] };
      raf.add(m);
      oyun.push(m);
    });
    scene.add(raf);
    parcalar = { eser, oyun, kitap: null };
  }
  return { scene, parcalar, armutObj };
}
// Sahte denetleyici: genel plan uzakta; klavye durağı masa başındaki karakteri kaplar (kenar gerekir), saksı kaplamaz
function sahteHikaye() {
  const camera = new THREE.PerspectiveCamera(46, 16 / 9, 10, 60000);
  camera.up.set(0, 0, 1);
  const shots = {
    genel: { pos: [0, -4200, 1700], target: [-300, 1000, 900] },
    klavye: { pos: [-860, 420, 1250], target: [-855, 1340, 760] },
    saksi: { pos: [1300, 600, 1500], target: [1300, 1700, 900] },
  };
  camera.position.set(...shots.genel.pos);
  return { camera, focusedId: null, ready: true, hotspots: [{ id: 'klavye' }, { id: 'saksi' }], shotOf: (id) => shots[id ?? 'genel'] };
}

// Bir karakter ve onu kare kare süren saat. iz: klip ve yer değiştikçe { t, klip, yer } (t sahte saatin saniyesi)
function kur({ zorla = 'merdiven', otur = 'otur', reduce = false, sunum = false, ek = false } = {}) {
  localStorage.setItem('oktos.karakter.son.otur', otur === 'otur' ? 'otur2' : 'otur'); // iki seçenekten öteki seçilir
  const k = karakterOlustur(sahteGltf(), { reduce, zorla, sunum });
  const hikaye = sahteHikaye();
  const oda = sahteOda({ ek });
  k.sahneye(oda.scene, {});
  k.bagla(hikaye);
  const D = k.debug, iz = [];
  let t = 0;
  const adim = async () => {
    D.update(t, KARE);
    await bosalt();
    t += KARE;
    const d = k.durum, son = iz[iz.length - 1];
    if (!son || son.klip !== d.klip || son.yer !== d.yer) iz.push({ t, klip: d.klip, yer: d.yer });
  };
  const s = {
    k, D, hikaye, iz, oda,
    get t() { return t; },
    async sure(sn) { for (let i = 0; i < Math.round(sn / KARE); i++) await adim(); },
    async kadar(f, sn = 60) { for (let i = 0; i < Math.round(sn / KARE) && !f(); i++) await adim(); return !!f(); },
  };
  return s;
}

// ---- senaryolar ----
async function inisMasa(zorla) {
  grup = `İniş → masa (${zorla})`;
  const s = kur({ zorla }), { k, D } = s, sa = D.M.klip.sirt_ac;
  if (D.akt.has('masa_otur')) return inisMasa83(s, zorla);
  k.asagi();
  let basta = null;
  await s.kadar(() => (basta ??= k.durum.klip === 'sirt_ac' ? { uz: uzak(D.ben, D.koltuk) } : null), 90);
  await s.kadar(() => k.durum.klip !== 'sirt_ac', 20);
  const birakti = { x: D.koltuk.x, y: D.koltuk.y };
  const vardi = await s.kadar(() => k.durum.klip === 'yaz', 60);
  kontrol('yaz klibine varır', vardi, `${s.t.toFixed(1)} sn (sahte iniş eğrisiyle)`);
  kontrol('sıra: iniş → dans → sırt açma → otur → kaydır → yaz', sirali(s.iz, [zorla, DANS, 'sirt_ac', /^otur2?$/, 'kaydir', 'yaz']), klipler(s.iz));
  kontrol('sırt açma kavrama uzaklığından başlar (meta)', basta && Math.abs(basta.uz - sa.kavrama) < 1, `${basta?.uz.toFixed(1)} mm, meta ${sa.kavrama}`);
  kontrol('klibin bıraktığı yer = türetilen koltuk yeri', uzak(birakti, D.koltukYeri) < 1, `${uzak(birakti, D.koltukYeri).toFixed(2)} mm`);
  kontrol('koltuk masadan düz çekildi', Math.abs(D.koltukYeri.x - OLCU.CHAIR.x) < 1e-6 && OLCU.CHAIR.y - D.koltukYeri.y > 300, D.koltukYeri);
  kontrol('masa başında, koltuk bağlı', uzak(D.ben, D.YER.masa) < 1 && D.koltuk.bagli && D.koltuk.katlama === 0, k.durum);
  kontrol('açık sırt OLCU.CHAIR.sirtDik', Math.abs(D.koltuk.sirt.rotation.x - OLCU.CHAIR.sirtDik) < 1e-9, D.koltuk.sirt.rotation.x);
  kontrol('tek bekleyen kare işi (masa döngüsü)', D.bekleyen() === 1, D.bekleyen());
}

// v8.3 (Blender masa_otur / masa_kalk): Biggie gövdenin klipteki başlangıcına yürür, kök masa durağına geçer, sandalye
// koltuk_yol'da (başı OLCU.CHAIR, sonu yaz'ın koltuk uzaklığı); sırt açma ve kayma yok
async function inisMasa83(s, zorla) {
  const { k, D } = s, mo = D.M.klip.masa_otur;
  k.asagi();
  let basta = null;
  await s.kadar(() => (basta ??= k.durum.klip === 'masa_otur' ? { ben: { x: D.ben.x, y: D.ben.y }, koltuk: { x: D.koltuk.x, y: D.koltuk.y, rz: D.koltuk.rz } } : null), 90);
  const vardi = await s.kadar(() => k.durum.klip === 'yaz', 60);
  kontrol('yaz klibine varır', vardi, `${s.t.toFixed(1)} sn (sahte iniş eğrisiyle)`);
  kontrol('sıra: iniş → dans → masa_otur → yaz (sırt açma, kayma yok)', sirali(s.iz, [zorla, DANS, 'masa_otur', 'yaz']) && !s.iz.some((e) => /sirt_ac|kaydir|^otur2?$/.test(e.klip ?? '')), klipler(s.iz));
  kontrol('masa_otur kökü masa durağında, sandalye OLCU.CHAIR\'dan başlar (koltuk_yol başı)', basta && uzak(basta.ben, D.YER.masa) < 1 && uzak(basta.koltuk, OLCU.CHAIR) < 2, JSON.stringify(basta));
  kontrol('masa başında, koltuk bağlı, yaz\'ın koltuk uzaklığında', uzak(D.ben, D.YER.masa) < 1 && D.koltuk.bagli && Math.abs(uzak(D.koltuk, D.ben) - Math.abs(D.M.klip.yaz.koltuk ?? mo.koltuk ?? 0)) < 2, `${uzak(D.koltuk, D.ben).toFixed(1)} mm`);
  kontrol('açık sırt OLCU.CHAIR.sirtDik', Math.abs(D.koltuk.sirt.rotation.x - OLCU.CHAIR.sirtDik) < 1e-9, D.koltuk.sirt.rotation.x);
  kontrol('tek bekleyen kare işi (masa döngüsü)', D.bekleyen() === 1, D.bekleyen());
}

async function kenarDonme() {
  grup = 'Kenar ↔ üzerine gelince dönme';
  const s = kur(), { k, D, hikaye } = s, Y = D.YER, n = k.nesne;
  k.masayaKoy();
  await s.sure(0.5);
  D.fare.zone = 'kalemlik';
  await s.sure(0.1);
  kontrol('üstünden geçerken dönmez (donBekle)', D.donus.hedef === 0, D.donus.hedef);
  await s.sure(1.5);
  kontrol('fare gizli üründe: koltukla döner, yazmayı bırakır', Math.abs(D.donus.a - AYAR.donDurak.kalemlik) < 0.03 && k.durum.klip === 'bekle', `${D.donus.a.toFixed(3)} ${k.durum.klip}`);
  kontrol('dönüş yere yazılır: oturak ekseni çevresinde, ψ + dönüş', Math.abs(n.rotation.z - D.ben.psi - D.donus.a) < 1e-6
    && Math.abs(uzak(n.position, D.koltuk) - uzak(D.ben, D.koltuk)) < 1e-6 && Math.abs(D.koltuk.ust.rotation.z - D.donus.a) < 1e-6,
  `ψ ${D.ben.psi.toFixed(3)} yer ${n.rotation.z.toFixed(3)} oturak ${D.koltuk.ust.rotation.z.toFixed(3)}`);
  // Yakın plan gelince (dönükken): dönüş bırakılır, koltuk kenara kayar
  hikaye.focusedId = 'klavye';
  const t0 = s.t;
  const vardi = await s.kadar(() => uzak(D.ben, Y.kenar) < 5 && k.durum.klip !== 'kaydir', 5);
  const T = (Math.max(uzak(Y.masa, Y.kenar) / AYAR.hizKaydir, Math.abs(fark(Y.masa.psi, Y.kenar.psi)) / AYAR.donusKaydir) / AYAR.kenarHiz + 0.4) / AYAR.tempo;
  kontrol('yakın planda kenara kayar (~1,3 sn)', vardi && Math.abs(s.t - t0 - T) < 0.1, `${(s.t - t0).toFixed(2)} sn, beklenen ${T.toFixed(2)}`);
  kontrol('imleç sıfırlandı, dönüş hedefi yok', D.fare.zone === null && D.donus.hedef === 0, `${D.fare.zone} ${D.donus.hedef}`);
  D.fare.zone = 'kalemlik';
  await s.sure(1);
  kontrol('yakın plandayken fare döndürmez', D.donus.hedef === 0 && Math.abs(D.donus.a) < 0.05 && k.durum.klip === 'muzik', `${D.donus.a.toFixed(3)} ${k.durum.klip}`);
  // Yakın plan gidince masaya döner; dönme yeniden çalışır
  hikaye.focusedId = null;
  const dondu = await s.kadar(() => uzak(D.ben, Y.masa) < 1 && k.durum.klip === 'yaz', 8);
  kontrol('yakın plan gidince masaya döner', dondu, `${k.durum.klip} ${uzak(D.ben, Y.masa).toFixed(0)} mm`);
  D.fare.zone = 'klavye';
  await s.sure(1.5);
  kontrol('masada yeniden döner (klavye: saat yönünde)', Math.abs(D.donus.a - AYAR.donDurak.klavye) < 0.03, D.donus.a.toFixed(3));
  D.fare.zone = null;
  await s.sure(0.2);
  kontrol('fare kısa ayrılınca dönük kalır (donBirak)', D.donus.hedef === AYAR.donDurak.klavye, D.donus.hedef);
  await s.sure(1.5);
  kontrol('fare gidince geri döner, yazmaya döner', Math.abs(D.donus.a) < 0.03 && k.durum.klip === 'yaz', `${D.donus.a.toFixed(3)} ${k.durum.klip}`);
  hikaye.focusedId = 'saksi';
  await s.sure(2);
  kontrol('karakteri kaplamayan durakta masada kalır', uzak(D.ben, Y.masa) < 1 && k.durum.klip === 'yaz', k.durum);
  kontrol('tek bekleyen kare işi', D.bekleyen() === 1, D.bekleyen());
}

async function iptal() {
  grup = 'İptal (nesil)';
  let s = kur({ zorla: 'merdiven' }), { k, D } = s;
  k.asagi();
  await s.kadar(() => k.durum.yer === 'merdiven' && D.ben.inis.tau > D.ben.inis.T * 0.5, 60);
  const tau0 = D.ben.inis.tau;
  k.yukari();
  await s.sure(0.5);
  kontrol('merdivenin ortasında yukarı: kaldığı yerden tırmanır', D.ben.inis.tau < tau0 && k.durum.yer === 'merdiven', `τ ${tau0.toFixed(2)} → ${D.ben.inis.tau.toFixed(2)}`);
  const ustte = await s.kadar(() => k.durum.yer === 'ust', 60);
  kontrol('üst kata varır, görünmez', ustte && !D.ben.gorunur, k.durum);
  await s.sure(0.2);
  kontrol('araç toplanıyor', D.ben.arac === 'merdiven', D.ben.arac);
  const i0 = s.iz.length;
  k.asagi(); // toplanırken
  let vardi = await s.kadar(() => k.durum.klip === 'yaz', 120);
  const yeni = s.iz.slice(i0);
  const oturSira = D.akt.has('masa_otur') ? ['masa_otur'] : ['sirt_ac', /^otur2?$/];
  kontrol('toplanırken aşağı: aynı araçla iner, dans eder, oturur', vardi && D.ben.arac === 'merdiven' && sirali(yeni, ['merdiven', DANS, ...oturSira, 'yaz']), klipler(yeni));
  kontrol('tek bekleyen kare işi', D.bekleyen() === 1, D.bekleyen());

  s = kur({ zorla: 'ip' }); ({ k, D } = s);
  k.asagi();
  await s.kadar(() => k.durum.yer === 'zemin' && k.durum.klip === 'yuru', 60);
  await s.sure(1);
  k.yukari();
  const merdivende = await s.kadar(() => k.durum.yer === 'merdiven', 30);
  const inisY = OLCU.BALCONY.y1 - 40 - D.M.ip.mesafe;
  kontrol('yürürken yukarı: iniş yerine döner', merdivende && Math.abs(D.ben.y - inisY) < 1, `y ${D.ben.y.toFixed(1)}, beklenen ${inisY}`);
  const ust2 = await s.kadar(() => k.durum.yer === 'ust' && D.ben.arac === null, 60);
  kontrol('tırmanır, ip toplanır, dans etmeden', ust2 && !s.iz.some((e) => DANS.test(e.klip ?? '')), klipler(s.iz));

  s = kur(); ({ k, D } = s);
  k.asagi(); k.yukari(); k.asagi(); // aynı karede: yalnız son görev yürür
  vardi = await s.kadar(() => k.durum.klip === 'yaz', 120);
  kontrol('art arda aşağı, yukarı, aşağı: bir kez iner, oturur', vardi && s.iz.filter((e) => DANS.test(e.klip ?? '')).length === 1 && D.bekleyen() === 1, klipler(s.iz));
}

async function kalkOtur(otur) {
  grup = `Kalk ↔ otur (${otur})`;
  let s = kur({ otur }), { k, D } = s;
  // v8.3: Blender masa_otur / masa_kalk varsa oturma ve kalkma onlar (otur / otur2 ve kaydir kullanılmaz)
  const Y83 = D.akt.has('masa_otur'), KALK = Y83 ? 'masa_kalk' : 'kalk', OTUR = Y83 ? 'masa_otur' : otur;
  kontrol('oturma klibi', D.oturAd === otur, D.oturAd);
  k.masayaKoy();
  await s.sure(0.5);
  k.yukari();
  await s.kadar(() => k.durum.klip === KALK, 15);
  await s.sure(0.3);
  let i0 = s.iz.length, kalkEn = 0;
  const kalkT = D.akt.get(KALK).clip.duration;
  k.asagi(); // kalkarken
  const vardi = await s.kadar(() => {
    if (k.durum.klip === KALK) kalkEn = Math.max(kalkEn, D.akt.get(KALK).act.time);
    return k.durum.klip === 'yaz';
  }, 60);
  let yeni = s.iz.slice(i0);
  kontrol('kalkarken aşağı: kalkış biter, yeniden oturur', vardi && kalkEn >= kalkT - 0.05 && sirali(yeni, Y83 ? [OTUR, 'yaz'] : [otur, 'kaydir', 'yaz'])
    && !yeni.some((e) => /merdiven|^ip$|sirt_ac|dans_/.test(e.klip ?? '')), `${klipler(yeni)}; kalk ${kalkEn.toFixed(2)}/${kalkT.toFixed(2)} sn`);
  kontrol('masa başında, koltuk klibin dediği uzaklıkta', uzak(D.ben, D.YER.masa) < 1 && D.koltuk.bagli
    && Math.abs(uzak(D.koltuk, D.ben) - Math.abs(D.M.klip.yaz.koltuk)) < 1, `${uzak(D.koltuk, D.ben).toFixed(1)} mm`);

  s = kur({ otur }); ({ k, D } = s);
  k.asagi();
  await s.kadar(() => k.durum.klip === OTUR, 90);
  await s.sure(0.3);
  i0 = s.iz.length;
  let oturEn = 0;
  const oturT = D.akt.get(OTUR).clip.duration;
  k.yukari(); // otururken
  const ustte = await s.kadar(() => {
    if (k.durum.klip === OTUR) oturEn = Math.max(oturEn, D.akt.get(OTUR).act.time);
    return k.durum.yer === 'ust' && D.ben.arac === null;
  }, 90);
  yeni = s.iz.slice(i0);
  kontrol('otururken yukarı: oturuş biter, kalkıp tırmanır', ustte && oturEn >= oturT - 0.05 && sirali(yeni, [KALK, 'yuru', 'merdiven']),
    `${klipler(yeni)}; ${OTUR} ${oturEn.toFixed(2)}/${oturT.toFixed(2)} sn`);
  kontrol('koltuk bırakıldı', !D.koltuk.bagli, D.koltuk.bagli);
}

// ---- v7 klip sözleşmesi (GLB'nin kendisinden): armut_* ve diz zinciri klipleri, meta alanları, zincir uçlarının aynı poz olması ----
// Uç uyumu GLB'nin hayvan verisinden bağımsız ölçülür: A klibinin son örneği ile B'nin ilk örneği, kanal kanal (kanal klipte
// yoksa düğümün dinlenme değeri). Dönüş: en büyük açı (derece); yer: en büyük fark (karakter birimi × 1500 = mm).
async function glbKanallar() {
  const b = await (await fetch('../assets/oda/karakter.glb')).arrayBuffer();
  const dv = new DataView(b), n = dv.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n)));
  const binBas = 20 + n + 8;
  const oku = (ai) => {
    const a = j.accessors[ai], v = j.bufferViews[a.bufferView], k = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    const bas = binBas + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), adim = v.byteStride ?? k * 4, out = [];
    for (let i = 0; i < a.count; i++) { const e = []; for (let c = 0; c < k; c++) e.push(dv.getFloat32(bas + i * adim + c * 4, true)); out.push(e); }
    return out;
  };
  const klip = {};
  for (const a of j.animations ?? []) {
    const ch = {};
    for (const c of a.channels) {
      if (c.target.path === 'scale' || c.target.path === 'weights') continue;
      const s = a.samplers[c.sampler], o = oku(s.output);
      ch[`${c.target.node}/${c.target.path}`] = { ilk: o[0], son: o[o.length - 1] };
    }
    klip[a.name] = ch;
  }
  return { j, klip };
}
function ucFarki(G, a, b) {
  const A = G.klip[a], B = G.klip[b];
  let der = 0, mm = 0, nerede = '';
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const [nd, yol] = k.split('/'), node = G.j.nodes[+nd];
    const dn = yol === 'rotation' ? (node.rotation ?? [0, 0, 0, 1]) : (node.translation ?? [0, 0, 0]);
    const x = A[k]?.son ?? dn, y = B[k]?.ilk ?? dn;
    if (yol === 'rotation') {
      const d = Math.min(1, Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3])), aci = (2 * Math.acos(d) * 180) / Math.PI;
      if (aci > der) { der = aci; nerede = node.name; }
    } else {
      const u = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 1500;
      if (u > mm) mm = u;
    }
  }
  return { der, mm, nerede };
}
async function sozlesme7() {
  grup = 'Klip sözleşmesi v7 (GLB)';
  const M = JSON.parse(bilgi.meta), K = M.klip ?? {}, S = bilgi.sure;
  const yeni = ['armut_yat', 'armut_uyukla', 'armut_kalk', 'diz_bekle', 'kutu_cevir_sag', 'kutu_cevir_sol', 'kutu_rafa_birak'];
  kontrol('yeni klipler GLB\'de (animasyon + meta)', yeni.every((a) => S[a] > 0 && K[a]), yeni.filter((a) => !(S[a] > 0 && K[a])).join(', '));
  kontrol('tv_armut kalktı, takma adı armut_* üçlüsü', !S.tv_armut && JSON.stringify(M.takma_ad?.tv_armut) === JSON.stringify(['armut_yat', 'armut_uyukla', 'armut_kalk']), M.takma_ad);
  const g = K.armut_yat?.armut?.gomulu ?? {};
  // v8.2 (05.11): armut daha alçak ve yatık ezilir (oturak 250, sırt 560, 48°), tepe yayılır (ust_yayilma), ortası çukur (cukur_mm)
  kontrol('armut.gomulu v8.2: oturak 250, sırt 560, sırt 45–52°, yayılma ve çukur', g.oturak_mm === 250 && g.sirt_mm === 560 && g.sirt_egim_derece >= 45 && g.sirt_egim_derece <= 52
    && g.ust_yayilma > 0 && g.cukur_mm > 0 && g.z_harita?.length === 3 && g.z_harita[1][0] > 400 && g.z_harita[2][0] > g.z_harita[1][0], g);
  const yeni82 = ['bust_al_alt', 'bust_al_orta', 'bust_birak_alt', 'bust_birak_orta', 'bust_tut', 'bust_tut_yuru', 'fare', 'elma_isir_1', 'elma_isir_2', 'elma_isir_3', 'elma_isir_4', 'elma_tut', 'elma_tut_yuru'];
  const yeni83 = ['masa_otur', 'masa_kalk', 'elma_tut_otur', 'elma_isir_otur_1', 'elma_isir_otur_4', 'elma_firlat_otur'];
  kontrol('v8.3 klipleri GLB\'de (masa, oturarak elma; sandalye yolu, atış)', yeni83.every((a) => S[a] > 0 && K[a]) && K.masa_otur?.koltuk_yol?.length > 10
    && K.elma_firlat_otur?.onerilen_hiz_mm_s?.length === 3 && (K.elma_firlat_otur?.tepe_z_mm ?? 9e9) <= 2200, yeni83.filter((a) => !(S[a] > 0 && K[a])).join(', '));
  // v8.4 (05.11, kullanıcı: "kol kopmuş", "fareyi tutmuyor"): büst tutuşunda sağ kol erişim sınırında değil, bilek düz,
  // avuç tabanda; fare odadakiyle aynı biçimde, avuç sırtta, parmaklar fareye girmez, uçları ön kenarı geçmez
  const bt = K.bust_tut?.bilek, by = K.bust_tut_yuru?.bilek;
  kontrol('v8.4 büst: sağ kol bükük, bilek düz (erişim ≤ 0,95, bilek bükümü ≤ 25°, bilekte burgu ≤ 30°), avuç tabanda (−2…3 mm)',
    [bt, by].every((b) => b?.R && b.R.erisim <= 0.95 && b.R.bilek_bukum_derece <= 25 && b.R.bilekte_burgu_derece <= 30)
    && (bt?.avuc_taban_mm ?? []).length > 0 && bt.avuc_taban_mm.every((g) => g >= -2 && g <= 3), JSON.stringify({ tut: bt?.R, yuru: by?.R, avuc: bt?.avuc_taban_mm }));
  const fm = K.fare?.fare, fo = fm?.oturus;
  kontrol('v8.4 fare: ergonomik biçim OLCU.MOUSE.form ile aynı, masa + mat yüksekliğinde, avuç sırtta (0–3 mm), parmaklar girmez (≥ −1 mm), uçlar ön kenarın gerisinde, kol ≤ 0,95',
    fm?.form === 'ergonomik_sag_v84' && JSON.stringify(fm.form_ayar) === JSON.stringify(OLCU.MOUSE.form) && fm.masa_z_mm === OLCU.DESK.top + OLCU.MAT.t - 335
    && fo?.avuc_mm?.[0] >= 0 && fo.avuc_mm[1] <= 3 && fo.parmak_min_mm >= -1 && fo.on_kenar_min_mm >= 0 && fm.bilek?.erisim <= 0.95 && fm.el_kayma_mm <= 1,
    JSON.stringify({ form: fm?.form, z: fm?.masa_z_mm, oturus: fo, bilek: fm?.bilek }));
  // v8.5 (05.11, kullanıcı: "başlarda havayı tutuyor", "elma alırken buzdolabının içine giriyor"): fare 12. karede avuçla
  // kavranır (kavrayış biçimi havada), oda harmanı ≤ 0,15 sn; buzdolabında gövde/kol/el katı gövdeye (duvar, tavan, raf)
  // girmez, gövde ve baş açıklıktan içeri girmez; elma odadaki buzdolabının içinde (raf üstü, ön yüzden içeride)
  kontrol('v8.5 fare: ilk kavrayış ≤ 14. kare, giriş harmanı ≤ 0,2 sn, tut 12',
    K.fare?.ilk_kavrayis > 0 && K.fare.ilk_kavrayis <= 14 && K.fare.giris_solma_sn <= 0.2 && K.fare.tut?.[0] <= 14, JSON.stringify({ ilk: K.fare?.ilk_kavrayis, solma: K.fare?.giris_solma_sn, tut: K.fare?.tut }));
  const bk = (a) => K[a]?.govde_kesisim;
  kontrol('v8.5 buzdolabı: gövde, kol, el katı gövdeye ≤ 1 mm; gövde açıklıktan içeri ≤ 1 mm (buzdolabi_ac, _bos)',
    ['buzdolabi_ac', 'buzdolabi_bos'].every((a) => bk(a) && ['govde', 'kol', 'el', 'govde_bosluk'].every((g) => bk(a)[g].en_derin_mm <= 1)),
    JSON.stringify(['buzdolabi_ac', 'buzdolabi_bos'].map((a) => bk(a) && Object.fromEntries(['govde', 'kol', 'el', 'govde_bosluk'].map((g) => [g, bk(a)[g].en_derin_mm])))));
  const ey85 = K.buzdolabi_ac?.elma?.buzdolabi_yerel_mm;
  kontrol('v8.5 elma: buzdolabının içinde, raf üstünde, ön yüzden ≥ 40 mm içeride',
    ey85?.length === 3 && ey85[0] >= -OLCU.FRIDGE.d / 2 + 40 && ey85[0] <= OLCU.FRIDGE.d / 2 && Math.abs(ey85[1]) <= OLCU.FRIDGE.w / 2 - 60 && Math.abs(ey85[2] - OLCU.FRIDGE.shelf) <= 3, ey85);
  kontrol('v8.2 klipleri GLB\'de (animasyon + meta), soketler', yeni82.every((a) => S[a] > 0 && K[a]) && K.bust_tut?.bust?.el_yerel?.length === 3 && K.fare?.fare?.el_yerel_q?.length === 4
    && K.yaz?.tus?.length > 50, yeni82.filter((a) => !(S[a] > 0 && K[a])).join(', '));
  const egri = (a) => K[a]?.armut?.ezilme_egrisi ?? [];
  const tekdu = (e, yon) => e.every((p, i) => i === 0 || (yon > 0 ? p[1] >= e[i - 1][1] - 1e-9 : p[1] <= e[i - 1][1] + 1e-9));
  const icinde = (e, a) => e.every(([f, t]) => f >= 1 && (f - 1) / 30 <= S[a] + 2 / 30 + 1e-6 && t >= 0 && t <= 1);
  const ey = egri('armut_yat'), eu = egri('armut_uyukla'), ek = egri('armut_kalk');
  kontrol('ezilme_egrisi armut_yat: 0 → 1, azalmaz', ey.length > 10 && ey[0][1] === 0 && ey.at(-1)[1] === 1 && tekdu(ey, 1) && icinde(ey, 'armut_yat'), ey.length);
  kontrol('ezilme_egrisi armut_uyukla: hep 1', eu.length >= 2 && eu.every((p) => p[1] === 1), eu);
  kontrol('ezilme_egrisi armut_kalk: 1 → 0, artmaz', ek.length > 10 && ek[0][1] === 1 && ek.at(-1)[1] === 0 && tekdu(ek, -1) && icinde(ek, 'armut_kalk'), ek.length);
  kontrol('döngüler: armut_uyukla, diz_bekle tekrar', K.armut_uyukla?.tekrar === true && K.diz_bekle?.tekrar === true);
  for (const [a, yon] of [['kutu_cevir_sag', -1], ['kutu_cevir_sol', 1]]) {
    const d = K[a]?.kutu?.don ?? [], el = K[a]?.kutu?.elde ?? {};
    const sure = Object.values(el).flat().every(([x, y]) => x >= 1 && y > x && (y - 1) / 30 <= S[a] + 1e-6);
    kontrol(`${a}: kutu 0 → ${90 * yon}°, tekdüze, eller elde aralığında`, d.length > 10 && d[0][1] === 0 && d.at(-1)[1] === 90 * yon && tekdu(d, yon) && sure
      && Object.keys(el).length === 2 && S[a] >= 1 && S[a] <= 1.6, `${d.at(-1)?.[1]} ${JSON.stringify(el)} ${S[a]?.toFixed(2)} sn`);
  }
  const kb = K.kutu_rafa_birak?.kutu ?? {}, ka = K.kutu_al_diz?.kutu ?? {};
  kontrol('kutu_rafa_birak: raftan alır, kutu_al_diz\'in gözüne koyar', K.kutu_rafa_birak?.al < K.kutu_rafa_birak?.birak
    && JSON.stringify(kb.ust_merkez) === JSON.stringify(ka.ust_merkez) && JSON.stringify(kb.ic_merkez) === JSON.stringify(ka.ic_merkez), kb);
  const G = await glbKanallar();
  const ciftler = [['diz_cok', 'kutu_al_diz'], ['kutu_al_diz', 'diz_bekle'], ['diz_bekle', 'diz_bekle'], ['diz_bekle', 'kutu_cevir_sag'], ['kutu_cevir_sag', 'diz_bekle'],
    ['diz_bekle', 'kutu_cevir_sol'], ['kutu_cevir_sol', 'diz_bekle'], ['diz_bekle', 'kutu_rafa_birak'], ['kutu_rafa_birak', 'kutu_al_diz'], ['kutu_rafa_birak', 'diz_kalk'],
    ['diz_bekle', 'diz_kalk'], ['armut_yat', 'armut_uyukla'], ['armut_uyukla', 'armut_uyukla'], ['armut_uyukla', 'armut_kalk']];
  for (const [a, b] of ciftler) {
    if (!G.klip[a] || !G.klip[b]) { kontrol(`uç uyumu ${a} → ${b}`, false, 'klip yok'); continue; }
    const f = ucFarki(G, a, b);
    kontrol(`uç uyumu ${a} → ${b} (≤ 2°, ≤ 5 mm)`, f.der <= 2 && f.mm <= 5, `${f.der.toFixed(2)}° (${f.nerede}), ${f.mm.toFixed(1)} mm`);
  }
}

// v8 (2026-11-04): armut sol duvarın önüne taşındı, kara tahta kalktı. Odanın ortasından (sunumda Biggie'nin beklediği
// yer) her durağın duruş yerine engellere (PORT ENGEL dahil) değmeyen yol var; armudun oturuş kökü (eksenin 515 mm önü)
// armut engelinin dışında
async function yolV8() {
  grup = 'Yol ve engeller (v8)';
  const { k, D } = kur({ zorla: 'merdiven' });
  k.sunumAyar({ engel: ENGEL });
  const E = D.engeller(), bas = { x: 520, y: 760 };
  const A = PORT.armut, on = [Math.sin(A.rz), -Math.cos(A.rz)], kok = { x: A.x + on[0] * 515, y: A.y + on[1] * 515 };
  const hedefler = { armut: kok, ...Object.fromEntries(BIGGIE_DURAK.filter((d) => !d.capa && d.id !== 'masa').map((d) => [d.id, { x: d.yer[0], y: d.yer[1] }])) };
  const yok = [];
  for (const [id, h] of Object.entries(hedefler)) {
    const yol = D.yolBul(bas, h, E);
    if (!yol || !yol.length) yok.push(id);
  }
  kontrol('ortadan her durağa yol var (armut kökü, kitaplık, kutu oyunları, buzdolabı, çöp)', !yok.length, yok);
  kontrol('armudun oturuş kökü armudun engelinin (420 mm) dışında', Math.hypot(kok.x - A.x, kok.y - A.y) > 420, kok);
  kontrol('kara tahta engeli ve durağı yok', !ENGEL.some((e) => e.ad === 'tahta') && !BIGGIE_DURAK.some((d) => d.id === 'hakkimda'));
}

// v8.5: kutu oyunları durağı (rafın +y ucu), çöp köşede (hiçbir durak çöpün önünde değil), balkondan her durağa yol
async function duraklarV85() {
  grup = 'Duraklar ve çöp (v8.5)';
  const { k, D } = kur({ zorla: 'merdiven' });
  k.sunumAyar({ engel: ENGEL });
  const E = D.engeller(), O = BIGGIE_DURAK.find((d) => d.id === 'oyunlar'), R = PORT.oyunRafi, F = OLCU.FRIDGE, C = PORT.cop;
  const [x, y] = O.yer;
  kontrol('kutu durağı rafın +y (buzdolabı) ucunda: buzdolabının önü ile rafın ucu arası, ikisine de ≥ 200 mm',
    y > R.y + R.en / 2 && y < F.y - F.w / 2 && x < 1695 && Math.hypot(x - 1550, y - (F.y - F.w / 2)) >= 200 && Math.hypot(x - 1695, y - (R.y + R.en / 2)) >= 200, O.yer);
  kontrol('kutu durağında yüzü rafa (ψ 30–70°) ve v8.5 klip adları tanımlı', O.yon >= 30 && O.yon <= 70 && O.kutuV85?.al && Array.isArray(O.kutuV85.ust), O.kutuV85);
  // Engel kutuları köşede kare büyür (kutuKeser): durak bir engelin kare payının içinde olmasın (yol bulunamaz)
  const icerde = E.filter((e) => e.k && x > e.k[0] - AYAR.pay && x < e.k[1] + AYAR.pay && y > e.k[2] - AYAR.pay && y < e.k[3] + AYAR.pay);
  kontrol('kutu durağı hiçbir engelin (kare) payının içinde değil', !icerde.length, icerde.map((e) => e.ad ?? e.k));
  const balkon = { x: 1560, y: 3057.5 }, yok = [];
  for (const d of BIGGIE_DURAK.filter((d) => !d.capa && d.id !== 'masa')) {
    const h = { x: d.yer[0], y: d.yer[1] };
    if (!D.serbest(balkon, h, E) && D.yolBul(balkon, h, E).length < 2) yok.push(d.id);
  }
  kontrol('balkondan (inişin sonu) her durağa yol var', !yok.length, yok);
  kontrol('çöp köşede: sağ duvar ve arka duvarın süpürgeliğine ≤ 30 mm, buzdolabının arkasında',
    OLCU.ROOM.x1 - 14 - (C.x + C.r) <= 30 && OLCU.ROOM.y1 - 14 - (C.y + C.r) <= 30 && C.y - C.r >= F.y + F.w / 2, C);
  // Kutular gözün önünde (OLCU.OYUN_KUTU; −90° z: modelin genişliği dünya y, derinliği dünya x): yakın yüz ön kenardan
  // (x 1695) ≤ 60 mm içeride, kutu gözünün içinde (y ve z), aynı gözdeki kutular birbirine girmez
  const OK = OLCU.OYUN_KUTU ?? [], onX = 1695, gozYc = [105, -250, -605], kut = OK.map((k) => {
    const [w, d, h] = k.olcu, [x, y, z] = k.merkez;
    return { no: k.no, goz: k.goz, x0: x - d / 2, x1: x + d / 2, y0: y - w / 2, y1: y + w / 2, z0: z - h / 2, z1: z + h / 2 };
  });
  const derin = kut.filter((b) => b.x0 - onX > 60 || b.x0 < onX).map((b) => [b.no, Math.round(b.x0 - onX)]);
  kontrol('kutular gözün önünde: yakın yüz rafın ön kenarından 0–60 mm içeride (8 kutu)', OK.length === 8 && !derin.length, derin.length ? derin : kut.map((b) => Math.round(b.x0 - onX)));
  const tasan = kut.filter((b) => b.y0 < gozYc[b.goz - 1] - 169.5 - 0.5 || b.y1 > gozYc[b.goz - 1] + 169.5 + 0.5 || b.z0 < 38 - 0.5 || b.z1 > 382 + 0.5).map((b) => b.no);
  const cakisan = kut.flatMap((a, i) => kut.slice(i + 1).filter((b) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5 && a.z0 < b.z1 - 0.5 && b.z0 < a.z1 - 0.5).map((b) => [a.no, b.no]));
  kontrol('her kutu kendi gözünün içinde, kutular birbirine girmez (yığın üst üste)', !tasan.length && !cakisan.length, { tasan, cakisan });
  const yakin = BIGGIE_DURAK.filter((d) => !d.capa && Math.hypot(d.yer[0] - C.x, d.yer[1] - C.y) < 800).map((d) => d.id);
  kontrol('hiçbir durak çöpün önünde değil (her durak çöpe ≥ 800 mm)', !yakin.length, yakin);
}

// v8.5c (kullanıcı A yolu): kutu durağında diz üstünde bekler (diz_cok → diz_bekle); yakın göze (göz 1, diz noktası durağa
// ≤ 300 mm) kalkmadan kayıp döner, kutu_al_diz; uzak göze kalkar, yürür, diz çöker (core/oda-sunum.js istasyonD / kutuAl
// ile aynı durak biçimi)
async function kutuDiz85() {
  grup = 'Kutu oyunu: diz üstü bekleme (v8.5c)';
  const s = kur({ zorla: 'merdiven', sunum: true }), { k, D, iz } = s;
  k.sunumAyar({ engel: ENGEL });
  const O = BIGGIE_DURAK.find((d) => d.id === 'oyunlar');
  k.durakaGit({ ...O, dizi: [{ klip: 'diz_cok', sure: 0.9 }], tut: { klip: 'diz_bekle' } });
  const bekliyor = await s.kadar(() => k.tutuyor && k.durum.klip === 'diz_bekle', 120);
  kontrol('istasyonda diz çöker ve diz_bekle ile bekler (ayakta değil), durakta, ψ 50°', bekliyor && uzak(D.ben, { x: O.yer[0], y: O.yer[1] }) < 30 && Math.abs(fark(D.ben.psi, (O.yon * Math.PI) / 180)) < 0.05, k.durum);
  // Yakın göz (göz 1, diz noktası durağa doğru 100 mm kayık): kalkmadan kayar, döner, kutu_al_diz, yine diz_bekle
  const yakin = { x: 1695 - 451, y: 205 }, i0 = iz.length;
  const p = Promise.all([k.kay(yakin.x - D.ben.x, yakin.y - D.ben.y, 1.8), k.don(Math.PI / 2, 1.8)]).then(() => k.komut([{ klip: 'kutu_al_diz', sure: 2.2 }]));
  let bitti = false;
  p.then(() => { bitti = true; });
  await s.kadar(() => bitti, 20);
  await s.sure(0.5);
  const iz1 = iz.slice(i0);
  kontrol(`yakın göz (${Math.round(Math.hypot(yakin.x - O.yer[0], yakin.y - O.yer[1]))} mm): kalkmadan kayar, döner, kutuyu alır, diz üstünde bekler`,
    bitti && !iz1.some((e) => ['diz_kalk', 'yuru', 'dur'].includes(e.klip)) && sirali(iz1, ['kutu_al_diz', 'diz_bekle']) && uzak(D.ben, yakin) < 5 && Math.abs(fark(D.ben.psi, Math.PI / 2)) < 0.05, klipler(iz1));
  // Uzak göz (göz 3): diz_kalk → yürür → diz_cok → kutu_al_diz → diz_bekle
  const i1 = iz.length, uzakY = { x: 1695 - 451, y: -605 };
  k.durakaGit({ ...O, yer: [uzakY.x, uzakY.y], yon: 90, tut: { klip: 'diz_bekle' }, dizi: [{ klip: 'diz_cok', sure: 0.9 }, { klip: 'kutu_al_diz', sure: 2.2 }] });
  const vardi = await s.kadar(() => iz.length > i1 + 2 && k.tutuyor && k.durum.klip === 'diz_bekle' && uzak(D.ben, uzakY) < 30, 60);
  const iz2 = iz.slice(i1);
  kontrol('uzak göz: kalkar, yürür, diz çöker, kutuyu alır, diz üstünde bekler', vardi && sirali(iz2, ['diz_kalk', 'yuru', 'diz_cok', 'kutu_al_diz', 'diz_bekle']), klipler(iz2));
}

// v8.5: robot süpürge (core/oda-robot.js): rota engellerden uzak, istasyondan çıkıp döner, Biggie'ye çarpmaz, fırça döner,
// hareket azaltmada gezmez. Sahte sahne: süpürge kökü (fırça ağları adlarıyla), Biggie ('karakter' grubu)
function robotKok() {
  const kok = new THREE.Group();
  for (const ad of ['supurge_govde', 'supurge_firca', 'supurge_firca001', 'supurge_firca002', 'supurge_firca_gobek', 'supurge_alt_isik']) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshStandardMaterial());
    m.name = ad;
    kok.add(m);
  }
  return kok;
}
async function robotV85() {
  grup = 'Robot süpürge (v8.5)';
  const { ROBOT, ROOM, DESK, PEDESTAL, FRIDGE, CHAIR } = OLCU, Lk = PORT.kilim;
  // Zemindeki engeller (duvardaki pervazlar 850 mm yukarıda: robot altından geçer). Sandalyenin iki duruşu (masanın altında
  // ve masa_kalk'ın bıraktığı yer), Biggie'nin sunumdaki bekleme yeri, kilimin gövdesi (püsküller hariç)
  const E = [
    ...ENGEL,
    { ad: 'masa', k: [DESK.x0, DESK.x1, DESK.y0, DESK.y1] },
    { ad: 'dolap', k: [PEDESTAL.x - PEDESTAL.w / 2, PEDESTAL.x + PEDESTAL.w / 2, PEDESTAL.y - PEDESTAL.d / 2, PEDESTAL.y + PEDESTAL.d / 2] },
    { ad: 'buzdolabi', k: [FRIDGE.x - FRIDGE.d / 2, ROOM.x1, FRIDGE.y - FRIDGE.w / 2, FRIDGE.y + FRIDGE.w / 2] },
    { ad: 'kilim', k: [Lk.x - Lk.boy / 2, Lk.x + Lk.boy / 2, Lk.y - Lk.en / 2, Lk.y + Lk.en / 2] },
    { ad: 'sandalye', d: [CHAIR.x, CHAIR.y, 340] }, { ad: 'sandalye-cekik', d: [-930, 737, 380] },
    { ad: 'biggie-bekle', d: [520, 760, 300] },
    { ad: 'duvar-sol', k: [ROOM.x0 - 500, ROOM.x0 + 14, -9000, 9000] }, { ad: 'duvar-sag', k: [ROOM.x1 - 14, ROOM.x1 + 500, -9000, 9000] },
    { ad: 'duvar-arka', k: [-9000, 9000, ROOM.y1 - 14, ROOM.y1 + 500] },
  ];
  const p = rotaPayi(E);
  kontrol(`rota her engelden robotun yarıçapı + 20 mm uzak (en az ${p.pay} mm; gerek ${ROBOT_R + 20})`, p.pay >= ROBOT_R + 20, p);
  kontrol('rota istasyonda başlar ve biter, odanın asıl bölümünde (y ≥ −1700)', ROTA[0][0] === ROBOT.x && ROTA[0][1] === ROBOT.y && ROTA.at(-1)[0] === ROBOT.x && ROTA.every(([, y]) => y >= -1700), ROTA.length);
  // Sürüş: 600 sn (en az bir tur), Biggie yok
  const sahne = new THREE.Scene(), kok = robotKok();
  sahne.add(kok);
  const r = robotSurucu(kok, sahne);
  const iz = [];
  for (let s = 0; s < 400 && r.durum.tur < 1; s++) { r.ilerlet(1); iz.push(r.durum); }
  const d = r.durum;
  kontrol('istasyondan çıkar, rotayı bitirip istasyona döner (tur ≤ 400 sn)', d.tur >= 1 && d.durum === 'istasyon' && Math.hypot(d.x - ROBOT.x, d.y - ROBOT.y) < 2, { sn: iz.length, ...d });
  kontrol('yan fırça döner (gezerken)', Math.abs(d.firca) > 50 && kok.getObjectByName('supurge_firca').parent !== kok, d.firca);
  kontrol('kırmızı ışık robotun kendisinde (altında, onunla gezer)', kok.getObjectByName('supurge_hale')?.parent === kok);
  const enUzak = Math.max(...iz.map((o) => Math.hypot(o.x - ROBOT.x, o.y - ROBOT.y)));
  kontrol('odayı gezer (istasyondan ≥ 3 m uzaklaşır)', enUzak > 3000, Math.round(enUzak));
  // Biggie rotanın ortasında (−650, −50) dururken: ona hiç yaklaşmaz, geri döner, yine istasyona varır
  const s2 = new THREE.Scene(), k2 = robotKok(), big = new THREE.Group();
  big.name = 'karakter'; big.position.set(-650, -50, 0);
  s2.add(k2, big);
  const r2 = robotSurucu(k2, s2);
  let enYakin = Infinity, dondu = false;
  for (let s = 0; s < 400 && r2.durum.tur < 1; s++) {
    for (let j = 0; j < 4; j++) { r2.ilerlet(0.25); const o = r2.durum; enYakin = Math.min(enYakin, Math.hypot(o.x - big.position.x, o.y - big.position.y)); if (o.ileri < 0) dondu = true; }
  }
  kontrol(`Biggie'ye çarpmaz: en yakın ${Math.round(enYakin)} mm (gövde 300 + robot ${ROBOT_R})`, enYakin >= 300 + ROBOT_R, Math.round(enYakin));
  kontrol('önü Biggie ile kapanınca döner, istasyona öbür yandan varır', dondu && r2.durum.tur >= 1 && r2.durum.durum === 'istasyon', r2.durum);
  // Hareket azaltma: istasyonda kalır
  const s3 = new THREE.Scene(), k3 = robotKok();
  s3.add(k3);
  const r3 = robotSurucu(k3, s3, { reduce: true });
  r3.ilerlet(60);
  kontrol('hareket azaltmada istasyonda kalır, fırça durur', r3.durum.durum === 'istasyon' && r3.durum.x === ROBOT.x && r3.durum.firca === 0, r3.durum);
}

async function azalt() {
  grup = 'Hareket azaltma';
  const s = kur({ reduce: true }), { k, D, hikaye } = s;
  k.asagi();
  await s.sure(0.5);
  kontrol('aşağı: doğrudan masada, masa döngüsü başlamaz', k.durum.yer === 'koltuk' && uzak(D.ben, D.YER.masa) < 1 && D.bekleyen() === 0, `${k.durum.yer} bekleyen ${D.bekleyen()}`);
  hikaye.focusedId = 'klavye';
  await s.sure(3);
  kontrol('yakın planda kenara çekilmez', uzak(D.ben, D.YER.masa) < 1, k.durum);
  k.yukari();
  await s.sure(0.2);
  kontrol('yukarı: görünmez, üstte', k.durum.yer === 'ust' && !D.ben.gorunur && D.bekleyen() === 0, k.durum);
}

let otonomSonuc = null;
async function faz1bOzellikler() {
  grup = 'Faz 1b: büst, kutu, armut TV, çakışma, Oğuz Kağan';
  kontrol('Oğuz Kağan ESERLER listesinden kaldırıldı (2 büst kaldı)',
    !ESERLER.some((e) => e.id === 'oguz-kagan') && ESERLER.filter((e) => e.model).length === 2,
    ESERLER.map((e) => e.id));

  // 1. tutBekle bolum mikro döngüsü korunur (armut_yat eller ensede TV pozu)
  {
    const s = kur({ sunum: true, ek: true }), { k } = s;
    const armD = BIGGIE_DURAK.find((d) => d.id === 'armut');
    const dur = (k.meta('armut_yat')?.eller_ensede ?? 97) + 10;
    k.masayaKoy();
    k.durakaGit({ ...armD, dizi: [{ klip: 'armut_yat', sure: (dur - 1) / 30 }], tut: { klip: null, bolum: [dur, dur + 0.5] } });
    const tuttu = await s.kadar(() => k.tutuyor, 20);
    await s.sure(1.5);
    const kz = k.klipZamani();
    kontrol('tutBekle bolum mikro döngüsü armut_yat pozunu tutar (armut_uyukla\'ya atlamaz)',
      tuttu && kz?.ad === 'armut_yat' && Math.abs(kz.kare - dur) <= 2, kz);
    kontrol('armutEzici TV izleme pozunda armudu tam ezer (oturak ≤ 260 mm)',
      (k.armut?.u ?? 0) > 0.99 && (k.armut?.oturak ?? 999) <= 260, k.armut);
  }

  // 2. Otonom armut:tv ve armut:uyukla + ezilme ve geri kalkış
  {
    const s = kur({ sunum: true, ek: true }), { k, D, oda } = s;
    k.sunumAyar({ engel: ENGEL, parcalar: () => oda.parcalar, armut: oda.armutObj });
    D.yanEylemKuyruk.push('armut:tv', 'armut:uyukla');
    k.masayaKoy();
    D.masaBitir();
    await s.kadar(() => k.aktifEylem?.eylem === 'armut', 30);
    const tvSunk = await s.kadar(() => (k.armut?.u ?? 0) > 0.98 && k.durum.klip === 'armut_yat', 10);
    await s.kadar(() => D.programGunluk.some((e) => e.eylem === 'armut' && e.altTur === 'tv'), 40);
    const tvKayit = D.programGunluk.find((e) => e.eylem === 'armut' && e.altTur === 'tv');
    kontrol('armut:tv armut_yat → eller ensede → armut_kalk + ezilme',
      tvSunk && tvKayit && tvKayit.sure <= 30 && tvKayit.klipler.includes('armut_yat') && tvKayit.klipler.includes('armut_kalk') && !tvKayit.klipler.includes('armut_uyukla'),
      tvKayit);
    // İkinci masa döngüsünü beklemeden bitir ki armut:uyukla sıraya girsin
    if (await s.kadar(() => k.aktifEylem?.eylem === 'masa', 30)) D.masaBitir();
    await s.kadar(() => k.aktifEylem?.eylem === 'armut', 30);
    const uykSunk = await s.kadar(() => (k.armut?.u ?? 0) > 0.98 && k.durum.klip === 'armut_uyukla', 20);
    await s.kadar(() => D.programGunluk.some((e) => e.eylem === 'armut' && e.altTur === 'uyukla'), 40);
    await s.sure(1.5);
    const uykKayit = D.programGunluk.find((e) => e.eylem === 'armut' && e.altTur === 'uyukla');
    kontrol('armut:uyukla akışı + kalkınca armut toparlanır (u < 0.25)',
      uykSunk && uykKayit && uykKayit.klipler.includes('armut_uyukla') && (k.armut?.u ?? 1) < 0.25, { uykKayit, armut: k.armut });
  }

  // 3. Otonom kitaplık büst + ziyaretçi meşgul büstünü almama + açınca hemen yerine koyma
  {
    const s = kur({ sunum: true, ek: true }), { k, D, oda } = s;
    const b0 = oda.parcalar.eser[0], b1 = oda.parcalar.eser[1];
    const p1Orig = b1.position.clone();
    let mesgulObj = b0; // kullanıcı ilk büstü açmış
    k.sunumAyar({ engel: ENGEL, parcalar: () => oda.parcalar, mesgul: (t, o) => t === 'bust' && !!mesgulObj && (!o || o === mesgulObj), armut: oda.armutObj });
    D.yanEylemKuyruk.push('kitaplik:bust', 'kitaplik:bust');
    k.masayaKoy();
    D.masaBitir();
    await s.kadar(() => k.aktifEylem?.eylem === 'kitaplik' && k.tutulanNesne?.tur === 'bust', 30);
    const secilenAd = k.tutulanNesne?.ad;
    const gosterim = await s.kadar(() => Math.abs(k.durum.psi) < 0.2 && k.ustKlip === 'bust_tut', 12);
    kontrol('ziyaretçide açık büstü (b0) almaz, b1\'i alıp genel kameraya döner',
      secilenAd === b1.userData.parca.eser.id && gosterim, { secilenAd, psi: k.durum.psi, ust: k.ustKlip });
    const bitti1 = await s.kadar(() => D.programGunluk.some((e) => e.eylem === 'kitaplik'), 35);
    kontrol('kitaplık büst eylemi ≤ 30 sn ve büst rafa yerine döner',
      bitti1 && D.programGunluk[0].sure <= 30 && b1.position.distanceTo(p1Orig) < 1, { sure: D.programGunluk[0]?.sure, dist: b1.position.distanceTo(p1Orig) });

    // İkinci turda: Biggie bütü tutuyorken ziyaretçi o büstü açar -> hemen bırakır
    mesgulObj = null;
    if (await s.kadar(() => k.aktifEylem?.eylem === 'masa', 30)) D.masaBitir();
    await s.kadar(() => D.programGunluk.length === 1 && k.aktifEylem?.eylem === 'kitaplik' && k.tutulanNesne?.tur === 'bust' && k.ustKlip === 'bust_tut', 40);
    const tKes = s.t;
    const tut = k.tutulanNesne;
    mesgulObj = tut?.obj ?? null;
    k.ziyaretciAldi('bust', tut?.obj ?? null);
    const cabukBirakti = await s.kadar(() => D.programGunluk.length >= 2 && !k.tutulanNesne, 12);
    kontrol('kullanıcı Biggie\'deki büstü açınca beklemez, yerine koyup biter (≤ 8 sn)',
      cabukBirakti && (s.t - tKes) <= 8 && D.programGunluk.at(-1).eylem === 'kitaplik', { gecen: +(s.t - tKes).toFixed(2) });
  }

  // 4. Otonom kutu oyunu + kullanıcı kutuyu açınca devir/kalkış
  {
    const s = kur({ sunum: true, ek: true }), { k, D, oda } = s;
    let mesgulKutu = null;
    k.sunumAyar({ engel: ENGEL, parcalar: () => oda.parcalar, mesgul: (t, o) => t === 'oyun' && !!mesgulKutu && (!o || o === mesgulKutu), armut: oda.armutObj });
    D.yanEylemKuyruk.push('oyun_rafi:kutu', 'oyun_rafi:kutu');
    k.masayaKoy();
    D.masaBitir();
    await s.kadar(() => k.aktifEylem?.eylem === 'oyun_rafi' && k.tutulanNesne?.tur === 'oyun', 30);
    const m = k.tutulanNesne?.obj;
    const pOrig = m.userData.parca.yuva.p.clone();
    const ustte = await s.kadar(() => m.position.z > 400, 12);
    const cevirdi = await s.kadar(() => k.durum.klip === 'kutu_cevir_sag', 10);
    const bitti = await s.kadar(() => D.programGunluk.some((e) => e.eylem === 'oyun_rafi'), 30);
    const kay = D.programGunluk.find((e) => e.eylem === 'oyun_rafi');
    kontrol('otonom oyun kutusu raf üstüne konur, çevrilir, yerine konur (≤ 30 sn)',
      ustte && cevirdi && bitti && kay.sure <= 30 && m.position.distanceTo(pOrig) < 1
        && sirali(kay.klipler.map((klip) => ({ klip })), ['diz_cok', 'kutu_al_diz', 'kutu_cevir_sag', 'kutu_cevir_sol', 'kutu_rafa_birak', 'diz_kalk']),
      kay);

    // İkinci turda: Biggie kutuyu tutuyorken kullanıcı aynı kutuyu açar
    if (await s.kadar(() => k.aktifEylem?.eylem === 'masa', 30)) D.masaBitir();
    await s.kadar(() => k.aktifEylem?.eylem === 'oyun_rafi' && k.tutulanNesne?.obj && k.tutulanNesne.obj.position.z > 400, 40);
    const tut2 = k.tutulanNesne;
    const hedefZiyaret = new THREE.Vector3(1950, -100, 520);
    mesgulKutu = tut2.obj;
    k.ziyaretciAldi('oyun', tut2.obj);
    tut2.obj.position.copy(hedefZiyaret); // ziyaretçi paneli kutuyu raf üstünde tutuyor varsayımı
    const kalkti = await s.kadar(() => D.programGunluk.filter((e) => e.eylem === 'oyun_rafi').length >= 2, 10);
    kontrol('kullanıcı Biggie\'nin kutusunu açınca Biggie kutuyu geri çekmez ve hemen kalkar',
      kalkti && tut2.obj.position.distanceTo(hedefZiyaret) < 1, { pos: tut2.obj.position.toArray().map(Math.round) });
  }
}

async function otonomProgram() {
  grup = 'Otonom program (Faz 1b: 11 dk + otonom eylemler)';
  const s = kur({ zorla: 'merdiven', sunum: true, ek: true }), { k, D, oda } = s;
  k.sunumAyar({ engel: ENGEL, parcalar: () => oda.parcalar, armut: oda.armutObj });
  kontrol('AYAR program ayarları (masaMin 30, masaMax 60, yanMax 30)', AYAR.masaMin === 30 && AYAR.masaMax === 60 && AYAR.yanMax === 30 && Array.isArray(AYAR.yanEylemler) && AYAR.yanEylemler.length >= 5, AYAR);
  const danslar = ['dans_lahana', 'dans_runningman', 'dans_tavuk', 'dans_twist'];
  kontrol('4 dans klibi meta listesinde (JS kaydı)', danslar.every((a) => k.klipVar(a) && k.meta(a)?.sure > 0), danslar.map((a) => [a, k.klipVar(a), k.meta(a)?.sure]));

  let dinleyiciSayisi = 0;
  const origOnChange = () => {};
  const sahteHost = { addEventListener: () => { dinleyiciSayisi++; } };
  const sahteS = { ...sahteHikaye(), renderer: { domElement: { parentElement: sahteHost } }, api: { onChange: origOnChange } };
  k.bagla(sahteS);
  kontrol('tıklama/hover/şablon tepkisi kapalı (0 dinleyici, onChange sarmalanmaz)', dinleyiciSayisi === 0 && sahteS.api.onChange === origOnChange, { dinleyiciSayisi });

  k.bagla(s.hikaye);
  k.masayaKoy();
  const dt = 1 / 30;
  let simT = 0;
  for (let i = 0; i < 21600; i++) {
    D.update(simT, dt);
    await bosalt();
    simT += dt;
  }
  const gunluk = k.gunluk;
  const masalar = gunluk.filter((e) => e.tur === 'masa');
  const yanlar = gunluk.filter((e) => e.tur === 'yan');
  let artArdaTekrar = 0;
  for (let i = 1; i < yanlar.length; i++) if (yanlar[i].eylem === yanlar[i - 1].eylem) artArdaTekrar++;
  const yanMaxSn = yanlar.length ? Math.max(...yanlar.map((e) => e.sure)) : 0;
  const cesit = new Set(yanlar.map((e) => e.eylem));
  kontrol('12 dk günlükte en az 5 masa ve 6 yan eylem tamamlandı', masalar.length >= 5 && yanlar.length >= 6, { masa: masalar.length, yan: yanlar.length, toplamSn: +simT.toFixed(1) });
  kontrol('masada kalış süreleri 30–60 sn aralığında', masalar.every((e) => e.sure >= 30 && e.sure <= 60), masalar.map((e) => e.sure));
  kontrol('her yan eylem ≤ 30 sn (yürüme hariç)', yanlar.every((e) => e.sure > 0 && e.sure <= 30), yanlar.map((e) => [e.eylem, e.sure]));
  kontrol('aynı yan eylem art arda tekrarlanmaz (0 tekrar)', artArdaTekrar === 0, yanlar.map((e) => e.eylem));
  kontrol('armut, kitaplık ve oyun rafı otonom çeşitlerde yer aldı', ['armut', 'kitaplik', 'oyun_rafi'].every((x) => cesit.has(x)), [...cesit]);
  otonomSonuc = {
    toplam_sn: +simT.toFixed(1),
    masa_sayisi: masalar.length,
    masa_sureleri: masalar.map((e) => e.sure),
    yan_eylem_sayisi: yanlar.length,
    yan_eylem_max_sn: yanMaxSn,
    art_arda_tekrar: artArdaTekrar,
    cesitler: [...cesit],
    alt_turler: yanlar.map((e) => [e.eylem, e.altTur ?? null]),
    gunluk,
  };
}

async function faz1cCekmece() {
  grup = 'Faz 1c: kitaplık çekmece tutamaçları, ease-out, bağımsızlık';
  const mat = {
    mese: new THREE.MeshStandardMaterial({ color: 0xc4a070 }),
    meseKoyu: new THREE.MeshStandardMaterial({ color: 0xba9464 }),
    koyuAhsap: new THREE.MeshStandardMaterial({ color: 0x8a6440 }),
    tutamac: new THREE.MeshStandardMaterial({ color: 0x2c2825 }),
  };

  // 1. Tutamaç geometrisi, ortalanma ve içi boş kasa
  {
    const cekler = kitaplikCekmeceleri(mat);
    kontrol('2 kitaplık çekmecesi (alt ve üst) üretilir', cekler.length === 2, cekler.map((c) => c.name));
    for (const g of cekler) {
      const on = g.getObjectByName(`${g.name}_on`);
      const kasa = g.getObjectByName(`${g.name}_kasa`);
      const tut = g.getObjectByName(`${g.name}_tutamac`);
      const onBox = on ? new THREE.Box3().setFromObject(on) : null;
      const tutBox = tut ? new THREE.Box3().setFromObject(tut) : null;
      const tutMid = tutBox ? tutBox.getCenter(new THREE.Vector3()) : null;
      const c = g.userData.cekmece;
      kontrol(`${g.name} tutamacı önde çıkıntılı, kapak ortasında ve aynı grup içinde`,
        !!(onBox && tutBox && tut.parent === g && tutBox.max.x > onBox.max.x + 20 && Math.abs(tutMid.y - PORT.kitaplik.y) < 1 && c?.icHacim?.en > 950 && c?.icHacim?.yukseklik > 180),
        { maxOnX: onBox?.max.x, maxTutX: tutBox?.max.x, tutY: tutMid?.y, kitY: PORT.kitaplik.y, icHacim: c?.icHacim });
    }
  }

  // 2. Kübik ease-out ~0.6 sn açılma, tutamacın birlikte kayması ve tekrar tıklamayla kapanma
  {
    const sc = new THREE.Scene();
    const port = portfolyoIskelet(sc, { reduce: false });
    const kit = new THREE.Group();
    const cekler = kitaplikCekmeceleri(mat);
    kit.add(...cekler);
    kit.userData.cekmeceler = cekler;
    port.nesne.kitaplik.add(kit);

    const g0 = cekler[0], tut0 = g0.getObjectByName(`${g0.name}_tutamac`);
    sc.updateMatrixWorld(true);
    const xBasTut = new THREE.Box3().setFromObject(tut0).max.x;

    port.update(0);
    const rAc = port.cekmeceDegistir(0, { sure: 0.6 });
    kontrol('ilk tıklamada hedef 280 mm (açılır, sure 0.6)', rAc?.acik === true && rAc?.hedefMm === 280 && rAc?.acikMm === 0, rAc);
    let dt = 0;
    for (let i = 1; i <= 12; i++) { dt = i / 60; port.update(dt); } // 0.2 sn (1/3 süre)
    const x200 = g0.userData.cekmece.acikMm;
    for (let i = 13; i <= 36; i++) { dt = i / 60; port.update(dt); } // 0.6 sn
    sc.updateMatrixWorld(true);
    const xSonTut = new THREE.Box3().setFromObject(tut0).max.x;
    kontrol('0.6 sn ease-out eğrisiyle 280 mm açılır ve tutamaç birlikte kayar',
      x200 > 280 * 0.55 && Math.abs(g0.userData.cekmece.acikMm - 280) < 0.5 && Math.abs((xSonTut - xBasTut) - 280) < 0.5,
      { t02Mm: +x200.toFixed(1), sonMm: +g0.userData.cekmece.acikMm.toFixed(2), tutFark: +(xSonTut - xBasTut).toFixed(2) });

    const rKapat = port.cekmeceDegistir(0, { sure: 0.6 });
    for (let i = 37; i <= 73; i++) port.update(i / 60);
    kontrol('tekrar tıklamada 0 mm\'ye kapanır', rKapat?.acik === false && Math.abs(g0.userData.cekmece.acikMm) < 0.5, g0.userData.cekmece.acikMm);
  }

  // 3. Hareket azaltmada animasyonsuz anlık geçiş + Biggie programından bağımsızlık
  {
    const sc = new THREE.Scene();
    const port = portfolyoIskelet(sc, { reduce: true });
    const kit = new THREE.Group();
    const cekler = kitaplikCekmeceleri(mat);
    kit.add(...cekler);
    kit.userData.cekmeceler = cekler;
    port.nesne.kitaplik.add(kit);
    const a1 = port.cekmeceDegistir(1, { sure: 0.6 });
    const xAcik = cekler[1].position.x;
    const a2 = port.cekmeceDegistir(1, { sure: 0.6 });
    const xKapali = cekler[1].position.x;
    kontrol('hareket azaltmada anlık geçiş (0 → 280 → 0, sure: 0)',
      a1?.sure === 0 && a1?.acikMm === 280 && xAcik === 280 && a2?.sure === 0 && a2?.acikMm === 0 && xKapali === 0,
      { a1, a2, xAcik, xKapali });

    const s = kur({ zorla: 'merdiven', sunum: true, ek: true }), { k, D, oda } = s;
    k.sunumAyar({ engel: ENGEL, parcalar: () => ({ ...oda.parcalar, cekmeceler: cekler }), armut: oda.armutObj });
    D.yanEylemKuyruk.push('kitaplik:bust');
    k.masayaKoy();
    D.masaBitir();
    await s.kadar(() => k.aktifEylem?.eylem === 'kitaplik', 20);
    await s.sure(18);
    kontrol('Biggie otonom programda çekmeceye dokunmaz',
      cekler.every((g) => g.userData.cekmece.acikMm === 0 && g.userData.cekmece.hedefMm === 0),
      cekler.map((g) => g.userData.cekmece.acikMm));
  }
}

async function faz2MasaVeKamera() {
  grup = 'Faz 2: masa sahnesi ve kamera';
  const { ROOM, DESK, SHELF, MAT, SKIRTING } = OLCU;
  kontrol('masa sola -2060 mm uzatıldı (1810 × 680 mm), süpürgelik ve kitaplıktan ayrı',
    DESK.x0 === -2060 && DESK.x1 - DESK.x0 === 1810 && DESK.x0 > ROOM.x0 + SKIRTING.t && DESK.y0 > PORT.kitaplik.y + PORT.kitaplik.en / 2,
    { x0: DESK.x0, w: DESK.x1 - DESK.x0, y0: DESK.y0 });

  const mpX0 = MAT.x - MAT.w / 2, mpX1 = MAT.x + MAT.w / 2, mpY0 = MAT.y - MAT.d / 2, mpY1 = MAT.y + MAT.d / 2;
  kontrol('geniş mousepad ≥ 900 × 400 mm ve klavye + fareyi kapsıyor',
    MAT.w >= 900 && MAT.d >= 400
    && A.keyboard[0] > mpX0 + 100 && A.keyboard[0] < mpX1 - 100 && A.keyboard[1] > mpY0 + 50 && A.keyboard[1] < mpY1 - 50
    && -622 > mpX0 + 50 && -622 < mpX1 - 50 && 1228 > mpY0 + 30 && 1228 < mpY1 - 30,
    { MAT, kb: A.keyboard });

  const monUstZ = DESK.top + 115 + 356;
  const altKonsolZ = SHELF.z[0] - 110;
  kontrol(`yükseltilmiş raflar (z=${SHELF.z[0]}) kavisli monitörlerin üstünden (${monUstZ} mm) ≥ 80 mm yukarıda`,
    SHELF.z[0] >= 1400 && altKonsolZ - monUstZ >= 80, { altKonsolZ, monUstZ, pay: altKonsolZ - monUstZ });

  kontrol('eski 24" monitör masanın uzatılan sol ucunda (~35–48° içe dönük)',
    A.monitorEski[0] >= DESK.x0 + 200 && A.monitorEski[0] <= -1650 && A.monitorEski[1] >= DESK.y0 + 250 && A.monitorEski[1] <= DESK.y1 - 250
    && A.monitorEski[3] >= 0.55 && A.monitorEski[3] <= 0.85, A.monitorEski);

  // Dual curved monitors seam alignment (exact math matching oda-sahne.js)
  const R = 1500, w = 610, alpha = (w / 2) / R, xMid = MAT.x, yArc = 1690;
  const dx = R * Math.sin(alpha), dy = R * (1 - Math.cos(alpha));
  const localToWorld = (px, py, rz, lx, ly) => [px + lx * Math.cos(rz) - ly * Math.sin(rz), py + lx * Math.sin(rz) + ly * Math.cos(rz)];
  const solR = localToWorld(xMid - dx, yArc - dy, alpha, R * Math.sin(alpha), -R + R * Math.cos(alpha));
  const sagL = localToWorld(xMid + dx, yArc - dy, -alpha, -R * Math.sin(alpha), -R + R * Math.cos(alpha));
  const seamGap = Math.hypot(solR[0] - sagL[0], solR[1] - sagL[1]);
  const biggieBasY = 900; // otururken başın en ileri y konumu
  kontrol('iki siyah kavisli monitör kenar-kenara kesintisiz içbükey yayda, Biggie başıyla çarpışmaz',
    seamGap < 0.5 && Math.min(yArc - R * (1 - Math.cos(2 * alpha)) - biggieBasY) > 550,
    { seamGap: +seamGap.toFixed(4), frontY: Math.round(yArc - R * (1 - Math.cos(2 * alpha))) });

  kontrol('kitaplık (Çalışmalarım) cepheden masa + raf + kitaplık kadrajı ve dikey (390×844) tanımlı',
    FOCUS.kitaplik.sabit === true && FOCUS.kitaplik.target[0] > -1500 && FOCUS.kitaplik.pos[1] < -1400 && !!FOCUS.kitaplik.dikey,
    FOCUS.kitaplik);

  // Hakkımda dinamik kafa takibi: Biggie hareket edince kafaUstu koordinatı güncellenir, program akışı kesilmez
  {
    const s = kur({ zorla: 'merdiven', sunum: true, ek: true }), { k, D, oda } = s;
    k.sunumAyar({ engel: ENGEL, parcalar: () => oda.parcalar, armut: oda.armutObj });
    D.yanEylemKuyruk.push('kitaplik:bust');
    k.masayaKoy();
    const k0 = k.kafaUstu(new THREE.Vector3()).clone();
    D.masaBitir();
    await s.kadar(() => k.aktifEylem?.eylem === 'kitaplik', 20);
    const k1 = k.kafaUstu(new THREE.Vector3()).clone();
    kontrol('Biggie otonom yürürken kafaUstu dinamik güncellenir (≥ 300 mm) ve program kesilmez',
      k0.distanceTo(k1) >= 300 && k.aktifEylem?.eylem === 'kitaplik',
      { k0: k0.toArray().map(Math.round), k1: k1.toArray().map(Math.round), fark: Math.round(k0.distanceTo(k1)) });
  }
}

// ---- çalıştır ----
function goster(o) {
  document.getElementById('ozet').textContent = `${o.kaldi ? 'KALDI' : 'GEÇTİ'}: ${o.gecti} geçti, ${o.kaldi} kaldı (${o.sn} sn)`;
  const liste = document.getElementById('liste');
  let son = null;
  for (const r of o.sonuc) {
    if (r.grup !== son) { const h = document.createElement('div'); h.className = 'grup'; h.textContent = r.grup; liste.append(h); son = r.grup; }
    const d = document.createElement('div');
    d.className = `s ${r.gecti ? 'g' : 'k'}`;
    const b = document.createElement('b'), ad = document.createElement('span'), ay = document.createElement('span');
    b.textContent = r.gecti ? '✓' : '✗';
    ad.textContent = r.ad;
    ay.className = 'ay';
    ay.textContent = r.ayrinti;
    d.append(b, ad, ay);
    liste.append(d);
  }
}
async function calistir() {
  const anahtarlar = ['otur', 'dans', 'inis'].map((a) => `oktos.karakter.son.${a}`);
  const sakli = anahtarlar.map((a) => localStorage.getItem(a));
  const uyari = [], eski = { warn: console.warn, error: console.error };
  console.warn = (...a) => { uyari.push(a.map(String).join(' ')); eski.warn(...a); };
  console.error = (...a) => { uyari.push(a.map((x) => x?.stack ?? String(x)).join(' ')); eski.error(...a); };
  const geri = tohumla(20261020), t0 = performance.now();
  try {
    bilgi = await glbBilgi();
    const senaryo = [() => inisMasa('merdiven'), () => inisMasa('ip'), kenarDonme, iptal, () => kalkOtur('otur'), () => kalkOtur('otur2'), azalt, sozlesme7, yolV8, duraklarV85, kutuDiz85, robotV85, faz1bOzellikler, faz1cCekmece, otonomProgram, faz2MasaVeKamera];
    for (const f of senaryo) {
      try { await f(); } catch (e) { kontrol('beklenmeyen hata', false, e?.stack ?? String(e)); }
    }
    grup = 'Genel';
    kontrol('konsolda uyarı ya da hata yok (görev hataları console.error ile yutulur)', uyari.length === 0, uyari.slice(0, 3).join(' | '));
  } catch (e) {
    grup = 'Genel';
    kontrol('GLB bilgisi okunur', false, e?.stack ?? String(e));
  } finally {
    geri();
    Object.assign(console, eski);
    anahtarlar.forEach((a, i) => (sakli[i] === null ? localStorage.removeItem(a) : localStorage.setItem(a, sakli[i])));
  }
  const o = { gecti: sonuc.filter((r) => r.gecti).length, kaldi: sonuc.filter((r) => !r.gecti).length, sn: +((performance.now() - t0) / 1000).toFixed(1), sonuc, otonom: otonomSonuc };
  goster(o);
  window.sonuc = o;
  if (new URLSearchParams(location.search).has('bildir')) await fetch('/sonuc', { method: 'POST', body: JSON.stringify(o) }).catch(() => {});
}
calistir();
