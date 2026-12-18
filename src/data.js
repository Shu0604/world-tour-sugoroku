// 地域・乗り物・陸路と船・テーマ旅の定義。都市は cities.js、直行便は air.js
import { CITIES, CITY } from './cities.js';
import { AIR, AIRLINES } from './air.js';
export { CITIES, CITY, AIRLINES };

// land: 七大陸のどれに数えるか
export const REGIONS = {
  ea: { name: '東アジア', color: '#e8563a', land: 'アジア' },
  se: { name: '東南アジア', color: '#d98a1f', land: 'アジア' },
  sa: { name: '南・中央アジア', color: '#c9662b', land: 'アジア' },
  me: { name: '中東', color: '#b8862d', land: 'アジア' },
  af: { name: 'アフリカ', color: '#8c9a2e', land: 'アフリカ' },
  eu: { name: 'ヨーロッパ', color: '#4a7fd6', land: 'ヨーロッパ' },
  ru: { name: 'ロシア', color: '#7a78c8', land: 'ヨーロッパ' },
  na: { name: '北アメリカ', color: '#22a094', land: '北アメリカ' },
  la: { name: '中南アメリカ', color: '#c94a86', land: '南アメリカ' },
  oc: { name: 'オセアニア', color: '#3f9d5a', land: 'オセアニア' },
  an: { name: '南極', color: '#7fb7d6', land: '南極' },
};
const NORTH = new Set(['havana', 'cancun', 'mexico', 'panama', 'sanjose']); // 地理上は北アメリカ大陸
const SIBERIA = new Set(['novosibirsk', 'irkutsk', 'vladivostok', 'yakutsk']); // 地理上はアジア
export const continentOf = id => NORTH.has(id) ? '北アメリカ' : SIBERIA.has(id) ? 'アジア' : REGIONS[CITY[id].region].land;
export const CONTINENTS = ['アジア', 'ヨーロッパ', 'アフリカ', '北アメリカ', '南アメリカ', 'オセアニア', '南極'];
export const ALLIANCES = { S: { name: 'スターアライアンス', tiny: '★', short: 'スター', color: '#c9a44c' }, O: { name: 'ワンワールド', tiny: '●', short: 'ワンワールド', color: '#8d6bd0' }, T: { name: 'スカイチーム', tiny: '▲', short: 'スカイチーム', color: '#3f8fe0' } };

// hp: 1時間あたりの体力消費
export const MODES = {
  plane: { name: '飛行機', hp: .8, roll: 2, color: '#ffe08a' },
  rail: { name: '鉄道', hp: .8, color: '#9df0a8' },
  bus: { name: 'バス', hp: 1.2, color: '#ffb27a' },
  ship: { name: '船', hp: .08, color: '#7fd8ff' },
};
// hp: 1時間ごとに減る体力  roll: サイコロを振ると減る体力。1回目は2、2回目は4、3回目は6と、だんだん重くなる
/** 1マスが何時間ぶんか。飛行機はいつも1時間。長い陸路と船は、まとめて進む */
export const perSquare = (mode, h) => mode === 'plane' ? 1 : mode === 'ship' ? (h <= 24 ? 3 : h <= 80 ? 8 : h <= 170 ? 24 : 36) : h <= 12 ? 1 : h <= 36 ? 3 : 8;

// 陸路と船。[乗り物, 都市, 都市, 所要時間(h), 運賃(円), 便名・事業者, 船の経由点]。時間と運賃は実際の運行を参考にした目安
const G = `
rail osaka tokyo 2.5 14700 東海道新幹線「のぞみ」
bus osaka tokyo 8.5 6500 夜行高速バス
rail tokyo sapporo 7.8 28000 北海道新幹線＋特急「北斗」
rail beijing shanghai 4.5 13000 中国高速鉄道「復興号」
rail beijing hongkong 8.4 24000 中国高速鉄道
rail shanghai hongkong 8 21000 中国高速鉄道
rail beijing ulaanbaatar 31 32000 国際列車 K23
rail beijing hanoi 37.5 42000 国際列車（南寧のりかえ）
rail hanoi hochiminh 33 9000 統一鉄道
bus hanoi luangprabang 24 6500 国際長距離バス
bus hochiminh siemreap 13 5200 国際長距離バス
rail bangkok luangprabang 17 6500 寝台列車＋ラオス中国鉄道
rail bangkok kualalumpur 24 8500 寝台列車＋ETS
bus kualalumpur singapore 6 3200 国際高速バス
rail delhi mumbai 15.7 5200 ラージダーニー急行
bus delhi kathmandu 27 5200 国際長距離バス
rail tashkent samarkand 2.3 3000 高速列車「アフラシャブ号」
bus istanbul tbilisi 27 9000 国際長距離バス
bus istanbul athens 15 12000 国際長距離バス
bus istanbul budapest 23 13000 国際長距離バス
rail casablanca marrakech 2.7 1900 モロッコ国鉄
bus nairobi kilimanjaro 6 4500 国境越えシャトルバス
bus kilimanjaro zanzibar 13 7500 長距離バス＋高速船
bus johannesburg capetown 19 6000 長距離バス
rail london paris 2.3 19000 ユーロスター
rail london amsterdam 4 21000 ユーロスター
rail london edinburgh 4.4 14000 LNER 東海岸本線
rail london dublin 8 9000 鉄道＋フェリー
bus edinburgh dublin 9 8000 バス＋フェリー
rail paris amsterdam 3.3 16000 ユーロスター
rail paris frankfurt 3.9 14000 ICE／TGV
rail paris munich 5.7 17000 TGV
rail paris berlin 8 19000 ICE
rail paris zurich 4.1 16000 TGV リリア
rail paris barcelona 6.8 15000 TGV イヌイ
rail amsterdam berlin 5.9 10000 インターシティ
rail amsterdam frankfurt 4 11000 ICE インターナショナル
rail frankfurt berlin 4 11000 ICE
rail frankfurt munich 3.3 11000 ICE
rail berlin munich 4 12000 ICE スプリンター
rail berlin prague 4.4 8000 ユーロシティ
rail berlin copenhagen 7.3 12000 ICE＋ユーロシティ
rail munich zurich 3.6 9000 ユーロシティ・エクスプレス
rail munich vienna 4 11000 レイルジェット
rail munich venice 6.7 11000 ユーロシティ
bus munich prague 5 4500 国際高速バス
rail zurich vienna 7.8 12000 レイルジェット
rail prague vienna 4 6500 レイルジェット
rail vienna budapest 2.7 6500 レイルジェット
rail vienna venice 7.7 10000 レイルジェット
rail venice rome 4 10000 フレッチャロッサ
rail madrid barcelona 2.6 10000 AVE
bus madrid lisbon 8 5500 国際高速バス
rail copenhagen stockholm 5.3 10000 SJ 高速列車
rail stockholm oslo 6 9000 SJ インターシティ
rail stockholm tromso 23 20000 夜行列車＋バス（ナルヴィク経由）
rail newyork toronto 12.5 19000 アムトラック「メープルリーフ」
rail newyork chicago 20 18000 アムトラック「レイクショア・リミテッド」
rail newyork miami 28 25000 アムトラック「シルバー・メテオ」
rail chicago denver 18 17000 アムトラック「カリフォルニア・ゼファー」
rail denver sanfrancisco 33 23000 アムトラック「カリフォルニア・ゼファー」
rail chicago seattle 46 31000 アムトラック「エンパイア・ビルダー」
rail chicago losangeles 43 29000 アムトラック「サウスウエスト・チーフ」
rail losangeles seattle 35 25000 アムトラック「コースト・スターライト」
bus losangeles sanfrancisco 8 6000 長距離バス
bus losangeles lasvegas 5.5 4500 長距離バス
bus lasvegas denver 15 14000 長距離バス
rail seattle vancouver 4.3 6500 アムトラック「カスケーズ」
rail toronto vancouver 97 62000 VIA鉄道「カナディアン号」
bus mexico cancun 26 16000 長距離バス ADO
bus bogota quito 24 9000 長距離バス
bus quito lima 29 14000 国際長距離バス
bus lima cusco 21 6000 長距離バス
bus cusco lapaz 14 5000 国際長距離バス
bus lima santiago 54 20000 国際長距離バス
bus santiago buenosaires 22 10000 アンデス越えバス
bus saopaulo rio 6.3 4200 長距離バス
bus saopaulo iguazu 16 8500 長距離バス
bus iguazu buenosaires 18 9500 長距離バス
bus buenosaires ushuaia 55 23000 パタゴニア縦断バス
rail sydney cairns 42 33000 XPT＋スピリット・オブ・クイーンズランド
rail sydney perth 70 260000 豪華列車「インディアン・パシフィック」
rail beijing xian 4.3 11000 中国高速鉄道「復興号」
rail xian chengdu 3.3 6000 中国高速鉄道
rail irkutsk ulaanbaatar 23 15000 国際列車 305
rail vladivostok irkutsk 70 24000 シベリア鉄道「ロシア号」
rail irkutsk novosibirsk 31 13000 シベリア鉄道「ロシア号」
rail novosibirsk moscow 50 19000 シベリア鉄道「ロシア号」
rail moscow stpetersburg 3.8 9000 高速列車「サプサン」
rail almaty tashkent 16 5500 国際列車
bus tbilisi yerevan 6 3000 国際乗合バス
bus dubai abudhabi 1.5 1200 都市間バス
bus dubai muscat 6.5 4200 国際長距離バス
bus riyadh jeddah 11 6000 長距離バス
bus riyadh bahrain 6 3500 キング・ファハド海上橋バス
bus jakarta bali 24 6000 ジャワ横断バス＋フェリー
bus kigali nairobi 24 6500 国際長距離バス
bus windhoek capetown 21 9000 国際長距離バス
bus abidjan accra 12 5000 国際長距離バス
bus accra lome 4 2000 国際乗合バス
bus lome lagos 7 4000 国際乗合バス
rail warsaw berlin 5.3 9000 ユーロシティ
rail warsaw vienna 7.3 9000 ユーロシティ
rail warsaw prague 8 8000 ユーロシティ
rail milan zurich 3.3 9000 ユーロシティ
rail milan venice 2.4 6000 フレッチャロッサ
rail milan rome 3.2 10000 フレッチャロッサ
rail nice milan 4.8 7000 地中海岸の列車
rail nice paris 5.8 14000 TGV イヌイ
rail montreal toronto 5.3 11000 VIA鉄道
rail montreal newyork 11.5 12000 アムトラック「アディロンダック」
rail neworleans chicago 19.5 17000 アムトラック「シティ・オブ・ニューオーリンズ」
rail neworleans losangeles 46 27000 アムトラック「サンセット・リミテッド」
bus sanjose panama 16 6500 国際長距離バス
rail sydney melbourne 11 11000 XPT
ship hongkong macau 1 3500 高速船ターボジェット 114.0,22.2
ship osaka shanghai 48 25000 日中国際フェリー「鑑真号」 134.8,33.6 134.2,32.6 131,30.3 124,31
ship tokyo sapporo 19 13000 太平洋フェリー航路（大洗〜苫小牧） 140.3,34.7 141.6,35.6 142.6,39.5 141.9,42
ship barcelona rome 20 11000 地中海フェリー 5,41 9.2,41.3 11,41.8
ship athens santorini 7.8 8500 エーゲ海フェリー 23.6,37.6 24.6,37
ship stockholm helsinki 17 12000 バルト海クルーズフェリー 19,59.5 21,59.7 24.8,59.9
ship copenhagen oslo 17.5 15000 ゴー・ノルディック・クルーズライン 12.4,56.4 10.9,57.9 10.6,59.2
ship london newyork 168 165000 クイーン・メリー2 -1.4,50.5 -6.5,49.3 -30,49 -52,44 -69,40.5
ship tokyo vancouver 360 240000 太平洋横断クルーズ（季節運航） 141,34.8 150,41 180,49.5 -140,51 -125.5,48.4
ship losangeles honolulu 120 105000 ハワイ航路クルーズ（季節運航）
ship sydney auckland 80 72000 タスマン海クルーズ（季節運航） 155,-34 172,-33.8 175.5,-35.5
ship sydney noumea 66 58000 南太平洋クルーズ（季節運航） 156,-30
ship ushuaia antarctica 60 500000 南極探検船（往復） -66.5,-55.1 -65.5,-57 -63.8,-62.5
`.trim().split('\n').map(l => {
  const [mode, a, b, h, fare, ...rest] = l.split(' ');
  const i = rest.findIndex(x => /^-?[\d.]+,-?[\d.]+$/.test(x));
  return { mode, a, b, h: +h, fare: +fare, op: (i < 0 ? rest : rest.slice(0, i)).join(' '), via: i < 0 ? undefined : rest.slice(i).map(p => p.split(',').map(Number)) };
});
export const ROUTES = [...AIR.map(r => ({ ...r, mode: 'plane' })), ...G];
/** 都市 → そこから出る路線 */
export const FROM = {};
for (const c of CITIES) FROM[c.id] = [];
for (const r of ROUTES) { FROM[r.a].push(r); FROM[r.b].push(r); }
export const findRoute = (a, b, mode) => FROM[a].find(r => r.mode === mode && (r.a === b || r.b === b));

// 便が少ない空港。次の便まで余計に待つ
export const FEW = new Set(['easter', 'galapagos', 'paro', 'longyearbyen', 'yellowknife', 'antananarivo', 'palau', 'noumea', 'uluru', 'victoriafalls', 'seychelles', 'samarkand', 'tahiti', 'luangprabang', 'ushuaia', 'yakutsk', 'sal', 'bamako', 'windhoek', 'guam']);
// 秘境ボーナス
export const RARE = { antarctica: 300, easter: 50, galapagos: 45, longyearbyen: 40, paro: 35, antananarivo: 35, yellowknife: 30, yakutsk: 30, palau: 25, uluru: 25, ushuaia: 25, victoriafalls: 25, tahiti: 25, seychelles: 25, sal: 25, windhoek: 25, noumea: 20, kilimanjaro: 20, kigali: 20, manaus: 20, bamako: 20 };
// 秘境めぐり。[訪れた数, 思い出]。届いたいちばん上の段だけを数える
export const RARE_STEPS = [[2, 40], [3, 80], [5, 160], [8, 300], [12, 500]];
// 北の果てと南の果て。両方に立つと特別な思い出
export const POLES = ['longyearbyen', 'antarctica'], POLES_K = 250;
// 「特別な体験」が、物価に関係なく高くつく街。許可料・船・小型機などの分で、数字は費用の倍率。そのぶん思い出も少し大きい
export const DEAR = { kigali: 3, galapagos: 2.5, paro: 2.2, male: 2, victoriafalls: 2, antananarivo: 2, tahiti: 1.8, kilimanjaro: 1.8, nairobi: 1.8, cusco: 1.8, windhoek: 1.8, manaus: 1.8, longyearbyen: 1.6, lasvegas: 1.6, anchorage: 1.5, cairns: 1.5, palau: 1.5, uluru: 1.4, yellowknife: 1.4, easter: 1.3, tromso: 1.3 };
// カジノのある街
export const CASINO = new Set(['macau', 'lasvegas', 'singapore', 'nice', 'sydney', 'johannesburg', 'manila', 'lisbon', 'seoul', 'london', 'melbourne', 'saopaulo', 'buenosaires', 'cairo', 'berlin']);

// テーマ旅。観光した(金のカード)数で段階的にボーナス
export const THEME_BONUS = [30, 70, 150];
const T = (id, icon, name, cities) => ({ id, icon, name, steps: [2, 3, 5], cities: cities.split(' ') });
export const THEMES = [
  T('wonder', '🏛️', '新・世界七不思議', 'beijing delhi amman rome cancun cusco rio'),
  T('island', '🏝️', '絶海の楽園', 'easter galapagos antananarivo seychelles mauritius male tahiti palau fiji noumea zanzibar sal guam'),
  T('polar', '❄️', '極地と氷の世界', 'antarctica ushuaia longyearbyen tromso reykjavik yellowknife anchorage yakutsk'),
  T('wild', '🦁', '野生の王国', 'nairobi kilimanjaro capetown antananarivo galapagos longyearbyen perth cairns kigali manaus sanjose chengdu antarctica'),
  T('high', '🏔️', '天空の都', 'lapaz cusco quito bogota mexico addisababa paro kathmandu'),
  T('food', '🍽️', '美食めぐり', 'osaka hongkong hanoi bangkok istanbul paris barcelona copenhagen mexico lima beirut singapore jakarta dakar montreal'),
  T('pray', '🕌', '祈りの建築', 'siemreap luangprabang paro delhi samarkand istanbul casablanca barcelona athens rome abudhabi bamako moscow'),
  T('silk', '🐫', 'シルクロード', 'xian almaty tashkent samarkand baku tbilisi yerevan istanbul beirut venice'),
  T('siberia', '🚂', 'ロシア大横断', 'vladivostok yakutsk irkutsk novosibirsk moscow stpetersburg'),
  T('africa', '🥁', 'アフリカの鼓動', 'dakar bamako abidjan accra lome lagos luanda addisababa kigali windhoek marrakech'),
  T('music', '🎶', '音楽の旅', 'neworleans havana lagos accra vienna warsaw sal rio buenosaires bali lisbon'),
];

// ── すごろくの仕組み ──
export const HOME = 'tokyo';
const hopCache = {};
/** to まで最短で何回乗ればよいか。{都市: 回数}。南極は通り道にしない */
export function hopsTo(to) {
  if (hopCache[to]) return hopCache[to];
  const d = { [to]: 0 }, q = [to];
  for (const x of q) { if (x === 'antarctica' && x !== to) continue; for (const r of FROM[x]) { const y = r.a === x ? r.b : r.a; if (d[y] === undefined) { d[y] = d[x] + 1; q.push(y); } } }
  return hopCache[to] = d;
}
// 旅の持ち物。when: city=街で使う roll=サイコロのときに使う auto=持っているだけで働く。w: 見つかりやすさ
export const CARDS = {
  express: { icon: '🛂', name: '優先レーン券', text: '手続きが早く進み、サイコロ3個の合計だけ進む', when: 'roll', w: 5 },
  exact: { icon: '🗺️', name: '乗りつぎ案内', text: '1〜6の好きな目で進める', when: 'roll', w: 5 },
  half: { icon: '🎫', name: '航空券クーポン', text: '次の運賃が半額', when: 'city', w: 4 },
  spa: { icon: '💊', name: '常備薬', text: '体力+60。体調不良も治る', when: 'city', w: 4 },
  charter: { icon: '🛩️', name: '小型機の相乗り券', text: '路線がなくても、7,000km以内の好きな街へ飛べる（60,000円）', when: 'city', w: 1.5 },
  guard: { icon: '📄', name: '海外旅行保険', text: '盗難・病気・荷物の紛失で1万円以上かかったとき、1回だけ全額が戻る', when: 'auto', w: 1.5 },
};
export const MAX_CARDS = 5, INSURANCE = 25000;
// 旅のスタイル。はじめに1つ選ぶ
export const JOBS = {
  photo: { icon: '📷', name: '写真好き', text: '観光の思い出が2割増し' },
  backpacker: { icon: '🎒', name: 'バックパッカー', text: '運賃がいつも2割引' },
  climber: { icon: '🥾', name: '健脚', text: '移動と観光で減る体力が半分' },
  busker: { icon: '🎸', name: '音楽好き', text: '路上ライブの投げ銭が2倍' },
  gourmet: { icon: '🍽️', name: '食いしん坊', text: '初めての街で名物を味わい、思い出+8、体力+8' },
  talker: { icon: '💬', name: '話し好き', text: '旅の出来事の思い出が3割増し' },
  saver: { icon: '🪙', name: '節約上手', text: '宿と観光の費用が3割引' },
  explorer: { icon: '🧭', name: '秘境好き', text: '秘境に着いたときの思い出が1.5倍' },
  miler: { icon: '💳', name: 'マイル好き', text: '飛行機でたまるマイルが1.5倍' },
  sleeper: { icon: '🛏️', name: 'どこでも眠れる', text: '安宿でも必ずぐっすり。時差ぼけもしない' },
};
// 観光の3段階。費用は街の物価に比例する
export const SPOTS = [
  { name: '街歩き', hours: 12, hp: 4, cost: 0, k: 14 },
  { name: '名所', hours: 24, hp: 6, cost: 4000, k: 30 },
  { name: '特別な体験', hours: 48, hp: 10, cost: 26000, k: 64 },
];
// 旅の資金かせぎ。n は1〜10の目
export const GIGS = {
  day: { icon: '🧹', name: '宿の手伝い', text: '1日働いて、決まった額', hours: 24, hp: 12, pay: () => 26000 },
  live: { icon: '🎸', name: '路上ライブ', text: '投げ銭は、その日の目しだい', hours: 12, hp: 9, pay: n => n === 1 ? 0 : n === 10 ? 60000 : n * 3000 },
  sell: { icon: '🧶', name: '手作り品の露店', text: '材料費8,000円。売れるかは運しだい', hours: 12, hp: 8, pay: n => n <= 4 ? -8000 : n <= 8 ? 24000 : 70000 },
};
export const LODGE = [
  { name: '相部屋の安宿', cost: 5000, hp: 35, note: '3割で眠れない。でも出会いがある' },
  { name: 'ホテル', cost: 16000, hp: 65, note: 'しっかり回復' },
  { name: 'あこがれの宿', cost: 60000, hp: 100, note: '宿そのものが旅の思い出になる', k: 35 },
];
