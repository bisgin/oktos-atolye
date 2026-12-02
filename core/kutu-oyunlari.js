// Tamamlanan Projeler rafının içeriği (TV altındaki raf, core/oda-portfolyo.js OYUNLAR sırasıyla: no 0–7). Odada bir
// kutuya tıklanınca Biggie onu rafın üstüne koyar; panel (core/oda-kutu-panel.js) kutunun dört yüzünü dört sayfa olarak
// gösterir, oklar kutuyu çevirir (sayfalar döngüsel; sayfa sayısı dört, kutunun dört yüzü).
//
// Her proje: kutuda adı, tıklanınca dört sayfa: proje, yaptığımız iş, sahne ve parçalar, ayrıntı. Görseller
// assets/oda/kutu-oyunlari/<kod>-<n>.webp (bizim ürettiğimiz renderlar; müşteri logosu ve kutu çizimi yok).
// gorsel: null iken panelde "Görsel eklenecek" yazar. taslak: true iken "Taslak" etiketi görünür.
// Sıra rafın gözlerine göre: 0–3 sol göz (yatay yığın), 4 orta göz (kapağı öne), 5–7 sağ göz (dik).
const g = (k, n) => `assets/oda/kutu-oyunlari/${k}-${n}.webp`;
const P = (no, kod, ad, kisa, [tanim, is, sahne, ayrinti], gorsel = [1, 2, 3, 4], taslak = false) => ({
  no, taslak, kod,
  ad: { tr: ad, en: ad },
  kisa,
  sayfalar: [
    { tur: 'tanim', metin: tanim, gorsel: gorsel[0] ? g(kod, gorsel[0]) : null },
    { tur: 'katki', metin: is, gorsel: gorsel[1] ? g(kod, gorsel[1]) : null },
    { tur: 'uretim', metin: sahne, gorsel: gorsel[2] ? g(kod, gorsel[2]) : null },
    { tur: 'kunye', metin: ayrinti, gorsel: gorsel[3] ? g(kod, gorsel[3]) : null },
  ],
});
const T = (tr, en) => ({ tr, en });

// Sayfa başlıkları (dört yüz)
export const SAYFA_BASLIK = {
  tanim: { tr: 'Proje', en: 'The project' },
  katki: { tr: 'Yaptığımız iş', en: 'What we did' },
  uretim: { tr: 'Sahne ve parçalar', en: 'Scene and pieces' },
  kunye: { tr: 'Ayrıntı', en: 'Details' },
};

export const KUTU_OYUNLARI = [
  P(0, 'morpho', 'Morpho', T('Eğitsel kutu oyunu: plaka ve parça sunumu', 'Educational board game: board and component presentation'), [
    T('Eğitim temalı bir kutu oyunu. Fiziksel kutunun arkası ve kural kitabı için dijital sunum hazırladık.', 'An education-themed board game. We prepared the digital presentation for the box back and the rulebook.'),
    T('İki plaka çizdik ve modelledik: standart sürüm ve pro sürüm. Pro plakayı elle yeniden çizdik. Sonra ışığını ve kamerasını kurup render aldık.', 'We drew and modelled two boards: the standard and the pro edition. The pro board was redrawn by hand. Then we set up lighting and camera and rendered.'),
    T('Plaka, jetonlar ve kartlar masa üstünde bir sahnede toplandı. Parçalar tek bir bileşen görselinde de gösterildi.', 'Board, tokens and cards were gathered in one tabletop scene. The pieces are also shown in a single component overview.'),
    T('Plaka arkası 240 x 240 mm, 300 dpi baskı ölçüsünde teslim edildi.', 'The board back was delivered at 240 x 240 mm, 300 dpi print size.'),
  ], [1, 2, 3, 4]),
  P(1, 'quick-brick', 'Quick Brick', T('Şeffaf saklama kutusu ve yapı parçaları', 'Transparent storage box and building pieces'), [
    T('Yapı parçalarıyla oynanan bir oyun. Şeffaf kutu, parçalar ve sahne baştan modellendi. En uzun soluklu işimiz bu oldu.', 'A game played with building pieces. The transparent box, the pieces and the scene were modelled from scratch. This was our longest job.'),
    T('Şeffaf kutuyu dört beş endüstriyel ölçüden modelledik. Eksik parçaları tamamladık, ölçek ve renkleri düzelttik, sahneyi kurduk.', 'We modelled the transparent box from four or five industrial sizes. We completed missing parts, fixed scale and colour, and built the scene.'),
    T('Her parça tek tek render edildi, sonra tüm kutu içi ve açık kutu sahnesi 2K olarak alındı.', 'Every piece was rendered one by one, then the full box and the open-box scene were rendered at 2K.'),
    T('Parça çizelgeleri renk renk ayrıldı: yeşil ve mavi set yan yana okunabiliyor.', 'The piece sheets are split by colour: the green and blue sets read side by side.'),
  ]),
  P(2, 'tyc', 'TYC', T('Bağlantı kuran kart ve meeple oyunu', 'A card and meeple game about connection'), [
    T('Takım arkadaşını tanıma üzerine kurulu bir parti oyunu. Kural kitabı için sahne görselleri hazırladık.', 'A party game about getting to know your teammate. We prepared scene images for the rulebook.'),
    T('2K ve 4K sahne render aldık. Meeple modellerini kollar inik, 40 mm olacak biçimde çizdik; board kontürünü ve kırmızı, mavi kartları hazırladık.', 'We rendered scenes at 2K and 4K. We modelled the meeples with arms down at 40 mm, and prepared the board contour and the red and blue cards.'),
    T('Kutu arkası sahnesi, kural kitabındaki "nasıl kazanılır" görseli ve tek parça meeple yakın planları.', 'The box back scene, the "how to win" image for the rulebook, and single meeple close-ups.'),
    T('Sahne dosyaları Adobe Dimension ile de teslim edildi. Görsellerde kart metinleri okunur boyutta.', 'Scene files were also delivered for Adobe Dimension. Card texts stay readable in the images.'),
  ]),
  P(3, 'no-repeats', 'No Repeats', T('Tekrar etmeden ilerle: plaka, kart ve zarlar', 'Advance without repeating: board, cards and dice'), [
    T('Pano üzerinde ilerlenen, kart ve zarlı bir oyun. Kutu arkası ve kural kitabı için tek tek asset render aldık.', 'A game played on a board with cards and dice. We rendered each asset one by one for the box back and the rulebook.'),
    T('Plakayı modelledik, kart arkalarını yerleştirdik, piyon, zar ve kum saatini çizdik. Kutu arkası için kamera kurgusunu da biz kurduk.', 'We modelled the board, placed the card backs and drew the pawns, dice and sand timer. We also set up the camera layout for the box back.'),
    T('Tahta, piyonlar, kart çiftleri, aksiyon zarı ve kum saati ayrı ayrı render edildi.', 'The board, pawns, card pairs, action die and sand timer were each rendered separately.'),
    T('"Backfire" yüzlü aksiyon zarı ve yanındaki altı yüzlü zar, açılı çekimlerle gösteriliyor.', 'The action die with the "Backfire" face and the six-sided die beside it, shown in angled shots.'),
  ]),
  P(4, 'tippie-toes', 'Tippie Toes', T('Pleksi figürlü dans oyunu', 'A dance game with acrylic figures'), [
    T('Renkli, tatlı temalı bir yarış oyunu. Pleksi figürler, plaka, kartlar ve piyonlar için dijital sunum hazırladık.', 'A colourful, candy-themed race game. We prepared the digital presentation for the acrylic figures, board, cards and pawns.'),
    T('Pleksi figürleri modelledik, plakayı ve sahneyi kurduk. Kartları ve piyonları ayrı ayrı render edip yüksek çözünürlükte teslim ettik.', 'We modelled the acrylic figures and built the board and scene. Cards and pawns were rendered separately and delivered in high resolution.'),
    T('Kartlar sahnede açık ve dağınık durur, piyonlar şeffaf ayaklarıyla sıralanır.', 'Cards sit open and scattered in the scene, and pawns line up on their clear stands.'),
    T('2K ve 4K olarak teslim edildi: kartlar, piyonlar ve sahne.', 'Delivered in 2K and 4K: cards, pawns and scene.'),
  ], [1, 2, 3, null]),
  P(5, 'spyfin', 'Spyfin', T('Casus temalı yeni oyun (çalışma sürüyor)', 'A new spy-themed game (work in progress)'), [
    T('Casus temalı yeni bir oyun. Şu an model ve sahne hazırlığı aşamasında; ilk görseller gri ışıkla alınmış önizleme.', 'A new spy-themed game. It is at model and scene preparation; the first images are grey-lit previews.'),
    T('Meeple, jeton, silindir ve kod modülleri ile plakayı modelledik. Render brifi ve bir karakter de hazır.', 'We modelled the meeple, tokens, cylinder and code modules, and the board. A render brief and a character are ready too.'),
    T('Nihai renderlar bekleniyor.', 'Final renders are on the way.'),
    T('Bu kutu yakında dolacak.', 'This box will be filled soon.'),
  ], [1, null, null, null], true),
  P(6, 'tessera', 'Tessera', T('Taş bloklu 7x7 tahta oyunu (çalışma sürüyor)', 'A 7x7 board game with stone blocks (work in progress)'), [
    T('Taş bloklarla oynanan 7x7 bir tahta oyunu. Parçalar baskı için modellendi.', 'A 7x7 board game played with stone blocks. The pieces were modelled for printing.'),
    T('Taş bloklar 20 x 20 x 10 mm, köşeleri yuvarlak. Tahta, kart ve tile köşe revizesi hazır.', 'Stone blocks are 20 x 20 x 10 mm with rounded corners. The board, card and tile corner revision are ready.'),
    T('Görseller henüz yok.', 'Images are not ready yet.'),
    T('Bu kutu yakında dolacak.', 'This box will be filled soon.'),
  ], [null, null, null, null], true),
  P(7, 'osstem', 'Osstem Implant', T('Diş implantı eğitim modeli: montaj ve patlatılmış görünüm', 'Dental implant teaching model: assembly and exploded view'), [
    T('Diş implantını anlatan bir eğitim ve tanıtım modeli. Diş, kemik, vida ve taban tek bir sahnede.', 'A teaching and presentation model of a dental implant. Tooth, bone, screw and base in a single scene.'),
    T('Modeli parçalarına ayırıp montaj sırasını gösterdik. Renklendirilmiş sürümle diş eti, kemik ve vida ayrı okunuyor.', 'We split the model into its parts and showed the assembly order. In the coloured version, gum, bone and screw read separately.'),
    T('Tekli ve üçlü montaj, farklı açılardan çekimler ve patlatılmış görünüm.', 'Single and triple assembly, shots from several angles, and an exploded view.'),
    T('Sürümler adım adım iterasyonla ilerledi; ışık ve malzeme her turda yenilendi.', 'The versions advanced step by step; light and material were refreshed each round.'),
  ], [1, 2, 3, 4]),
];
export const kutuOyunu = (no) => KUTU_OYUNLARI.find((o) => o.no === no) ?? null;
