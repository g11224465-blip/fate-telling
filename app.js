'use strict';
/* 命盤 · 開源版
 * 純前端、無建置步驟、無外部相依。所有個人資料只存在訪客自己的瀏覽器 localStorage。
 * 計算方法與精度限制見 README.md「計算方法與限制」。 */
(function () {

/* ============ 基本常數 ============ */
var STEMS = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
var BRANCHES = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
var STEM_EL = ['木','木','火','火','土','土','金','金','水','水'];
var BRANCH_EL = ['水','土','木','木','土','火','火','土','金','金','土','水'];
var ELEMENTS = ['木','火','土','金','水'];
var GEN = { '木':'火','火':'土','土':'金','金':'水','水':'木' };      // 生
var CTRL = { '木':'土','土':'水','水':'火','火':'金','金':'木' };     // 剋
var HIDDEN = { // 地支藏干（本氣、中氣、餘氣）
  '子':['癸'],'丑':['己','癸','辛'],'寅':['甲','丙','戊'],'卯':['乙'],
  '辰':['戊','乙','癸'],'巳':['丙','庚','戊'],'午':['丁','己'],'未':['己','丁','乙'],
  '申':['庚','壬','戊'],'酉':['辛'],'戌':['戊','辛','丁'],'亥':['壬','甲']
};
var ZODIAC = ['牡羊座','金牛座','雙子座','巨蟹座','獅子座','處女座','天秤座','天蠍座','射手座','摩羯座','水瓶座','雙魚座'];
var ZODIAC_EL = ['火','土','風','水','火','土','風','水','火','土','風','水'];
var CITIES = [
  ['台北市',25.033,121.565],['新北市',25.016,121.462],['桃園市',24.993,121.301],
  ['台中市',24.137,120.686],['台南市',22.999,120.227],['高雄市',22.620,120.312],
  ['基隆市',25.128,121.742],['新竹市',24.804,120.971],['嘉義市',23.480,120.449],
  ['宜蘭縣',24.702,121.738],['花蓮縣',23.987,121.601],['台東縣',22.755,121.150],
  ['南投縣',23.961,120.971],['彰化縣',24.051,120.516],['雲林縣',23.709,120.431],
  ['屏東縣',22.551,120.548],['苗栗縣',24.560,120.821],['澎湖縣',23.571,119.579],
  ['金門縣',24.449,118.377],['連江縣',26.160,119.951]
];
var TABS = [
  ['bazi','八字'],['ziwei','紫微斗數'],['astro','星座'],['chenggu','稱骨論命'],
  ['qizheng','七政四餘'],['numerology','生命靈數'],['humandesign','人類圖'],
  ['compare','比對・合盤'],['profiles','出生資料']
];

function mod(n, m) { return ((n % m) + m) % m; }
function pad(n) { return String(n).padStart(2, '0'); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c];
  });
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function gz(index) { return STEMS[mod(index,10)] + BRANCHES[mod(index,12)]; }
function stemOf(g) { return g.charAt(0); }
function branchOf(g) { return g.charAt(1); }

/* ============ 農曆換算（使用瀏覽器內建 Intl 中國曆） ============ */
var lunarFmt = null;
try {
  lunarFmt = new Intl.DateTimeFormat('en-u-ca-chinese',
    { timeZone:'Asia/Taipei', year:'numeric', month:'numeric', day:'numeric' });
} catch (e) { lunarFmt = null; }

/* 西曆日期（台北日期）→ 農曆 {year, month, day, leap}；失敗回傳 null */
function solarToLunar(y, m, d) {
  if (!lunarFmt) return null;
  var dt = new Date(Date.UTC(y, m - 1, d, 4, 0, 0)); // 台北中午
  var parts = lunarFmt.formatToParts(dt), out = {};
  parts.forEach(function (p) {
    if (p.type === 'relatedYear' || p.type === 'year') out.year = parseInt(p.value, 10);
    if (p.type === 'month') { out.leap = /bis/.test(p.value); out.month = parseInt(p.value, 10); }
    if (p.type === 'day') out.day = parseInt(p.value, 10);
  });
  return (out.year && out.month && out.day) ? out : null;
}
/* 農曆 → 西曆：逐日掃描比對（一年內必找到）；找不到回傳 null（例如該年無此閏月或日期不存在） */
function lunarToSolar(ly, lm, ld, leap) {
  for (var offset = -40; offset < 420; offset++) {
    var base = new Date(Date.UTC(ly, 0, 1) + offset * 86400000);
    var y = base.getUTCFullYear(), m = base.getUTCMonth() + 1, d = base.getUTCDate();
    var l = solarToLunar(y, m, d);
    if (l && l.year === ly && l.month === lm && l.day === ld && !!l.leap === !!leap) {
      return { year:y, month:m, day:d };
    }
  }
  return null;
}
var LUNAR_MONTH_NAMES = ['正月','二月','三月','四月','五月','六月','七月','八月','九月','十月','冬月','臘月'];
function lunarText(l) {
  if (!l) return '（農曆換算不可用）';
  return l.year + ' 年' + (l.leap ? '閏' : '') + LUNAR_MONTH_NAMES[l.month - 1] + l.day + ' 日';
}

/* ============ 低精度天文（Schlyter 元素法，誤差約角分至零點幾度） ============ */
var RAD = Math.PI / 180;
function rev(x) { return mod(x, 360); }
function sind(x) { return Math.sin(x * RAD); }
function cosd(x) { return Math.cos(x * RAD); }
function atan2d(y, x) { return Math.atan2(y, x) / RAD; }
/* d = Schlyter 天數（d=0 為 2000 年 1 月 0 日 00:00 UTC，即 1999-12-31 00:00 UTC） */
function dayNumber(date) { return (date.getTime() - Date.UTC(1999,11,31)) / 86400000; }

var ORBITS = {
  Mercury:{ N:[48.3313,3.24587e-5], i:[7.0047,5.00e-8], w:[29.1241,1.01444e-5], a:0.387098, e:[0.205635,5.59e-10], M:[168.6562,4.0923344368] },
  Venus:  { N:[76.6799,2.46590e-5], i:[3.3946,2.75e-8], w:[54.8910,1.38374e-5], a:0.723330, e:[0.006773,-1.302e-9], M:[48.0052,1.6021302244] },
  Mars:   { N:[49.5574,2.11081e-5], i:[1.8497,-1.78e-8], w:[286.5016,2.92961e-5], a:1.523688, e:[0.093405,2.516e-9], M:[18.6021,0.5240207766] },
  Jupiter:{ N:[100.4542,2.76854e-5], i:[1.3030,-1.557e-7], w:[273.8777,1.64505e-5], a:5.20256, e:[0.048498,4.469e-9], M:[19.8950,0.0830853001] },
  Saturn: { N:[113.6634,2.38980e-5], i:[2.4886,-1.081e-7], w:[339.3939,2.38980e-5], a:9.55475, e:[0.055546,-9.499e-9], M:[316.9670,0.0334442282] },
  Uranus: { N:[74.0005,1.3978e-5], i:[0.7733,1.9e-8], w:[96.6612,3.0565e-5], a:19.18171, e:[0.047318,7.45e-9], M:[142.5905,0.011725806] },
  Neptune:{ N:[131.7806,3.0173e-5], i:[1.7700,-2.55e-7], w:[272.8461,-6.027e-6], a:30.05826, e:[0.008606,2.15e-9], M:[256.2280,0.005995147] }
};
function sunElements(d) {
  return { w: 282.9404 + 4.70935e-5 * d, e: 0.016709 - 1.151e-9 * d, M: rev(356.0470 + 0.9856002585 * d) };
}
function eccentricAnomaly(M, e) {
  var E = M + (180/Math.PI) * e * sind(M) * (1 + e * cosd(M));
  for (var k = 0; k < 6; k++) {
    E = E - (E - (180/Math.PI) * e * sind(E) - M) / (1 - e * cosd(E));
  }
  return E;
}
/* 太陽地心黃經與地球日心座標 */
function sunPosition(d) {
  var s = sunElements(d);
  var E = eccentricAnomaly(s.M, s.e);
  var xv = cosd(E) - s.e, yv = Math.sqrt(1 - s.e*s.e) * sind(E);
  var v = atan2d(yv, xv), r = Math.sqrt(xv*xv + yv*yv);
  var lon = rev(v + s.w);
  return { lon: lon, r: r, x: r * cosd(lon), y: r * sind(lon), M: s.M, w: s.w };
}
/* 行星地心黃經（近似） */
function planetLongitude(name, d) {
  var o = ORBITS[name];
  var N = o.N[0] + o.N[1]*d, i = o.i[0] + o.i[1]*d, w = o.w[0] + o.w[1]*d;
  var e = o.e[0] + o.e[1]*d, M = rev(o.M[0] + o.M[1]*d), a = o.a;
  var E = eccentricAnomaly(M, e);
  var xv = a * (cosd(E) - e), yv = a * Math.sqrt(1 - e*e) * sind(E);
  var v = atan2d(yv, xv), r = Math.sqrt(xv*xv + yv*yv);
  var xh = r * (cosd(N)*cosd(v+w) - sind(N)*sind(v+w)*cosd(i));
  var yh = r * (sind(N)*cosd(v+w) + cosd(N)*sind(v+w)*cosd(i));
  var sun = sunPosition(d);
  var xg = xh + sun.x, yg = yh + sun.y;
  return rev(atan2d(yg, xg));
}
/* 月亮地心黃經（未含主要攝動修正，誤差可達約 0.3°） */
function moonPosition(d) {
  var N = 125.1228 - 0.0529538083*d, i = 5.1454, w = 318.0634 + 0.1643573223*d;
  var a = 60.2666, e = 0.054900, M = rev(115.3654 + 13.0649929509*d);
  var E = eccentricAnomaly(M, e);
  var xv = a * (cosd(E) - e), yv = a * Math.sqrt(1 - e*e) * sind(E);
  var v = atan2d(yv, xv), r = Math.sqrt(xv*xv + yv*yv);
  var xh = r * (cosd(N)*cosd(v+w) - sind(N)*sind(v+w)*cosd(i));
  var yh = r * (sind(N)*cosd(v+w) + cosd(N)*sind(v+w)*cosd(i));
  var lon = rev(atan2d(yh, xh));
  // 主要攝動修正（Schlyter）
  var sun = sunElements(d);
  var Ms = sun.M, Mm = M;
  var Lm = rev(N + w + M), Ls = rev(Ms + sun.w);
  var D = rev(Lm - Ls), F = rev(Lm - N);
  lon += -1.274*sind(Mm - 2*D) + 0.658*sind(2*D) - 0.186*sind(Ms)
       - 0.059*sind(2*Mm - 2*D) - 0.057*sind(Mm - 2*D + Ms) + 0.053*sind(Mm + 2*D)
       + 0.046*sind(2*D - Ms) + 0.041*sind(Mm - Ms) - 0.035*sind(D)
       - 0.031*sind(Mm + Ms) - 0.015*sind(2*F - 2*D) + 0.011*sind(Mm - 4*D);
  return { lon: rev(lon), node: rev(N), apogee: rev(N + w + 180) };
}
/* 上升點與天頂（需要緯度、經度） */
function ascendantMC(date, lat, lonEast) {
  var d = dayNumber(date);
  var sun = sunPosition(d);
  var gmst0 = rev(sun.M + sun.w + 180) / 15; // 小時
  var utHours = date.getUTCHours() + date.getUTCMinutes()/60 + date.getUTCSeconds()/3600;
  var lst = rev((gmst0 + utHours + lonEast/15) * 15); // 度
  var eps = 23.4393 - 3.563e-7 * d;
  var mc = rev(atan2d(sind(lst), cosd(lst) * cosd(eps)));
  if (Math.abs(rev(mc - lst + 180) - 180) > 90) mc = rev(mc + 180);
  var asc = rev(atan2d(cosd(lst), -(sind(lst)*cosd(eps) + Math.tan(lat*RAD)*sind(eps))));
  return { asc: asc, mc: mc, lst: lst };
}
function signOf(lon) { return Math.floor(rev(lon) / 30); }
function degInSign(lon) { return rev(lon) % 30; }
function lonText(lon) {
  var s = signOf(lon), deg = degInSign(lon);
  return ZODIAC[s] + ' ' + deg.toFixed(1) + '°';
}

/* ============ 八字 ============ */
function tenGod(dayStem, otherStem) {
  var de = STEM_EL[STEMS.indexOf(dayStem)], oe = STEM_EL[STEMS.indexOf(otherStem)];
  var samePolarity = (STEMS.indexOf(dayStem) % 2) === (STEMS.indexOf(otherStem) % 2);
  if (de === oe) return samePolarity ? '比肩' : '劫財';
  if (GEN[de] === oe) return samePolarity ? '食神' : '傷官';
  if (CTRL[de] === oe) return samePolarity ? '偏財' : '正財';
  if (CTRL[oe] === de) return samePolarity ? '七殺' : '正官';
  if (GEN[oe] === de) return samePolarity ? '偏印' : '正印';
  return '';
}
/* 以太陽黃經近似節氣：315°=立春，之後每 30° 一個「節」 */
function solarTermMonthBranch(sunLon) {
  // 寅月 315–345，卯 345–15，辰 15–45，巳 45–75，午 75–105，未 105–135，
  // 申 135–165，酉 165–195，戌 195–225，亥 225–255，子 255–285，丑 285–315
  var idx = Math.floor(rev(sunLon - 315) / 30); // 0=寅
  return mod(2 + idx, 12);
}
function monthStem(yearStemIdx, monthBranchIdx) {
  // 五虎遁：甲己之年丙作首
  var start = [2,4,6,8,0][mod(yearStemIdx,5)]; // 寅月天干
  return mod(start + mod(monthBranchIdx - 2, 12), 10);
}
function hourStem(dayStemIdx, hourBranchIdx) {
  // 五鼠遁：甲己還加甲
  var start = [0,2,4,6,8][mod(dayStemIdx,5)]; // 子時天干
  return mod(start + hourBranchIdx, 10);
}
var DAY_ANCHOR = Date.UTC(2024,0,1); // 2024-01-01 為甲子日（index 0）
function dayPillarIndex(y, m, d) {
  var days = Math.round((Date.UTC(y, m-1, d) - DAY_ANCHOR) / 86400000);
  return mod(days, 60);
}
/* input: {year,month,day,hour,minute,gender:'male'|'female',unknownHour,ziDayChange:'23'|'00'} */
function computeBaZi(input) {
  var y = input.year, m = input.month, d = input.day;
  var hour = input.unknownHour ? 12 : input.hour;
  var minute = input.unknownHour ? 0 : (input.minute || 0);
  var dateUTC = new Date(Date.UTC(y, m-1, d, hour - 8, minute)); // 以台北時間（UTC+8）近似
  var dn = dayNumber(dateUTC);
  var sunLon = sunPosition(dn).lon;
  // 年柱：立春（黃經 315°）為界
  var effYear = y;
  if (m < 2 || (m === 2 && sunLon > 300 && sunLon < 315)) effYear = y - 1;
  if (m === 1) effYear = y - 1;
  var yearIdx = mod(effYear - 4, 60);
  var yearP = gz(yearIdx);
  // 月柱
  var mBranch = solarTermMonthBranch(sunLon);
  var mStem = monthStem(STEMS.indexOf(stemOf(yearP)), mBranch);
  var monthP = STEMS[mStem] + BRANCHES[mBranch];
  // 日柱（子時換日）
  var dy = y, dm = m, dd = d;
  if (!input.unknownHour && hour >= 23 && input.ziDayChange === '23') {
    var next = new Date(Date.UTC(y, m-1, d) + 86400000);
    dy = next.getUTCFullYear(); dm = next.getUTCMonth()+1; dd = next.getUTCDate();
  }
  var dayIdx = dayPillarIndex(dy, dm, dd);
  var dayP = gz(dayIdx);
  // 時柱
  var hBranch = input.unknownHour ? null : mod(Math.floor((hour + 1) / 2), 12);
  var hourP = input.unknownHour ? null
    : STEMS[hourStem(STEMS.indexOf(stemOf(dayP)), hBranch)] + BRANCHES[hBranch];
  var pillars = [yearP, monthP, dayP, hourP];
  var dayStem = stemOf(dayP), dayEl = STEM_EL[STEMS.indexOf(dayStem)];
  // 五行分布（天干 + 地支本氣計 1，藏干中餘氣計 0.5）
  var counts = {}; ELEMENTS.forEach(function (e) { counts[e] = 0; });
  pillars.forEach(function (p) {
    if (!p) return;
    counts[STEM_EL[STEMS.indexOf(stemOf(p))]] += 1;
    var hidden = HIDDEN[branchOf(p)];
    hidden.forEach(function (h, i) { counts[STEM_EL[STEMS.indexOf(h)]] += i === 0 ? 1 : 0.5; });
  });
  // 日主強弱（簡化評分：得令、得地、得勢）
  var support = 0, drain = 0;
  var monthEl = BRANCH_EL[mBranch];
  if (monthEl === dayEl || GEN[monthEl] === dayEl) support += 3; else drain += 2;
  pillars.forEach(function (p, i) {
    if (!p || i === 2) return;
    [STEM_EL[STEMS.indexOf(stemOf(p))], BRANCH_EL[BRANCHES.indexOf(branchOf(p))]].forEach(function (e) {
      if (e === dayEl || GEN[e] === dayEl) support += 1; else drain += 1;
    });
  });
  var strength = support >= drain + 2 ? '偏強' : (drain >= support + 2 ? '偏弱' : '中和');
  var favorable, unfavorable;
  if (strength === '偏強') { favorable = [GEN[dayEl], CTRL[dayEl], CTRL[GEN[dayEl]]]; unfavorable = [dayEl]; }
  else if (strength === '偏弱') { favorable = [dayEl, Object.keys(GEN).filter(function(k){return GEN[k]===dayEl;})[0]]; unfavorable = [CTRL[dayEl]]; }
  else { favorable = [GEN[dayEl]]; unfavorable = []; }
  // 大運
  var yangYear = STEMS.indexOf(stemOf(yearP)) % 2 === 0;
  var forward = (yangYear && input.gender === 'male') || (!yangYear && input.gender === 'female');
  var monthGzIdx = -1;
  for (var gi = 0; gi < 60; gi++) if (gz(gi) === monthP) monthGzIdx = gi;
  // 起運歲數近似：距下一個（順）或上一個（逆）節氣天數 / 3
  var startAge = estimateStartAge(dateUTC, forward);
  var dayun = [];
  for (var k = 1; k <= 8; k++) {
    var idx = mod(monthGzIdx + (forward ? k : -k), 60);
    dayun.push({ gz: gz(idx), ageFrom: Math.round(startAge + (k-1)*10), ageTo: Math.round(startAge + k*10 - 1),
      yearFrom: y + Math.round(startAge + (k-1)*10) });
  }
  var liunian = [];
  var nowY = new Date().getFullYear();
  for (var ly = nowY; ly < nowY + 10; ly++) liunian.push({ year: ly, gz: gz(mod(ly - 4, 60)) });
  // 地支互動
  var branches = pillars.filter(Boolean).map(branchOf);
  var interactions = branchInteractions(branches);
  return {
    pillars: pillars, dayStem: dayStem, dayEl: dayEl, counts: counts,
    strength: strength, support: support, drain: drain,
    favorable: favorable, unfavorable: unfavorable,
    dayun: dayun, dayunForward: forward, startAge: startAge, liunian: liunian,
    interactions: interactions, sunLon: sunLon, effYear: effYear,
    lunar: solarToLunar(y, m, d)
  };
}
function estimateStartAge(dateUTC, forward) {
  var dn = dayNumber(dateUTC);
  var lon = sunPosition(dn).lon;
  var boundary = forward ? rev(Math.ceil((lon - 315) / 30) * 30 + 315)
                         : rev(Math.floor((lon - 315) / 30) * 30 + 315);
  var diffDeg = forward ? rev(boundary - lon) : rev(lon - boundary);
  if (diffDeg === 0) diffDeg = 30;
  return Math.max(0, Math.round(diffDeg / 0.9856 / 3 * 10) / 10);
}
var LIUHE = { '子丑':'合土','寅亥':'合木','卯戌':'合火','辰酉':'合金','巳申':'合水','午未':'合火' };
var CHONG = ['子午','丑未','寅申','卯酉','辰戌','巳亥'];
var HAI = ['子未','丑午','寅巳','卯辰','申亥','酉戌'];
function branchInteractions(branches) {
  var out = [];
  for (var i = 0; i < branches.length; i++) for (var j = i+1; j < branches.length; j++) {
    var a = branches[i], b = branches[j], pair = a + b, pairR = b + a;
    if (LIUHE[pair] || LIUHE[pairR]) out.push(a + b + '六' + (LIUHE[pair] || LIUHE[pairR]));
    if (CHONG.indexOf(pair) >= 0 || CHONG.indexOf(pairR) >= 0) out.push(a + b + '相沖');
    if (HAI.indexOf(pair) >= 0 || HAI.indexOf(pairR) >= 0) out.push(a + b + '相害');
    if (a === b && '辰午酉亥'.indexOf(a) >= 0) out.push(a + b + '自刑');
  }
  return out;
}

/* ============ 紫微斗數 ============ */
var PALACE_NAMES = ['命宮','兄弟宮','夫妻宮','子女宮','財帛宮','疾厄宮','遷移宮','交友宮','官祿宮','田宅宮','福德宮','父母宮'];
var NAYIN_EL = [ // 六十甲子納音五行，index 0=甲子
  '金','火','木','土','金','火','水','土','金','木','水','土','火','木','水','金','火','木','土','金',
  '火','水','土','金','木','水','土','火','木','水','金','火','木','土','金','火','水','土','金','木',
  '水','土','火','木','水','金','火','木','土','金','火','水','土','金','木','水','土','火','木','水'
];
var BUREAU = { '水':2, '木':3, '金':4, '土':5, '火':6 };
var SIHUA = { // [化祿, 化權, 化科, 化忌] 通行版
  '甲':['廉貞','破軍','武曲','太陽'], '乙':['天機','天梁','紫微','太陰'],
  '丙':['天同','天機','文昌','廉貞'], '丁':['太陰','天同','天機','巨門'],
  '戊':['貪狼','太陰','右弼','天機'], '己':['武曲','貪狼','天梁','文曲'],
  '庚':['太陽','武曲','太陰','天同'], '辛':['巨門','太陽','文曲','文昌'],
  '壬':['天梁','紫微','左輔','武曲'], '癸':['破軍','巨門','太陰','貪狼']
};
var SIHUA_NAMES = ['化祿','化權','化科','化忌'];
function sihuaTable(school) {
  var t = JSON.parse(JSON.stringify(SIHUA));
  if (school === 'feixing') t['庚'] = ['太陽','武曲','天府','天同']; // 飛星派庚干天府化科
  // 中州派庚干太陰化科，與通行版相同；差異主要在雜曜安法（本版未全數實作，見 README）
  return t;
}
var KUI_YUE = { // 天魁、天鉞（依年干）
  '甲':['丑','未'],'戊':['丑','未'],'庚':['丑','未'],
  '乙':['子','申'],'己':['子','申'],
  '丙':['亥','酉'],'丁':['亥','酉'],
  '辛':['午','寅'],'壬':['卯','巳'],'癸':['卯','巳']
};
var LUCUN = { '甲':'寅','乙':'卯','丙':'巳','戊':'巳','丁':'午','己':'午','庚':'申','辛':'酉','壬':'亥','癸':'子' };
var MINGZHU = { '子':'貪狼','丑':'巨門','寅':'祿存','卯':'文曲','辰':'廉貞','巳':'武曲',
  '午':'破軍','未':'武曲','申':'廉貞','酉':'文曲','戌':'祿存','亥':'巨門' };
var SHENZHU = { '子':'火星','丑':'天相','寅':'天梁','卯':'天同','辰':'文昌','巳':'天機',
  '午':'火星','未':'天相','申':'天梁','酉':'天同','戌':'文昌','亥':'天機' };
function palaceStem(yearStemIdx, branchIdx) {
  // 寅宮天干依五虎遁，其餘順布
  var start = [2,4,6,8,0][mod(yearStemIdx,5)];
  return mod(start + mod(branchIdx - 2, 12), 10);
}
/* input: {year,month,day,hour,gender,unknownHour,school} 西曆輸入，內部轉農曆 */
function computeZiWei(input) {
  var lunar = solarToLunar(input.year, input.month, input.day);
  if (!lunar) return null;
  var hourBranch = input.unknownHour ? 0 : mod(Math.floor(((input.hour||0) + 1) / 2), 12);
  var yearGzIdx = mod(lunar.year - 4, 60);
  var yearStem = STEMS[mod(yearGzIdx,10)], yearBranch = BRANCHES[mod(yearGzIdx,12)];
  var month = lunar.month; // 閏月歸屬：本版以本月計（見 README 限制）
  var mingBranch = mod(2 + (month - 1) - hourBranch, 12);
  var shenBranch = mod(2 + (month - 1) + hourBranch, 12);
  // 宮名：自命宮起逆布（branch 遞減）
  var palaceByBranch = {};
  PALACE_NAMES.forEach(function (name, i) { palaceByBranch[mod(mingBranch - i, 12)] = name; });
  // 五行局
  var mingStemIdx = palaceStem(STEMS.indexOf(yearStem), mingBranch);
  var mingGz = STEMS[mingStemIdx] + BRANCHES[mingBranch];
  var mingGzIdx = -1;
  for (var gi = 0; gi < 60; gi++) if (gz(gi) === mingGz) mingGzIdx = gi;
  var bureauEl = NAYIN_EL[mingGzIdx], bureau = BUREAU[bureauEl];
  // 紫微星位置
  var q = Math.ceil(lunar.day / bureau), diff = q * bureau - lunar.day;
  var ziweiBranch = mod(2 + (q - 1) + (diff % 2 === 0 ? diff : -diff), 12);
  var tianfuBranch = mod(4 - ziweiBranch, 12);
  var mainStars = {}; // branchIdx -> [星名]
  function addMain(branchIdx, star) {
    branchIdx = mod(branchIdx, 12);
    (mainStars[branchIdx] = mainStars[branchIdx] || []).push(star);
  }
  addMain(ziweiBranch, '紫微'); addMain(ziweiBranch - 1, '天機');
  addMain(ziweiBranch - 3, '太陽'); addMain(ziweiBranch - 4, '武曲');
  addMain(ziweiBranch - 5, '天同'); addMain(ziweiBranch - 8, '廉貞');
  addMain(tianfuBranch, '天府'); addMain(tianfuBranch + 1, '太陰');
  addMain(tianfuBranch + 2, '貪狼'); addMain(tianfuBranch + 3, '巨門');
  addMain(tianfuBranch + 4, '天相'); addMain(tianfuBranch + 5, '天梁');
  addMain(tianfuBranch + 6, '七殺'); addMain(tianfuBranch + 10, '破軍');
  // 輔雜曜（常用）
  var aux = {};
  function addAux(branchChar, star) {
    var idx = BRANCHES.indexOf(branchChar);
    (aux[idx] = aux[idx] || []).push(star);
  }
  addAux(BRANCHES[mod(4 + month - 1, 12)], '左輔');           // 辰起正月順
  addAux(BRANCHES[mod(10 - (month - 1), 12)], '右弼');          // 戌起正月逆
  addAux(BRANCHES[mod(10 - hourBranch, 12)], '文昌');           // 戌起子時逆
  addAux(BRANCHES[mod(4 + hourBranch, 12)], '文曲');            // 辰起子時順
  addAux(KUI_YUE[yearStem][0], '天魁'); addAux(KUI_YUE[yearStem][1], '天鉞');
  var lucunBranch = LUCUN[yearStem];
  addAux(lucunBranch, '祿存');
  addAux(BRANCHES[mod(BRANCHES.indexOf(lucunBranch) + 1, 12)], '擎羊');
  addAux(BRANCHES[mod(BRANCHES.indexOf(lucunBranch) - 1, 12)], '陀羅');
  addAux(BRANCHES[mod(11 - hourBranch, 12)], '地空');           // 亥起子時逆
  addAux(BRANCHES[mod(11 + hourBranch, 12)], '地劫');           // 亥起子時順
  var maMap = { '寅':'申','午':'申','戌':'申','申':'寅','子':'寅','辰':'寅',
                '巳':'亥','酉':'亥','丑':'亥','亥':'巳','卯':'巳','未':'巳' };
  addAux(maMap[yearBranch], '天馬');
  var huoStart = { '寅':'丑','午':'丑','戌':'丑','申':'寅','子':'寅','辰':'寅',
                   '巳':'卯','酉':'卯','丑':'卯','亥':'酉','卯':'酉','未':'酉' }[yearBranch];
  var lingStart = { '寅':'卯','午':'卯','戌':'卯','申':'戌','子':'戌','辰':'戌',
                    '巳':'戌','酉':'戌','丑':'戌','亥':'戌','卯':'戌','未':'戌' }[yearBranch];
  addAux(BRANCHES[mod(BRANCHES.indexOf(huoStart) + hourBranch, 12)], '火星');
  addAux(BRANCHES[mod(BRANCHES.indexOf(lingStart) + hourBranch, 12)], '鈴星');
  // 四化（生年）
  var table = sihuaTable(input.school || 'tongxing');
  var sihua = {};
  table[yearStem].forEach(function (star, i) { sihua[star] = SIHUA_NAMES[i]; });
  // 來因宮（欽天門／河洛）：宮干與年干相同之宮
  var laiyinBranch = null;
  for (var b = 0; b < 12; b++) {
    if (STEMS[palaceStem(STEMS.indexOf(yearStem), b)] === yearStem) laiyinBranch = b;
  }
  // 大限
  var yangYear = STEMS.indexOf(yearStem) % 2 === 0;
  var forward = (yangYear && input.gender === 'male') || (!yangYear && input.gender === 'female');
  var daxian = [];
  for (var k = 0; k < 12; k++) {
    var br = mod(mingBranch + (forward ? k : -k), 12);
    daxian.push({ branch: BRANCHES[br], palace: palaceByBranch[br],
      ageFrom: bureau + k*10, ageTo: bureau + k*10 + 9 });
  }
  var nowY = new Date().getFullYear();
  var liunianBranch = BRANCHES[mod(nowY - 4, 12)];
  var liunianStem = STEMS[mod(nowY - 4, 10)];
  var palaces = [];
  for (var bb = 0; bb < 12; bb++) {
    palaces.push({
      branch: BRANCHES[bb], branchIdx: bb, name: palaceByBranch[bb],
      stem: STEMS[palaceStem(STEMS.indexOf(yearStem), bb)],
      main: mainStars[bb] || [], aux: aux[bb] || [],
      isMing: bb === mingBranch, isShen: bb === shenBranch,
      isLaiyin: bb === laiyinBranch
    });
  }
  return {
    lunar: lunar, yearStem: yearStem, yearBranch: yearBranch,
    mingBranch: BRANCHES[mingBranch], shenBranch: BRANCHES[shenBranch],
    shenPalace: palaceByBranch[shenBranch],
    bureauEl: bureauEl, bureau: bureau,
    mingzhu: MINGZHU[BRANCHES[mingBranch]], shenzhu: SHENZHU[yearBranch],
    palaces: palaces, sihua: sihua, school: input.school || 'tongxing',
    daxian: daxian, daxianForward: forward,
    liunian: { year: nowY, stem: liunianStem, branch: liunianBranch,
      palace: palaceByBranch[BRANCHES.indexOf(liunianBranch)],
      sihua: table[liunianStem].map(function (s, i) { return s + SIHUA_NAMES[i]; }) },
    hourBranch: BRANCHES[hourBranch]
  };
}

/* ============ 星座（西洋 + 印度） ============ */
var PLANETS = [
  ['Sun','太陽'],['Moon','月亮'],['Mercury','水星'],['Venus','金星'],['Mars','火星'],
  ['Jupiter','木星'],['Saturn','土星'],['Uranus','天王星'],['Neptune','海王星']
];
function planetPositions(date) {
  var d = dayNumber(date), out = {};
  out.Sun = sunPosition(d).lon;
  var moon = moonPosition(d);
  out.Moon = moon.lon; out.Node = moon.node;
  ['Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune'].forEach(function (n) {
    out[n] = planetLongitude(n, d);
  });
  return out;
}
var ASPECTS = [[0,'合相',8],[60,'六分相',4],[90,'四分相',6],[120,'三分相',6],[180,'對分相',8]];
function computeAstro(input) {
  var hour = input.unknownHour ? 12 : input.hour, minute = input.unknownHour ? 0 : (input.minute||0);
  var date = new Date(Date.UTC(input.year, input.month-1, input.day, hour - 8, minute));
  var pos = planetPositions(date);
  var lat = (input.lat != null ? input.lat : 25.033), lon = (input.lon != null ? input.lon : 121.565);
  var am = ascendantMC(date, lat, lon);
  var ascSign = signOf(am.asc);
  var planets = PLANETS.map(function (p) {
    var l = pos[p[0]];
    return { key:p[0], name:p[1], lon:l, sign:signOf(l), deg:degInSign(l),
      houseWhole: mod(signOf(l) - ascSign, 12) + 1,
      houseEqual: Math.floor(rev(l - am.asc) / 30) + 1 };
  });
  var elCounts = { '火':0,'土':0,'風':0,'水':0 };
  planets.forEach(function (p) { elCounts[ZODIAC_EL[p.sign]]++; });
  var aspects = [];
  for (var i = 0; i < planets.length; i++) for (var j = i+1; j < planets.length; j++) {
    var diff = Math.abs(rev(planets[i].lon - planets[j].lon + 180) - 180);
    ASPECTS.forEach(function (a) {
      if (Math.abs(diff - a[0]) <= a[2]) {
        aspects.push({ a:planets[i].name, b:planets[j].name, type:a[1],
          orb: Math.abs(diff - a[0]).toFixed(1) });
      }
    });
  }
  // 印度占星（Lahiri 歲差近似）
  var ayanamsa = 23.85 + (input.year - 2000) * 0.01396;
  var sid = {};
  Object.keys(pos).forEach(function (k) { sid[k] = rev(pos[k] - ayanamsa); });
  var lagna = rev(am.asc - ayanamsa);
  var nakNames = ['Ashwini','Bharani','Krittika','Rohini','Mrigashira','Ardra','Punarvasu','Pushya',
    'Ashlesha','Magha','Purva Phalguni','Uttara Phalguni','Hasta','Chitra','Swati','Vishakha',
    'Anuradha','Jyeshtha','Mula','Purva Ashadha','Uttara Ashadha','Shravana','Dhanishta',
    'Shatabhisha','Purva Bhadrapada','Uttara Bhadrapada','Revati'];
  var nakIdx = Math.floor(sid.Moon / (360/27));
  var nakFrac = (sid.Moon % (360/27)) / (360/27);
  var dashaSeq = [['Ketu（計都）',7],['Venus（金星）',20],['Sun（太陽）',6],['Moon（月亮）',10],
    ['Mars（火星）',7],['Rahu（羅睺）',18],['Jupiter（木星）',16],['Saturn（土星）',19],['Mercury（水星）',17]];
  var dashaStart = nakIdx % 9;
  var dashas = [], cursor = input.year + (input.month-1)/12;
  var firstYears = dashaSeq[dashaStart][1] * (1 - nakFrac);
  dashas.push({ lord:dashaSeq[dashaStart][0], from:cursor, to:cursor + firstYears });
  cursor += firstYears;
  for (var k = 1; k < 9; k++) {
    var item = dashaSeq[(dashaStart + k) % 9];
    dashas.push({ lord:item[0], from:cursor, to:cursor + item[1] });
    cursor += item[1];
  }
  function navamsaSign(l) {
    var sign = signOf(l), part = Math.floor(degInSign(l) / (30/9));
    var start = [0,9,6,3][sign % 4]; // 火象自牡羊、土象自摩羯、風象自天秤、水象自巨蟹
    return mod(start + part, 12);
  }
  return {
    planets: planets, asc: am.asc, mc: am.mc, elCounts: elCounts, aspects: aspects,
    vedic: { ayanamsa: ayanamsa, lagna: lagna, sidereal: sid,
      moonNakshatra: nakNames[nakIdx], moonNakIdx: nakIdx, dashas: dashas,
      navamsa: { lagna: navamsaSign(lagna), moon: navamsaSign(sid.Moon), sun: navamsaSign(sid.Sun) } }
  };
}

/* ============ 稱骨論命 ============ */
/* 年干支骨重（錢），index 0=甲子。此表各版本略有出入，見 README。 */
var BONE_YEAR = [12,9,6,7,12,5,9,8,7,8, 15,9,16,8,8,19,12,6,8,7,
  5,15,6,16,15,7,9,12,10,7, 15,6,5,14,14,6,7,7,9,12,
  8,7,13,5,14,5,14,17,5,7, 12,8,8,6,19,6,8,16,10,7];
var BONE_MONTH = [6,7,18,9,5,16,9,15,18,8,9,5];       // 正月至臘月
var BONE_DAY = [5,10,8,15,16,15,8,16,8,16,9,17,8,17,10,8,9,18,5,15,10,9,8,9,15,18,7,8,16,6];
var BONE_HOUR = [16,6,7,10,9,16,10,8,8,9,6,6];          // 子至亥
function computeChengGu(input) {
  var lunar = solarToLunar(input.year, input.month, input.day);
  if (!lunar) return null;
  var yearIdx = mod(lunar.year - 4, 60);
  var hourBranch = input.unknownHour ? null : mod(Math.floor(((input.hour||0)+1)/2), 12);
  var parts = {
    year: { label:'年（' + gz(yearIdx) + '）', qian: BONE_YEAR[yearIdx] },
    month: { label:'月（' + (lunar.leap?'閏':'') + LUNAR_MONTH_NAMES[lunar.month-1] + '）', qian: BONE_MONTH[lunar.month-1] },
    day: { label:'日（' + lunar.day + ' 日）', qian: BONE_DAY[lunar.day-1] },
    hour: hourBranch == null ? null
      : { label:'時（' + BRANCHES[hourBranch] + '時）', qian: BONE_HOUR[hourBranch] }
  };
  var total = parts.year.qian + parts.month.qian + parts.day.qian + (parts.hour ? parts.hour.qian : 0);
  return { lunar:lunar, parts:parts, totalQian:total,
    liang: Math.floor(total/10), qian: total % 10, unknownHour: !!input.unknownHour };
}
function chengGuReading(totalQian) {
  // 現代白話詮釋（依骨重區間），不使用宿命化措辭
  if (totalQian < 30) return '骨重偏輕。傳統說法認為這類組合起步資源較少、需要靠自己累積；用現代話說，就是適合把技能與人脈當成本金，穩紮穩打、避免高槓桿冒進，後段的複利效果往往比起步的速度更重要。';
  if (totalQian < 40) return '骨重中下。傳統認為屬於「先難後易」的節奏；現代詮釋是：早期試錯成本高，但經驗值累積後判斷力明顯提升，適合專精一條賽道長期經營，中年後逐步掌握主導權。';
  if (totalQian < 50) return '骨重中等。傳統視為平穩中帶機會；現代詮釋是：資源與挑戰大致平衡，關鍵在選擇——選對產業與合作夥伴，成果會放大；分散太多方向反而稀釋優勢。';
  if (totalQian < 60) return '骨重中上。傳統認為貴人與機會較多；現代詮釋是：容易被看見、被託付責任，適合承擔專案主導或管理角色，同時要留意把機會轉化為制度與資產，而不只是忙碌。';
  return '骨重偏重。傳統視為承載力強的組合；現代詮釋是：適合處理規模大、週期長的事務，抗壓與整合能力是核心資產，記得把健康與家庭時間也排進長期規劃，避免只衝刺不保養。';
}

/* ============ 七政四餘（近似） ============ */
var SIGN_RULER = ['火星','金星','水星','月亮','太陽','水星','金星','火星','木星','土星','土星','木星'];
function computeQiZheng(input) {
  var hour = input.unknownHour ? 12 : input.hour, minute = input.unknownHour ? 0 : (input.minute||0);
  var date = new Date(Date.UTC(input.year, input.month-1, input.day, hour - 8, minute));
  var d = dayNumber(date);
  var pos = planetPositions(date);
  var moon = moonPosition(d);
  var lat = (input.lat != null ? input.lat : 25.033), lon = (input.lon != null ? input.lon : 121.565);
  var am = ascendantMC(date, lat, lon);
  // 紫氣：以約 28 年週期均速近似（各家起算點不同，僅供參考）
  var ziqi = rev(120 + d * 360 / (28 * 365.25));
  var bodies = [
    ['太陽', pos.Sun],['月亮', pos.Moon],['水星', pos.Mercury],['金星', pos.Venus],
    ['火星', pos.Mars],['木星', pos.Jupiter],['土星', pos.Saturn],
    ['羅睺', moon.node],['計都', rev(moon.node + 180)],
    ['月孛', moon.apogee],['紫氣', ziqi]
  ].map(function (b) {
    return { name:b[0], lon:b[1], sign:signOf(b[1]), deg:degInSign(b[1]),
      house: mod(signOf(b[1]) - signOf(am.asc), 12) + 1 };
  });
  var mingSign = signOf(am.asc);
  var mingzhu = SIGN_RULER[mingSign];
  var shenzhu = SIGN_RULER[signOf(pos.Moon)];
  var duzhu = SIGN_RULER[signOf(pos.Sun)];
  var rulerEl = { '太陽':'火','月亮':'水','水星':'水','金星':'金','火星':'火','木星':'木','土星':'土' };
  var myEl = rulerEl[mingzhu];
  var en = Object.keys(rulerEl).filter(function(k){ return GEN[rulerEl[k]] === myEl; });
  var yong = Object.keys(rulerEl).filter(function(k){ return rulerEl[k] === myEl; });
  var chou = Object.keys(rulerEl).filter(function(k){ return CTRL[rulerEl[k]] === myEl; });
  var nan = Object.keys(rulerEl).filter(function(k){ return CTRL[myEl] === rulerEl[k]; });
  return { bodies:bodies, mingSign:mingSign, asc:am.asc,
    sanzhu:{ mingzhu:mingzhu, shenzhu:shenzhu, duzhu:duzhu },
    enYongChouNan:{ en:en, yong:yong, chou:chou, nan:nan } };
}

/* ============ 生命靈數 ============ */
function digitSum(n) { return String(n).split('').reduce(function(a,c){ return a + Number(c); }, 0); }
function reduceNum(n, keepMaster) {
  while (n > 9 && !(keepMaster && (n === 11 || n === 22 || n === 33))) n = digitSum(n);
  return n;
}
function computeNumerology(input) {
  var digits = ('' + input.year + pad(input.month) + pad(input.day)).split('').map(Number);
  var lifeRaw = digits.reduce(function(a,b){ return a+b; }, 0);
  var grid = {};
  for (var i = 1; i <= 9; i++) grid[i] = 0;
  digits.forEach(function (dg) { if (dg > 0) grid[dg]++; });
  var nowY = new Date().getFullYear();
  var personalYear = reduceNum(digitSum(nowY) + digitSum(input.month) + digitSum(input.day), false);
  var nameNumber = null;
  if (input.englishName) {
    var letters = input.englishName.toUpperCase().replace(/[^A-Z]/g, '');
    if (letters) {
      var sum = letters.split('').reduce(function (a, c) {
        return a + ((c.charCodeAt(0) - 65) % 9) + 1;
      }, 0);
      nameNumber = { raw: sum, reduced: reduceNum(sum, true) };
    }
  }
  return { lifePath: reduceNum(lifeRaw, true), lifeRaw: lifeRaw, grid: grid,
    personalYear: personalYear, personalYearFor: nowY, nameNumber: nameNumber };
}
var LIFE_PATH_TEXT = {
  1:'開創者：獨立、主導、適合自己定義規則。課題是學會與人協作而不失去方向感。',
  2:'協調者：敏感、重關係、擅長外交與傾聽。課題是建立界線，避免把他人的情緒全攬在自己身上。',
  3:'表達者：創意與溝通是核心資產。課題是把靈感落地成作品，避免三分鐘熱度。',
  4:'建造者：務實、有系統、耐力強。課題是保留彈性，計畫之外也給機會留門。',
  5:'探索者：愛自由與變化、適應力強。課題是承諾與收尾，讓自由有地基。',
  6:'照顧者：重責任與家庭、審美佳。課題是先照顧自己，再照顧別人。',
  7:'思考者：分析、研究、內省。課題是把洞見分享出來，與世界保持連結。',
  8:'成就者：目標導向、擅長資源整合。課題是平衡成就與生活品質。',
  9:'完成者：理想主義、同理心強。課題是放下完美主義，允許事情以自己的節奏完成。',
  11:'直覺型引導者（大師數 11）：感受力敏銳，適合啟發他人；課題是穩定自己的能量。',
  22:'實踐型建造者（大師數 22）：能把宏大願景做成制度；課題是分段推進、照顧體力。',
  33:'療癒型教師（大師數 33）：以服務與教學為核心；課題是界線與自我滋養。'
};

/* ============ 人類圖（近似） ============ */
var HD_GATE_ORDER = [41,19,13,49,30,55,37,63,22,36,25,17,21,51,42,3,27,24,2,23,8,20,16,35,
  45,12,15,52,39,53,62,56,31,33,7,4,29,59,40,64,47,6,46,18,48,57,32,50,28,44,1,43,14,34,
  9,5,26,11,10,58,38,54,61,60]; // 自水瓶座 2° 起，每閘門 5.625°
var HD_CENTERS = {
  '頭頂中心':[64,61,63], '邏輯中心':[47,24,4,17,43,11],
  '喉嚨中心':[62,23,56,35,12,45,33,8,31,20,16],
  'G中心':[1,13,25,46,2,15,10,7], '意志力中心':[21,40,26,51],
  '薦骨中心':[5,14,29,59,9,3,42,27,34],
  '直覺中心':[48,57,44,50,32,28,18], '情緒中心':[36,22,37,6,49,55,30],
  '根部中心':[53,60,52,19,39,41,58,38,54]
};
var HD_CHANNELS = [[1,8],[2,14],[3,60],[4,63],[5,15],[6,59],[7,31],[9,52],[10,20],[10,34],
  [10,57],[11,56],[12,22],[13,33],[16,48],[17,62],[18,58],[19,49],[20,34],[20,57],[21,45],
  [23,43],[24,61],[25,51],[26,44],[27,50],[28,38],[29,46],[30,41],[32,54],[34,57],[35,36],
  [37,40],[39,55],[42,53],[47,64]];
function hdGateLine(lon) {
  var rel = rev(lon - 302); // 水瓶座 2° = 302°
  var idx = Math.floor(rel / 5.625);
  var line = Math.floor((rel % 5.625) / (5.625/6)) + 1;
  return { gate: HD_GATE_ORDER[idx], line: line };
}
function hdActivations(date) {
  var d = dayNumber(date), pos = planetPositions(date), moon = moonPosition(d);
  var bodies = [['太陽',pos.Sun],['地球',rev(pos.Sun+180)],['月亮',pos.Moon],
    ['北交點',moon.node],['南交點',rev(moon.node+180)],
    ['水星',pos.Mercury],['金星',pos.Venus],['火星',pos.Mars],
    ['木星',pos.Jupiter],['土星',pos.Saturn],['天王星',pos.Uranus],['海王星',pos.Neptune]];
  return bodies.map(function (b) {
    var gl = hdGateLine(b[1]);
    return { body:b[0], gate:gl.gate, line:gl.line, lon:b[1] };
  });
}
function computeHumanDesign(input) {
  var hour = input.unknownHour ? 12 : input.hour, minute = input.unknownHour ? 0 : (input.minute||0);
  var birth = new Date(Date.UTC(input.year, input.month-1, input.day, hour - 8, minute));
  var design = new Date(birth.getTime() - 88 * 86400000); // 設計面約出生前 88 天（近似）
  var personality = hdActivations(birth), designActs = hdActivations(design);
  var activeGates = {};
  personality.concat(designActs).forEach(function (a) { activeGates[a.gate] = true; });
  var channels = HD_CHANNELS.filter(function (c) { return activeGates[c[0]] && activeGates[c[1]]; });
  var gateCenter = {};
  Object.keys(HD_CENTERS).forEach(function (center) {
    HD_CENTERS[center].forEach(function (g) { gateCenter[g] = center; });
  });
  var defined = {};
  channels.forEach(function (c) { defined[gateCenter[c[0]]] = true; defined[gateCenter[c[1]]] = true; });
  var sacral = !!defined['薦骨中心'];
  var motorToThroat = channels.some(function (c) {
    var centers = [gateCenter[c[0]], gateCenter[c[1]]];
    return centers.indexOf('喉嚨中心') >= 0 &&
      centers.some(function (x) { return ['薦骨中心','情緒中心','意志力中心','根部中心'].indexOf(x) >= 0; });
  });
  var definedCount = Object.keys(defined).length;
  var type, strategy;
  if (definedCount === 0) { type = '反映者 Reflector'; strategy = '等待一個月亮週期再做重大決定'; }
  else if (sacral && motorToThroat) { type = '顯示生產者 Manifesting Generator'; strategy = '等待回應後告知，再行動'; }
  else if (sacral) { type = '生產者 Generator'; strategy = '等待回應，不要主動發起'; }
  else if (motorToThroat) { type = '顯示者 Manifestor'; strategy = '行動前先告知受影響的人'; }
  else { type = '投射者 Projector'; strategy = '等待被看見與邀請'; }
  var authority;
  if (defined['情緒中心']) authority = '情緒權威（等情緒波走完再決定）';
  else if (sacral) authority = '薦骨權威（當下的身體回應）';
  else if (defined['直覺中心']) authority = '直覺權威（當下的直覺訊號）';
  else if (defined['意志力中心']) authority = '意志力權威（依自己的意願）';
  else if (defined['G中心']) authority = '自我投射權威（說出來聽自己的聲音）';
  else if (definedCount > 0) authority = '心智權威（與信任的人討論後決定）';
  else authority = '月亮權威（等一個月亮週期）';
  var profile = personality[0].line + '/' + designActs[0].line;
  return { personality:personality, design:designActs, channels:channels,
    definedCenters:Object.keys(defined), type:type, strategy:strategy,
    authority:authority, profile:profile };
}

/* ============ 去宿命化範本解讀 ============ */
function fiveDimension(systemName, facts, angles, basis) {
  // angles: {career, relation, finance, health, growth}；basis 同鍵，標明每段依據的實際盤面元素
  basis = basis || {};
  function line(label, text, key) {
    return label + text + (basis[key] ? '\n　依據：' + basis[key] : '');
  }
  return '【' + systemName + '解讀】\n' +
    '盤面重點：' + facts + '\n' +
    '先說前提：命盤像出廠設定與天氣預報，指出的是傾向與節奏，不是判決；同樣的設定，活法不同，結果就不同。\n\n' +
    line('一、事業：', angles.career, 'career') + '\n' +
    line('二、關係：', angles.relation, 'relation') + '\n' +
    line('三、財務：', angles.finance, 'finance') + '\n' +
    line('四、健康節奏：', angles.health, 'health') + '\n' +
    line('五、成長課題：', angles.growth, 'growth');
}

/* ============ 真太陽時校正 ============ */
/* 均時差（分鐘，真太陽時 − 平太陽時）NOAA 近似公式 */
function equationOfTimeMinutes(year, month, day) {
  var start = Date.UTC(year, 0, 0);
  var dayOfYear = Math.round((Date.UTC(year, month - 1, day) - start) / 86400000);
  var B = 360 / 365 * (dayOfYear - 81) * RAD;
  return 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
}
/* 以台北標準經線 120°E 為基準：校正分鐘 = 4×(經度−120) + 均時差 */
function trueSolarCorrection(input) {
  if (!input || !input.useTrueSolar) return { enabled:false, applied:false };
  if (input.unknownHour) return { enabled:true, applied:false,
    warning:'時辰不詳，無法做真太陽時校正，已以中午近似排盤。' };
  if (input.lon == null || isNaN(Number(input.lon))) return { enabled:true, applied:false,
    warning:'已開啟真太陽時校正，但尚未填出生地經度；請先選預設城市或手動填經度，再重新排盤。' };
  var lon = Number(input.lon);
  var longitudeMinutes = 4 * (lon - 120);
  var eotMinutes = equationOfTimeMinutes(input.year, input.month, input.day);
  var total = longitudeMinutes + eotMinutes;
  var before = new Date(Date.UTC(input.year, input.month - 1, input.day, input.hour || 0, input.minute || 0));
  var after = new Date(before.getTime() + Math.round(total) * 60000);
  function fmt(dt) {
    return dt.getUTCFullYear() + '/' + pad(dt.getUTCMonth() + 1) + '/' + pad(dt.getUTCDate()) +
      ' ' + pad(dt.getUTCHours()) + ':' + pad(dt.getUTCMinutes());
  }
  return { enabled:true, applied:true, longitude:lon,
    longitudeMinutes:longitudeMinutes, eotMinutes:eotMinutes,
    correctionMinutes:Math.round(total), beforeText:fmt(before), afterText:fmt(after),
    corrected:{ year:after.getUTCFullYear(), month:after.getUTCMonth() + 1, day:after.getUTCDate(),
      hour:after.getUTCHours(), minute:after.getUTCMinutes() } };
}
function applyTrueSolar(input) {
  var info = trueSolarCorrection(input);
  if (!info.applied) return { input:input, info:info };
  var corrected = {};
  Object.keys(input).forEach(function (k) { corrected[k] = input[k]; });
  Object.keys(info.corrected).forEach(function (k) { corrected[k] = info.corrected[k]; });
  return { input:corrected, info:info };
}
function trueSolarHTML(info) {
  if (!info || !info.enabled) return '';
  if (!info.applied) return '<p class="warn">' + esc(info.warning || '') + '</p>';
  return '<p class="hint">真太陽時校正：鐘錶時間 ' + esc(info.beforeText) + ' → 真太陽時 ' +
    esc(info.afterText) + '（' + (info.correctionMinutes >= 0 ? '+' : '') + info.correctionMinutes +
    ' 分鐘；經度差 ' + (info.longitudeMinutes >= 0 ? '+' : '') + info.longitudeMinutes.toFixed(1) +
    ' 分，均時差 ' + (info.eotMinutes >= 0 ? '+' : '') + info.eotMinutes.toFixed(1) +
    ' 分），以下以校正後時間排盤。</p>';
}
function shiftInputHours(input, deltaHours) {
  var dt = new Date(Date.UTC(input.year, input.month - 1, input.day,
    (input.unknownHour ? 12 : input.hour) + deltaHours, input.unknownHour ? 0 : (input.minute || 0)));
  var out = {};
  Object.keys(input).forEach(function (k) { out[k] = input[k]; });
  out.year = dt.getUTCFullYear(); out.month = dt.getUTCMonth() + 1; out.day = dt.getUTCDate();
  out.hour = dt.getUTCHours(); out.minute = dt.getUTCMinutes(); out.unknownHour = false;
  return out;
}
function hourBranchName(hour) { return BRANCHES[mod(Math.floor((hour + 1) / 2), 12)] + '時'; }

/* ============ ICS 行事曆匯出 ============ */
function icsEscape(text) {
  return String(text == null ? '' : text).replace(/\\/g, '\\\\').replace(/;/g, '\\;')
    .replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function icsDate(y, m, d) { return '' + y + pad(m) + pad(d); }
function buildICS(events, calName) {
  var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//mingpan-open//ZH-TW//',
    'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsEscape(calName || '命盤流年流月')];
  (events || []).forEach(function (ev, i) {
    var end = new Date(Date.UTC(ev.year, ev.month - 1, ev.day) + 86400000);
    lines.push('BEGIN:VEVENT',
      'UID:' + (ev.uid || ('mingpan-' + i + '-' + icsDate(ev.year, ev.month, ev.day))) + '@mingpan-open',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + icsDate(ev.year, ev.month, ev.day),
      'DTEND;VALUE=DATE:' + icsDate(end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate()),
      'SUMMARY:' + icsEscape(ev.summary),
      'DESCRIPTION:' + icsEscape(ev.description || ''),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D',
      'DESCRIPTION:' + icsEscape('明天：' + ev.summary), 'END:VALARM', 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
function downloadICS(filename, events, calName) {
  var blob = new Blob([buildICS(events, calName)], { type:'text/calendar;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
/* 八字流年（立春約 2/4）與流月（節氣約略日期）事件 */
var SOLAR_TERM_APPROX = [ // [月, 日, 月支index, 名稱]
  [2,4,2,'立春'],[3,6,3,'驚蟄'],[4,5,4,'清明'],[5,6,5,'立夏'],[6,6,6,'芒種'],[7,7,7,'小暑'],
  [8,8,8,'立秋'],[9,8,9,'白露'],[10,8,10,'寒露'],[11,7,11,'立冬'],[12,7,0,'大雪'],[1,6,1,'小寒']
];
function baziFortuneEvents(input, r) {
  var events = [];
  r.liunian.forEach(function (l) {
    events.push({ uid:'bazi-liunian-' + l.year, year:l.year, month:2, day:4,
      summary:'八字流年 ' + l.year + ' ' + l.gz + '（' + tenGod(r.dayStem, stemOf(l.gz)) + '）',
      description:'日主' + r.dayStem + r.dayEl + '，流年天干為' + tenGod(r.dayStem, stemOf(l.gz)) +
        '。流年以立春（約 2 月 4 日）為界，此為約略日期；命盤是節奏提醒，不是判決。' });
  });
  var today = new Date(); today.setHours(0,0,0,0);
  var added = 0;
  for (var y = today.getFullYear(); added < 12 && y < today.getFullYear() + 3; y++) {
    SOLAR_TERM_APPROX.forEach(function (t) {
      if (added >= 12) return;
      var date = new Date(y, t[0] - 1, t[1]);
      if (date < today) return;
      var effYear = (t[0] === 1) ? y - 1 : y;
      var yearStemIdx = mod(effYear - 4, 10);
      var mStem = monthStem(yearStemIdx, t[2]);
      var mgz = STEMS[mStem] + BRANCHES[t[2]];
      events.push({ uid:'bazi-liuyue-' + y + '-' + t[0], year:y, month:t[0], day:t[1],
        summary:'八字流月 ' + mgz + '（' + t[3] + '起）',
        description:'日主' + r.dayStem + r.dayEl + '，流月天干為' + tenGod(r.dayStem, STEMS[mStem]) +
          '。節氣日期為約略值，交接時刻請以曆書為準。' });
      added++;
    });
  }
  return events;
}
/* 紫微流年（農曆新年）與流月（農曆每月初一）事件，流月命宮為簡化順行 */
function ziweiFortuneEvents(input, r) {
  var events = [];
  var nowY = new Date().getFullYear();
  var table = sihuaTable(r.school);
  for (var y = nowY; y < nowY + 10; y++) {
    var cny = lunarToSolar(y, 1, 1, false);
    if (!cny) continue;
    var stem = STEMS[mod(y - 4, 10)], branch = BRANCHES[mod(y - 4, 12)];
    var palace = r.palaces[mod(y - 4, 12)].name;
    events.push({ uid:'ziwei-liunian-' + y, year:cny.year, month:cny.month, day:cny.day,
      summary:'紫微流年 ' + y + ' ' + stem + branch + '（流年命宮在' + palace + '）',
      description:'流派：' + (SCHOOL_NAMES[r.school] || r.school) + '；流年四化：' +
        table[stem].map(function (s, i) { return s + SIHUA_NAMES[i]; }).join('、') +
        '。命盤是節奏提醒，不是判決。' });
  }
  var today = new Date(); today.setHours(0,0,0,0);
  var added = 0;
  for (var ly = nowY - 1; added < 12 && ly < nowY + 3; ly++) {
    for (var lm = 1; lm <= 12 && added < 12; lm++) {
      var first = lunarToSolar(ly, lm, 1, false);
      if (!first) continue;
      var date = new Date(first.year, first.month - 1, first.day);
      if (date < today) continue;
      var branchIdx = mod(ly - 4 + (lm - 1), 12);
      events.push({ uid:'ziwei-liuyue-' + ly + '-' + lm, year:first.year, month:first.month, day:first.day,
        summary:'紫微流月 ' + ly + ' 年' + LUNAR_MONTH_NAMES[lm - 1] + '（流月命宮約在' + r.palaces[branchIdx].name + '）',
        description:'流月命宮以流年命宮起正月順行簡化推算，僅供節奏參考。' });
      added++;
    }
  }
  return events;
}

/* ============ 驗證記錄統計 ============ */
var VERIFY_TAGS = ['應驗','部分應驗','未應驗'];
var VERIFY_CATEGORIES = ['事業','關係','財務','健康','其他'];
function verificationStats(records) {
  function bucket() { return { total:0, hit:0, partial:0, miss:0 }; }
  function add(map, key, tag) {
    var b = map[key] = map[key] || bucket();
    b.total++;
    if (tag === '應驗') b.hit++; else if (tag === '部分應驗') b.partial++; else b.miss++;
  }
  var bySchool = {}, byCategory = {}, overall = bucket();
  (records || []).forEach(function (rec) {
    (rec.verifyLog || []).forEach(function (v) {
      if (VERIFY_TAGS.indexOf(v.tag) < 0) return;
      add(bySchool, v.school || rec.school || '未註明流派', v.tag);
      add(byCategory, v.category || '未分類', v.tag);
      overall.total++;
      if (v.tag === '應驗') overall.hit++;
      else if (v.tag === '部分應驗') overall.partial++;
      else overall.miss++;
    });
  });
  function rate(b) { return b.total ? Math.round((b.hit + b.partial * 0.5) / b.total * 100) : null; }
  return { bySchool:bySchool, byCategory:byCategory, overall:overall, rate:rate };
}
function normalizeStore() {
  store.profiles.forEach(function (p) { if (p.useTrueSolar == null) p.useTrueSolar = false; });
  Object.keys(store.records || {}).forEach(function (sys) {
    (store.records[sys] || []).forEach(function (rec) {
      (rec.verifyLog || []).forEach(function (v) {
        if (v.tag == null) v.tag = '';
        if (v.category == null) v.category = '';
        if (v.school == null) v.school = rec.school || '';
      });
    });
  });
}
var EL_ANGLE = {
  '木':'成長與擴張的動能強，適合學習新技能、經營長期計畫；留意不要同時開太多戰線',
  '火':'表達與行動力突出，適合站到台前推動事情；留意節奏過快時先降溫再決策',
  '土':'穩定與承載力是資產，適合建立制度、累積信用；留意不要把所有責任都攬在身上',
  '金':'判斷與收斂能力佳，適合做取捨、訂標準；留意表達時多留一點溫度',
  '水':'思考與適應力強，適合研究、溝通與跨界整合；留意避免想太多而遲遲不啟動'
};

/* ============ 本機儲存 ============ */
var STORE_KEY = 'mingpan-open-v1';
var store = { profiles: [], records: {}, analyses: [], settings: { endpoint:'', model:'' } };
function loadStore() {
  try {
    var raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        store.profiles = Array.isArray(parsed.profiles) ? parsed.profiles : [];
        store.records = parsed.records && typeof parsed.records === 'object' ? parsed.records : {};
        store.analyses = Array.isArray(parsed.analyses) ? parsed.analyses : [];
        store.settings = parsed.settings || store.settings;
        normalizeStore();
      }
    }
  } catch (e) { /* localStorage 不可用時以記憶體運作 */ }
}
function saveStore() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
}
function addRecord(system, title, summary, detail) {
  var list = store.records[system] = store.records[system] || [];
  var rec = { id: uid(), title: title, summary: summary, detail: detail || '',
    note: '', createdAt: new Date().toISOString() };
  if (system === 'bazi' || system === 'ziwei') {
    extra += '<label>真太陽時校正<select data-field="useTrueSolar">' +
      '<option value=""' + (!draft.useTrueSolar?' selected':'') + '>關閉（用鐘錶時間）</option>' +
      '<option value="1"' + (draft.useTrueSolar?' selected':'') + '>開啟（依經度＋均時差）</option></select></label>';
  }
  if (system === 'ziwei') { rec.myComment = ''; rec.verifyLog = []; rec.bookSource = ''; }
  list.unshift(rec);
  if (list.length > 200) list.length = 200;
  saveStore();
  return rec;
}

/* ============ UI 狀態 ============ */
var state = {
  tab: 'bazi',
  drafts: {},        // 每個系統的表單草稿，切換頁籤保留
  results: {},       // 每個系統最近一次排盤結果 HTML 與解讀
  profileFilter: { keyword:'', completeness:'all', duplicatesOnly:false, sort:'created' },
  compare: { singleId:'', aId:'', bId:'', relation:'伴侶', timelineYears:10 }
};
var hasDOM = typeof document !== 'undefined';
function $(sel, root) { return (root || document).querySelector(sel); }
function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

function defaultDraft() {
  return { profileId:'', name:'', gender:'male', calendar:'solar',
    year:'', month:'', day:'', hour:'12', minute:'0', unknownHour:false,
    ziDayChange:'23', school:'tongxing', place:'', lat:'', lon:'', englishName:'', useTrueSolar:false };
}
function draftOf(system) {
  if (!state.drafts[system]) state.drafts[system] = defaultDraft();
  return state.drafts[system];
}
function profileLabel(p) {
  return (p.name || '未命名') + '（' + p.year + '/' + pad(p.month) + '/' + pad(p.day) +
    (p.unknownHour ? ' 時辰不詳' : ' ' + pad(p.hour) + ':' + pad(p.minute || 0)) + '）';
}
function applyProfileToDraft(draft, p) {
  draft.profileId = p.id; draft.name = p.name || ''; draft.gender = p.gender || 'male';
  draft.calendar = 'solar'; draft.year = p.year; draft.month = p.month; draft.day = p.day;
  draft.hour = p.hour != null ? p.hour : 12; draft.minute = p.minute || 0;
  draft.unknownHour = !!p.unknownHour; draft.place = p.place || '';
  draft.lat = p.lat != null ? p.lat : ''; draft.lon = p.lon != null ? p.lon : '';
  draft.englishName = p.englishName || ''; draft.useTrueSolar = !!p.useTrueSolar;
}
/* 表單草稿 → 計算輸入；回傳 {input} 或 {error} */
function draftToInput(draft) {
  var y = parseInt(draft.year, 10), m = parseInt(draft.month, 10), d = parseInt(draft.day, 10);
  if (!y || !m || !d) return { error:'請填完整的出生年、月、日。' };
  if (m < 1 || m > 12 || d < 1 || d > 31) return { error:'月須為 1–12，日須為 1–31。' };
  var solar;
  if (draft.calendar === 'lunar') {
    solar = lunarToSolar(y, m, d, draft.leapMonth);
    if (!solar) return { error:'這個農曆日期不存在（可能是該年沒有這個閏月，或該月只有 29 天），請檢查。' };
  } else {
    var check = new Date(Date.UTC(y, m-1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m-1 || check.getUTCDate() !== d) {
      return { error:'這個西曆日期不存在（例如 2 月 30 日），請檢查。' };
    }
    solar = { year:y, month:m, day:d };
  }
  var hour = parseInt(draft.hour, 10), minute = parseInt(draft.minute, 10) || 0;
  if (!draft.unknownHour && (isNaN(hour) || hour < 0 || hour > 23)) return { error:'時須為 0–23。' };
  if (minute < 0 || minute > 59) return { error:'分須為 0–59。' };
  return { input: {
    year:solar.year, month:solar.month, day:solar.day,
    hour: draft.unknownHour ? 12 : hour, minute: minute,
    unknownHour: !!draft.unknownHour, gender: draft.gender || 'male',
    ziDayChange: draft.ziDayChange || '23', school: draft.school || 'tongxing',
    place: draft.place || '',
    lat: draft.lat === '' || draft.lat == null ? null : Number(draft.lat),
    lon: draft.lon === '' || draft.lon == null ? null : Number(draft.lon),
    englishName: draft.englishName || '', name: draft.name || '', useTrueSolar: !!draft.useTrueSolar
  }};
}
function birthFormHTML(system, opts) {
  opts = opts || {};
  var draft = draftOf(system);
  var profileOptions = '<option value="">— 手動輸入 —</option>' + store.profiles.map(function (p) {
    return '<option value="' + esc(p.id) + '"' + (draft.profileId === p.id ? ' selected' : '') + '>' +
      esc(profileLabel(p)) + '</option>';
  }).join('');
  var cityOptions = '<option value="">選擇預設城市帶入座標</option>' + CITIES.map(function (c) {
    return '<option value="' + esc(c[0]) + '">' + esc(c[0]) + '</option>';
  }).join('');
  var extra = '';
  if (system === 'bazi') {
    extra = '<label>子時換日<select data-field="ziDayChange">' +
      '<option value="23"' + (draft.ziDayChange==='23'?' selected':'') + '>23:00 換日（晚子時屬次日）</option>' +
      '<option value="00"' + (draft.ziDayChange==='00'?' selected':'') + '>00:00 換日</option></select></label>';
  }
  if (system === 'ziwei') {
    extra += '<label>流派<select data-field="school">' +
      [['tongxing','通行版（三合派）'],['feixing','飛星派（庚干天府化科）'],
       ['zhongzhou','中州派（庚干太陰化科）'],['qintian','欽天門・河洛（來因宮標示）']]
      .map(function (s) {
        return '<option value="' + s[0] + '"' + (draft.school===s[0]?' selected':'') + '>' + s[1] + '</option>';
      }).join('') + '</select></label>';
  }
  return '<div class="card"><h2>出生資料</h2>' +
    '<div class="grid grid-3">' +
    '<label>讀取已儲存資料<select data-field="profileId">' + profileOptions + '</select></label>' +
    '<label>姓名／標籤<input data-field="name" value="' + esc(draft.name) + '" placeholder="例如：自己"></label>' +
    '<label>性別<select data-field="gender">' +
      '<option value="male"' + (draft.gender==='male'?' selected':'') + '>男</option>' +
      '<option value="female"' + (draft.gender==='female'?' selected':'') + '>女</option></select></label>' +
    '<label>曆別<select data-field="calendar">' +
      '<option value="solar"' + (draft.calendar==='solar'?' selected':'') + '>西曆（國曆）</option>' +
      '<option value="lunar"' + (draft.calendar==='lunar'?' selected':'') + '>農曆</option></select></label>' +
    '<label>年<input data-field="year" type="number" inputmode="numeric" value="' + esc(draft.year) + '" placeholder="1990"></label>' +
    '<label>月<input data-field="month" type="number" inputmode="numeric" min="1" max="12" value="' + esc(draft.month) + '"></label>' +
    '<label>日<input data-field="day" type="number" inputmode="numeric" min="1" max="31" value="' + esc(draft.day) + '"></label>' +
    '<label>時（0–23）<input data-field="hour" type="number" inputmode="numeric" min="0" max="23" value="' + esc(draft.hour) + '"></label>' +
    '<label>分<input data-field="minute" type="number" inputmode="numeric" min="0" max="59" value="' + esc(draft.minute) + '"></label>' +
    '<label>時辰不詳<select data-field="unknownHour">' +
      '<option value=""' + (!draft.unknownHour?' selected':'') + '>知道時辰</option>' +
      '<option value="1"' + (draft.unknownHour?' selected':'') + '>時辰不詳（以中午近似）</option></select></label>' +
    (opts.place ? '<label>出生地（預設城市）<select data-field="city">' + cityOptions + '</select></label>' +
      '<label>出生地名稱<input data-field="place" value="' + esc(draft.place) + '"></label>' +
      '<label>緯度<input data-field="lat" type="number" step="any" value="' + esc(draft.lat) + '" placeholder="25.033"></label>' +
      '<label>經度<input data-field="lon" type="number" step="any" value="' + esc(draft.lon) + '" placeholder="121.565"></label>' : '') +
    (opts.englishName ? '<label>英文名（選填）<input data-field="englishName" value="' + esc(draft.englishName) + '" placeholder="Alex Lin"></label>' : '') +
    extra +
    '</div>' +
    '<div class="row" style="margin-top:12px">' +
    '<button type="button" class="btn btn-primary" data-action="compute">排盤</button>' +
    '<button type="button" class="btn" data-action="save-profile">存為共用出生資料</button>' +
    '<span class="hint">資料只存在這台裝置的瀏覽器。時辰不詳時，時柱／命宮／上升點僅供參考。</span>' +
    '</div><p class="warn" data-role="form-error"></p></div>';
}
function bindBirthForm(system, onCompute) {
  var panel = $('#panel'), draft = draftOf(system);
  $all('[data-field]', panel).forEach(function (el) {
    el.addEventListener('change', function () {
      var field = el.getAttribute('data-field');
      if (field === 'profileId') {
        var p = store.profiles.filter(function (x) { return x.id === el.value; })[0];
        if (p) { applyProfileToDraft(draft, p); renderPanel(); }
        else draft.profileId = '';
        return;
      }
      if (field === 'city') {
        var city = CITIES.filter(function (c) { return c[0] === el.value; })[0];
        if (city) { draft.place = city[0]; draft.lat = city[1]; draft.lon = city[2]; renderPanel(); }
        return;
      }
      draft[field] = (field === 'unknownHour' || field === 'useTrueSolar') ? !!el.value : el.value;
    });
    el.addEventListener('input', function () {
      var field = el.getAttribute('data-field');
      if (field !== 'profileId' && field !== 'city') draft[field] = el.value;
    });
  });
  var computeBtn = $('[data-action="compute"]', panel);
  if (computeBtn) computeBtn.addEventListener('click', function () {
    var parsed = draftToInput(draft);
    var errEl = $('[data-role="form-error"]', panel);
    if (parsed.error) { if (errEl) errEl.textContent = parsed.error; return; }
    if ((system === 'bazi' || system === 'ziwei') && parsed.input.useTrueSolar) {
      var applied = applyTrueSolar(parsed.input);
      if (!applied.info.applied && applied.info.warning && !parsed.input.unknownHour) {
        if (errEl) errEl.textContent = applied.info.warning;
        return;
      }
      if (errEl) errEl.textContent = '';
      onCompute(applied.input, applied.info);
      return;
    }
    if (errEl) errEl.textContent = '';
    onCompute(parsed.input, null);
  });
  var saveBtn = $('[data-action="save-profile"]', panel);
  if (saveBtn) saveBtn.addEventListener('click', function () {
    var parsed = draftToInput(draft);
    var errEl = $('[data-role="form-error"]', panel);
    if (parsed.error) { if (errEl) errEl.textContent = parsed.error; return; }
    var input = parsed.input;
    var profile = { id: uid(), name: input.name || '未命名', gender: input.gender,
      year: input.year, month: input.month, day: input.day,
      hour: input.hour, minute: input.minute, unknownHour: input.unknownHour,
      place: input.place, lat: input.lat, lon: input.lon,
      englishName: input.englishName, useTrueSolar: !!input.useTrueSolar, note: '', createdAt: new Date().toISOString() };
    store.profiles.unshift(profile); saveStore();
    draft.profileId = profile.id;
    renderPanel();
    alert('已存到「出生資料」（只存在這台裝置的瀏覽器）。');
  });
}
function interpCardHTML(system) {
  var r = state.results[system];
  if (!r || !r.interpretation) return '';
  return '<div class="card"><h2>解讀（範本・去宿命化）</h2>' +
    '<div class="interp" data-role="interp">' + esc(r.interpretation) + '</div>' +
    '<div class="row" style="margin-top:10px">' +
    '<button type="button" class="btn" data-action="copy-interp">複製解讀</button>' +
    '<button type="button" class="btn" data-action="ai-interp">用我的 AI 金鑰解盤</button>' +
    '<span class="hint">AI 解盤需先在右上角設定自己的 API；未設定時只用範本。</span></div>' +
    '<div class="interp" data-role="ai-result" style="display:none;margin-top:10px"></div></div>';
}
function bindInterpCard(system) {
  var panel = $('#panel');
  var copyBtn = $('[data-action="copy-interp"]', panel);
  if (copyBtn) copyBtn.addEventListener('click', function () {
    copyText(state.results[system].interpretation);
  });
  var aiBtn = $('[data-action="ai-interp"]', panel);
  if (aiBtn) aiBtn.addEventListener('click', function () { runAiInterpretation(system); });
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { alert('已複製。'); },
      function () { prompt('複製失敗，請手動複製：', text); });
  } else prompt('請手動複製：', text);
}
function verificationStatsHTML() {
  var stats = verificationStats(store.records.ziwei || []);
  function rows(map) {
    var keys = Object.keys(map);
    if (!keys.length) return '<tr><td colspan="5" class="hint">尚無已標記的驗證記錄</td></tr>';
    return keys.map(function (k) {
      var b = map[k];
      return '<tr><td>' + esc(k) + '</td><td>' + b.total + '</td><td>' + b.hit + '</td><td>' +
        b.partial + '</td><td>' + b.miss + '</td><td>' + stats.rate(b) + '%</td></tr>';
    }).join('');
  }
  return '<div class="card"><h2>驗證記錄統計</h2>' +
    '<p class="hint">命中率 =（應驗 + 部分應驗×0.5）÷ 已標記筆數。舊記錄可在下方補標籤與類別。</p>' +
    '<p>已標記 ' + stats.overall.total + ' 筆，整體命中率 ' +
    (stats.rate(stats.overall) == null ? '—' : stats.rate(stats.overall) + '%') + '</p>' +
    '<div class="table-wrap"><table><tr><th>流派</th><th>筆數</th><th>應驗</th><th>部分</th><th>未應驗</th><th>命中率</th></tr>' +
    rows(stats.bySchool) + '</table></div>' +
    '<div class="table-wrap"><table><tr><th>預測類別</th><th>筆數</th><th>應驗</th><th>部分</th><th>未應驗</th><th>命中率</th></tr>' +
    rows(stats.byCategory) + '</table></div></div>';
}
function recordsHTML(system) {
  var list = store.records[system] || [];
  if (!list.length) return '<div class="card"><h2>紀錄</h2><p class="hint">尚無紀錄。排盤後會自動存到這裡（只存在本機瀏覽器）。</p></div>';
  return '<div class="card"><h2>紀錄（' + list.length + '）</h2><div class="grid">' +
    list.map(function (rec) {
      var extra = '';
      if (system === 'ziwei') {
        extra = '<label>我的評論<textarea data-rec-field="myComment" data-id="' + rec.id + '">' + esc(rec.myComment || '') + '</textarea></label>' +
          '<label>書籍出處<input data-rec-field="bookSource" data-id="' + rec.id + '" value="' + esc(rec.bookSource || '') + '"></label>' +
          '<div><span class="hint">驗證記錄（附日期追加，不覆寫）：</span>' +
          (rec.verifyLog || []).map(function (v, vi) {
            return '<div class="verify-row"><span>' + esc(v.date) + '：' + esc(v.text) + '</span>' +
              (v.tag ? ' <span class="badge on">' + esc(v.tag) + '</span>' : ' <span class="badge">未標記</span>') +
              (v.category ? ' <span class="badge">' + esc(v.category) + '</span>' : '') +
              '<span class="row"><select data-verify-tag="' + rec.id + ':' + vi + '">' +
              '<option value="">標籤</option>' + VERIFY_TAGS.map(function (t) {
                return '<option' + (v.tag === t ? ' selected' : '') + '>' + t + '</option>';
              }).join('') + '</select>' +
              '<select data-verify-category="' + rec.id + ':' + vi + '">' +
              '<option value="">類別</option>' + VERIFY_CATEGORIES.map(function (t) {
                return '<option' + (v.category === t ? ' selected' : '') + '>' + t + '</option>';
              }).join('') + '</select>' +
              '<button type="button" class="btn btn-sm" data-action="tag-verify" data-id="' + rec.id +
              '" data-index="' + vi + '">儲存標籤</button></span></div>';
          }).join('') +
          '<div class="row"><input data-verify-input="' + rec.id + '" placeholder="新增一筆驗證記錄">' +
          '<select data-verify-new-tag="' + rec.id + '"><option value="">標籤（選填）</option>' +
          VERIFY_TAGS.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select>' +
          '<select data-verify-new-category="' + rec.id + '"><option value="">類別（選填）</option>' +
          VERIFY_CATEGORIES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select>' +
          '<button type="button" class="btn btn-sm" data-action="add-verify" data-id="' + rec.id + '">追加</button></div></div>';
      }
      return '<div class="record"><h4>' + esc(rec.title) + '</h4>' +
        '<div class="hint">' + esc(rec.createdAt.slice(0,10)) + ' · ' + esc(rec.summary) + '</div>' +
        '<label>標題<input data-rec-field="title" data-id="' + rec.id + '" value="' + esc(rec.title) + '"></label>' +
        '<label>備註<textarea data-rec-field="note" data-id="' + rec.id + '">' + esc(rec.note || '') + '</textarea></label>' +
        extra +
        '<div class="row"><button type="button" class="btn btn-sm" data-action="save-record" data-id="' + rec.id + '">儲存修改</button>' +
        '<button type="button" class="btn btn-sm btn-danger" data-action="delete-record" data-id="' + rec.id + '">刪除</button></div></div>';
    }).join('') + '</div></div>';
}
function bindRecords(system) {
  var panel = $('#panel');
  $all('[data-action="delete-record"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!confirm('確定刪除這筆紀錄？此動作無法復原。')) return;
      store.records[system] = (store.records[system] || []).filter(function (r) {
        return r.id !== btn.getAttribute('data-id');
      });
      saveStore(); renderPanel();
    });
  });
  $all('[data-action="save-record"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-id');
      var rec = (store.records[system] || []).filter(function (r) { return r.id === id; })[0];
      if (!rec) return;
      $all('[data-rec-field][data-id="' + id + '"]', panel).forEach(function (el) {
        rec[el.getAttribute('data-rec-field')] = el.value;
      });
      saveStore(); alert('已儲存。');
    });
  });
  $all('[data-action="add-verify"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-id');
      var input = $('[data-verify-input="' + id + '"]', panel);
      if (!input || !input.value.trim()) return;
      var rec = (store.records[system] || []).filter(function (r) { return r.id === id; })[0];
      if (!rec) return;
      rec.verifyLog = rec.verifyLog || [];
      var tagEl = $('[data-verify-new-tag="' + id + '"]', panel);
      var catEl = $('[data-verify-new-category="' + id + '"]', panel);
      rec.verifyLog.push({ date: new Date().toISOString().slice(0,10), text: input.value.trim(),
        tag: tagEl ? tagEl.value : '', category: catEl ? catEl.value : '',
        school: rec.school || '' });
      saveStore(); renderPanel();
    });
  });
  $all('[data-action="tag-verify"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-id'), vi = Number(btn.getAttribute('data-index'));
      var rec = (store.records[system] || []).filter(function (r) { return r.id === id; })[0];
      if (!rec || !rec.verifyLog || !rec.verifyLog[vi]) return;
      var tagEl = $('[data-verify-tag="' + id + ':' + vi + '"]', panel);
      var catEl = $('[data-verify-category="' + id + ':' + vi + '"]', panel);
      rec.verifyLog[vi].tag = tagEl ? tagEl.value : '';
      rec.verifyLog[vi].category = catEl ? catEl.value : '';
      if (!rec.verifyLog[vi].school) rec.verifyLog[vi].school = rec.school || '';
      saveStore(); renderPanel();
    });
  });
}

/* ============ 各系統畫面 ============ */
function resultHTML(system) {
  var r = state.results[system];
  return r && r.html ? r.html : '<div class="card"><p class="hint">填好出生資料後按「排盤」。</p></div>';
}
function setResult(system, html, interpretation, summary) {
  state.results[system] = { html: html, interpretation: interpretation, summary: summary };
  renderPanel();
}
function elSpan(ch, el) { return '<span class="el-' + el + '">' + esc(ch) + '</span>'; }

function baziAdjacentHTML(input, center) {
  var variants = [-2, 0, 2].map(function (delta) {
    var inp = shiftInputHours(input, delta);
    return { delta:delta, input:inp, r:computeBaZi(inp) };
  });
  var caps = ['年柱','月柱','日柱','時柱'];
  var changeNotes = caps.map(function (cap, i) {
    var vals = variants.map(function (v) { return v.r.pillars[i] || '？？'; });
    var same = vals[0] === vals[1] && vals[1] === vals[2];
    return cap + '：' + (same ? '不變（' + vals[1] + '）' : '會改變（' + vals.join('／') + '）');
  });
  var strengthSame = variants.every(function (v) { return v.r.strength === center.strength; });
  changeNotes.push('日主強弱：' + (strengthSame ? '不變（' + center.strength + '）'
    : '會改變（' + variants.map(function(v){ return v.r.strength; }).join('／') + '）'));
  return '<h3>出生時辰不確定對照（前／本／後時辰）</h3>' +
    (input.unknownHour ? '<p class="hint">時辰不詳，以下以午時為中心僅供參考；若有大概時段，請填入約略時間再對照。</p>' : '') +
    '<div class="table-wrap"><table><tr><th>時辰</th><th>四柱</th><th>日主</th><th>強弱</th><th>喜用傾向</th></tr>' +
    variants.map(function (v) {
      return '<tr' + (v.delta === 0 ? ' class="current-row"' : '') + '><td>' +
        (v.delta === 0 ? '本時辰 ' : (v.delta < 0 ? '前一時辰 ' : '後一時辰 ')) +
        hourBranchName(v.input.hour) + '（' + pad(v.input.hour) + ':' + pad(v.input.minute) + '）</td><td>' +
        v.r.pillars.map(function(x){ return x || '？？'; }).join(' ') + '</td><td>' +
        v.r.dayStem + v.r.dayEl + '</td><td>' + v.r.strength + '</td><td>' +
        (v.r.favorable.join('、') || '—') + '</td></tr>';
    }).join('') + '</table></div>' +
    '<p>' + changeNotes.map(esc).join('；') + '。</p>' +
    '<p class="hint">反推方法：若某個結論在三個時辰都不變，可靠度較高；只在單一時辰成立的結論，請對照人生實際事件再判斷時辰。</p>';
}
function baziZiDiffHTML(input, r) {
  var alt = {};
  Object.keys(input).forEach(function (k) { alt[k] = input[k]; });
  alt.ziDayChange = input.ziDayChange === '23' ? '00' : '23';
  var altR = computeBaZi(alt);
  var same = altR.pillars.join(' ') === r.pillars.join(' ');
  return '<h3>子時換日差異對照</h3><p>目前採 ' + (input.ziDayChange === '23' ? '23:00 換日' : '00:00 換日') +
    '：' + r.pillars.map(function(x){ return x || '？？'; }).join(' ') + '；改採 ' +
    (alt.ziDayChange === '23' ? '23:00 換日' : '00:00 換日') + '：' +
    altR.pillars.map(function(x){ return x || '？？'; }).join(' ') + '。' +
    (same ? '此出生時間不在 23:00–24:00，兩種規則結果不變。'
          : '兩種規則日柱／時柱會改變，解讀時請註明採用的規則。') + '</p>';
}
function ziweiAdjacentHTML(input, center) {
  function summary(r) {
    var ming = r.palaces.filter(function(x){ return x.isMing; })[0];
    var spouse = r.palaces.filter(function(x){ return x.name === '夫妻宮'; })[0];
    return { ming:r.mingBranch + '（' + (ming.main.join('、') || '空宮') + '）',
      shen:r.shenPalace, bureau:r.bureauEl + r.bureau + '局',
      spouse:spouse.main.join('、') || '空宮' };
  }
  var variants = [-2, 0, 2].map(function (delta) {
    var inp = shiftInputHours(input, delta);
    var r = computeZiWei(inp);
    return { delta:delta, input:inp, r:r, sum:r ? summary(r) : null };
  });
  if (variants.some(function(v){ return !v.r; })) return '';
  var fields = [['ming','命宮'],['shen','身宮'],['bureau','五行局'],['spouse','夫妻宮主星']];
  var notes = fields.map(function (f) {
    var vals = variants.map(function (v) { return v.sum[f[0]]; });
    var same = vals[0] === vals[1] && vals[1] === vals[2];
    return f[1] + '：' + (same ? '不變（' + vals[1] + '）' : '會改變（' + vals.join('／') + '）');
  });
  return '<h3>出生時辰不確定對照（前／本／後時辰）</h3>' +
    (input.unknownHour ? '<p class="hint">時辰不詳，以下以午時為中心僅供參考；若有大概時段，請填入約略時間再對照。</p>' : '') +
    '<div class="table-wrap"><table><tr><th>時辰</th><th>命宮</th><th>身宮</th><th>五行局</th><th>夫妻宮主星</th></tr>' +
    variants.map(function (v) {
      return '<tr' + (v.delta === 0 ? ' class="current-row"' : '') + '><td>' +
        (v.delta === 0 ? '本時辰 ' : (v.delta < 0 ? '前一時辰 ' : '後一時辰 ')) +
        hourBranchName(v.input.hour) + '</td><td>' + esc(v.sum.ming) + '</td><td>' + esc(v.sum.shen) +
        '</td><td>' + esc(v.sum.bureau) + '</td><td>' + esc(v.sum.spouse) + '</td></tr>';
    }).join('') + '</table></div><p>' + notes.map(esc).join('；') + '。</p>' +
    '<p class="hint">反推方法：三個時辰都不變的結論可靠度較高；會改變的宮位主題，請對照實際人生事件判斷時辰。</p>';
}
function ziweiSchoolDiffHTML(r) {
  var schools = [['tongxing','通行版'],['feixing','飛星派'],['zhongzhou','中州派'],['qintian','欽天門・河洛']];
  var rows = schools.map(function (sc) {
    var table = sihuaTable(sc[0]);
    var list = table[r.yearStem].map(function (star, i) { return star + SIHUA_NAMES[i]; });
    var current = Object.keys(r.sihua).map(function (star) { return star + r.sihua[star]; });
    var diff = list.filter(function (x) { return current.indexOf(x) < 0; });
    return '<tr' + (sc[0] === r.school ? ' class="current-row"' : '') + '><td>' + sc[1] +
      (sc[0] === r.school ? '（目前）' : '') + '</td><td>' + list.join('、') + '</td><td>' +
      (sc[0] === r.school ? '—' : (diff.length ? '與目前不同：' + diff.join('、') : '生年四化與目前相同')) +
      '</td></tr>';
  }).join('');
  var laiyin = r.palaces.filter(function(x){ return x.isLaiyin; })[0];
  return '<h3>流派差異對照（生年干 ' + r.yearStem + '）</h3>' +
    '<div class="table-wrap"><table><tr><th>流派</th><th>生年四化</th><th>差異</th></tr>' + rows + '</table></div>' +
    '<p class="hint">飛星派庚干天府化科；中州派庚干太陰化科（雜曜安法差異本版未全數實作）；' +
    '欽天門・河洛來因宮在本盤為' + (laiyin ? laiyin.name + '（' + laiyin.stem + laiyin.branch + '）' : '—') +
    '，自化判斷為簡化版。結論不同時，先看差異落在哪個宮位再判斷。</p>';
}
function renderBaZi() {
  $('#panel').innerHTML = birthFormHTML('bazi', { place:true }) + resultHTML('bazi') +
    interpCardHTML('bazi') + recordsHTML('bazi');
  bindBirthForm('bazi', function (input, solarInfo) {
    var r = computeBaZi(input);
    var caps = ['年柱','月柱','日柱','時柱'];
    var pillarsHTML = '<div class="pillars">' + r.pillars.map(function (p, i) {
      if (!p) return '<div class="pillar"><div class="cap">' + caps[i] + '</div><div class="gz">？</div><div class="hint">時辰不詳</div></div>';
      var s = stemOf(p), b = branchOf(p);
      return '<div class="pillar"><div class="cap">' + caps[i] + '</div>' +
        '<div class="god">' + (i === 2 ? '日主' : tenGod(r.dayStem, s)) + '</div>' +
        '<div class="gz">' + elSpan(s, STEM_EL[STEMS.indexOf(s)]) + elSpan(b, BRANCH_EL[BRANCHES.indexOf(b)]) + '</div>' +
        '<div class="hidden">藏干 ' + HIDDEN[b].join(' ') + '</div>' +
        '<div class="hidden">' + HIDDEN[b].map(function(h){ return tenGod(r.dayStem, h); }).join('・') + '</div></div>';
    }).join('') + '</div>';
    var total = ELEMENTS.reduce(function(a,e){ return a + r.counts[e]; }, 0);
    var bars = ELEMENTS.map(function (e) {
      var pct = total ? Math.round(r.counts[e] / total * 100) : 0;
      return '<div class="bar-row"><span class="el-' + e + '">' + e + '</span>' +
        '<span class="bar"><i style="width:' + pct + '%"></i></span><span>' + pct + '%</span></div>';
    }).join('');
    var html = '<div class="card"><h2>八字命盤</h2>' +
      '<p class="hint">西曆 ' + input.year + '/' + pad(input.month) + '/' + pad(input.day) +
      (input.unknownHour ? '（時辰不詳）' : ' ' + pad(input.hour) + ':' + pad(input.minute)) +
      ' · 農曆 ' + esc(lunarText(r.lunar)) + ' · 年柱以立春、月柱以節氣（太陽黃經近似）為界</p>' +
      trueSolarHTML(solarInfo) + pillarsHTML +
      '<h3>五行分布</h3>' + bars +
      '<h3>日主強弱與喜忌（簡化評分）</h3><p>日主 ' + esc(r.dayStem) + esc(r.dayEl) +
      '，判定<strong>' + r.strength + '</strong>（生扶 ' + r.support + ' 分／剋洩耗 ' + r.drain + ' 分）。' +
      '喜用傾向：' + (r.favorable.join('、') || '—') + '；忌神傾向：' + (r.unfavorable.join('、') || '—') + '。</p>' +
      '<p class="hint">' + esc(EL_ANGLE[r.dayEl]) + '。喜忌為簡化模型，格局與調候需人工綜合判斷。</p>' +
      '<h3>地支互動</h3><p>' + (r.interactions.length ? esc(r.interactions.join('、')) : '無明顯合沖害') + '</p>' +
      '<h3>大運（' + (r.dayunForward ? '順行' : '逆行') + '，約 ' + r.startAge + ' 歲起運）</h3>' +
      '<table><tr><th>大運</th><th>歲數</th><th>起年</th></tr>' +
      r.dayun.map(function (d) {
        return '<tr><td>' + d.gz + '（' + tenGod(r.dayStem, stemOf(d.gz)) + '）</td><td>' +
          d.ageFrom + '–' + d.ageTo + ' 歲</td><td>' + d.yearFrom + '</td></tr>';
      }).join('') + '</table>' +
      '<h3>流年</h3><p>' + r.liunian.map(function (l) { return l.year + ' ' + l.gz; }).join(' · ') + '</p>' +
      baziZiDiffHTML(input, r) + baziAdjacentHTML(input, r) +
      '<div class="row" style="margin-top:12px"><button type="button" class="btn" data-action="ics-bazi">匯出流年／流月 ICS 行事曆</button>' +
      '<span class="hint">含前一天提醒；流年以立春約 2/4、流月以節氣約略日期起算。</span></div></div>';
    var interp = fiveDimension('八字',
      '四柱 ' + r.pillars.map(function(p){ return p || '？？'; }).join(' ') +
      '，日主' + r.dayStem + r.dayEl + '（' + r.strength + '），喜用傾向 ' + r.favorable.join('、') + '。',
      { career:'日主屬' + r.dayEl + '，' + EL_ANGLE[r.dayEl] + '。大運' + (r.dayunForward?'順行':'逆行') +
          '，每十年一個主題，轉運前後一年適合盤點方向而非硬衝。',
        relation:'日支是關係宮位（' + branchOf(r.pillars[2]) + '），地支互動' +
          (r.interactions.length ? '有' + r.interactions.join('、') : '平穩') +
          '；關係裡把需求說清楚，比猜測更省力。',
        finance:'財星為' + CTRL[r.dayEl] + '，喜用含' + (r.favorable.join('、') || '—') +
          '時，財務決策適合在資源充足、資訊完整時做；避免在情緒高點加槓桿。',
        health:'五行分布中' + ELEMENTS.slice().sort(function(a,b){ return r.counts[a]-r.counts[b]; })[0] +
          '最弱，作息上可對應補強（例如規律運動、睡眠與飲食節奏）；身體訊號以醫學檢查為準。',
        growth:'強弱判定' + r.strength + '，成長課題在於' +
          (r.strength === '偏強' ? '學會放手與授權，把能量用在輸出與創造。' :
           r.strength === '偏弱' ? '建立支持系統與專業靠山，借力使力。' : '維持平衡並在關鍵時刻做取捨。') },
      { career:'日主' + r.dayStem + r.dayEl + '、月柱' + r.pillars[1] + '（' + tenGod(r.dayStem, stemOf(r.pillars[1])) + '）、大運' + (r.dayunForward ? '順行' : '逆行'),
        relation:'日支' + branchOf(r.pillars[2]) + '、地支互動' + (r.interactions.join('、') || '無明顯合沖害'),
        finance:'財星五行' + CTRL[r.dayEl] + '、喜用傾向' + (r.favorable.join('、') || '—'),
        health:'五行分布 ' + ELEMENTS.map(function(e){ return e + Math.round(r.counts[e]/total*100) + '%'; }).join('、'),
        growth:'日主' + r.strength + '（生扶 ' + r.support + ' 分／剋洩耗 ' + r.drain + ' 分）' });
    state.results.baziData = { input:input, r:r };
    addRecord('bazi', (input.name || '八字') + ' ' + input.year + '/' + input.month + '/' + input.day,
      r.pillars.map(function(p){ return p || '？？'; }).join(' '), interp);
    setResult('bazi', html, interp, r.pillars.join(' '));
  });
  var icsBtn = $('[data-action="ics-bazi"]', $('#panel'));
  if (icsBtn) icsBtn.addEventListener('click', function () {
    var d = state.results.baziData;
    if (d) downloadICS('mingpan-bazi-liunian.ics', baziFortuneEvents(d.input, d.r), '八字流年流月');
  });
  bindInterpCard('bazi'); bindRecords('bazi');
}

var SCHOOL_NAMES = { tongxing:'通行版', feixing:'飛星派', zhongzhou:'中州派', qintian:'欽天門・河洛' };
function renderZiWei() {
  $('#panel').innerHTML = birthFormHTML('ziwei', { place:true }) + resultHTML('ziwei') +
    interpCardHTML('ziwei') + verificationStatsHTML() + recordsHTML('ziwei');
  bindBirthForm('ziwei', function (input, solarInfo) {
    var r = computeZiWei(input);
    if (!r) { alert('農曆換算不可用，請改用支援 Intl 中國曆的現代瀏覽器。'); return; }
    // 4x4 宮位版面：巳午未申 / 辰（中）酉 / 卯（中）戌 / 寅丑子亥
    var layout = [5,6,7,8, 4,null,null,9, 3,null,null,10, 2,1,0,11];
    var cells = layout.map(function (branchIdx, pos) {
      if (branchIdx == null) {
        if (pos === 5) {
          return '<div class="palace center"><strong>' + esc(input.name || '命盤') + '</strong>' +
            '<span>' + (input.gender === 'male' ? '男' : '女') + ' · 農曆 ' + esc(lunarText(r.lunar)) + '</span>' +
            '<span>' + r.bureauEl + r.bureau + '局 · 命主' + r.mingzhu + ' · 身主' + r.shenzhu + '</span>' +
            '<span>身宮在' + r.shenPalace + ' · ' + SCHOOL_NAMES[r.school] + '</span>' +
            '<span class="hint">點宮位看詳情</span></div>';
        }
        return '';
      }
      var p = r.palaces[branchIdx];
      var stars = p.main.map(function (s) {
        return esc(s) + (r.sihua[s] ? '<span class="sihua">' + r.sihua[s].slice(1) + '</span>' : '');
      }).join(' ');
      return '<div class="palace" data-palace="' + branchIdx + '" role="button" tabindex="0">' +
        '<div class="pname">' + p.name + (p.isShen ? '（身）' : '') + (p.isLaiyin && r.school === 'qintian' ? '（來因）' : '') + '</div>' +
        '<div class="stars">' + (stars || '<span class="hint">空宮</span>') + '</div>' +
        '<div class="aux">' + esc(p.aux.join(' ')) + '</div>' +
        '<div class="aux">' + p.stem + p.branch + '</div></div>';
    }).join('');
    var html = '<div class="card"><h2>紫微斗數命盤（' + SCHOOL_NAMES[r.school] + '）</h2>' +
      '<p class="hint">農曆 ' + esc(lunarText(r.lunar)) + ' ' + r.hourBranch + '時 · ' +
      r.bureauEl + r.bureau + '局 · 命宮在' + r.mingBranch + ' · 身宮在' + r.shenBranch +
      '（' + r.shenPalace + '）· 命主' + r.mingzhu + ' · 身主' + r.shenzhu + '</p>' +
      trueSolarHTML(solarInfo) +
      '<div class="palace-grid">' + cells + '</div>' +
      '<div data-role="palace-detail"><p class="hint">點任一宮位看三方四正與星曜。</p></div>' +
      '<h3>生年四化</h3><p>' + Object.keys(r.sihua).map(function (s) {
        return s + r.sihua[s];
      }).join(' · ') + '</p>' +
      '<h3>大限（' + (r.daxianForward ? '順行' : '逆行') + '）</h3><p>' +
      r.daxian.slice(0,8).map(function (d) {
        return d.ageFrom + '–' + d.ageTo + '歲 ' + d.palace;
      }).join(' · ') + '</p>' +
      '<h3>流年 ' + r.liunian.year + '（' + r.liunian.stem + r.liunian.branch + '）</h3><p>流年命宮在' +
      r.liunian.palace + '；流年四化：' + r.liunian.sihua.join(' · ') + '</p>' +
      ziweiSchoolDiffHTML(r) + ziweiAdjacentHTML(input, r) +
      '<div class="row" style="margin-top:12px"><button type="button" class="btn" data-action="ics-ziwei">匯出流年／流月 ICS 行事曆</button>' +
      '<span class="hint">含前一天提醒；流年以農曆新年、流月以農曆初一起算，流月命宮為簡化順行。</span></div>' +
      '<p class="hint">閏月以本月計；星曜亮度未標示。</p></div>';
    var mingPalace = r.palaces.filter(function(p){ return p.isMing; })[0];
    function palaceMain(name) {
      var pal = r.palaces.filter(function(x){ return x.name === name; })[0];
      return pal ? (pal.main.join('、') || '空宮') : '—';
    }
    var sihuaText = Object.keys(r.sihua).map(function(st){ return st + r.sihua[st]; }).join('、');
    var interp = fiveDimension('紫微斗數',
      '命宮在' + r.mingBranch + '（' + (mingPalace.main.join('、') || '空宮') + '），' +
      r.bureauEl + r.bureau + '局，身宮在' + r.shenPalace + '，流派：' + SCHOOL_NAMES[r.school] + '。',
      { career:'官祿宮與命宮三方四正決定工作模式；先看命宮主星的做事風格，再對照大限走到哪一宮，順勢安排進修或轉換跑道。',
        relation:'夫妻宮與福德宮看關係需求與相處品質；把期待說清楚、留給彼此空間，通常比尋找「完美對象」更有效。',
        finance:'財帛宮看賺錢方式、田宅宮看累積方式；化祿所在宮位是資源流入的入口，化忌所在宮位則需要多一分紀律。',
        health:'疾厄宮提示需要留意的身體節奏，僅作作息提醒；任何不適以醫學檢查為準。',
        growth:'身宮在' + r.shenPalace + '，是後天著力點；把力氣花在這一宮的主題上，成長感最明顯。' },
      { career:'官祿宮主星' + palaceMain('官祿宮') + '、命宮主星' + (mingPalace.main.join('、') || '空宮'),
        relation:'夫妻宮主星' + palaceMain('夫妻宮') + '、福德宮主星' + palaceMain('福德宮'),
        finance:'財帛宮主星' + palaceMain('財帛宮') + '、田宅宮主星' + palaceMain('田宅宮') + '、生年四化' + sihuaText,
        health:'疾厄宮主星' + palaceMain('疾厄宮'),
        growth:'身宮在' + r.shenPalace + '、命主' + r.mingzhu + '、身主' + r.shenzhu + '、流派' + SCHOOL_NAMES[r.school] });
    var rec = addRecord('ziwei', (input.name || '紫微') + ' ' + input.year + '/' + input.month + '/' + input.day,
      '命宮' + r.mingBranch + ' ' + (mingPalace.main.join('、') || '空宮') + ' ' + r.bureauEl + r.bureau + '局', interp);
    rec.school = SCHOOL_NAMES[r.school]; saveStore();
    state.results.ziweiData = r; state.results.ziweiInput = input;
    setResult('ziwei', html, interp, mingPalace.main.join('、'));
  });
  // 宮位點擊（事件委派，renderPanel 後仍有效）
  $all('[data-palace]', $('#panel')).forEach(function (cell) {
    cell.addEventListener('click', function () {
      var r = state.results.ziweiData;
      if (!r) return;
      var idx = Number(cell.getAttribute('data-palace'));
      var p = r.palaces[idx];
      var sanfang = [idx, mod(idx+4,12), mod(idx+8,12), mod(idx+6,12)].map(function (i) {
        var q = r.palaces[i];
        return q.name + '（' + (q.main.join('、') || '空宮') + '）';
      });
      var detail = $('[data-role="palace-detail"]', $('#panel'));
      if (detail) detail.innerHTML = '<h3>' + p.name + '（' + p.stem + p.branch + '）</h3>' +
        '<p>主星：' + (p.main.join('、') || '空宮（借對宮主星參考）') +
        (p.aux.length ? '；輔雜曜：' + p.aux.join('、') : '') + '</p>' +
        '<p>三方四正：' + sanfang.join('、') + '</p>';
      $all('[data-palace]', $('#panel')).forEach(function (c) { c.classList.remove('selected'); });
      cell.classList.add('selected');
    });
  });
  var icsZBtn = $('[data-action="ics-ziwei"]', $('#panel'));
  if (icsZBtn) icsZBtn.addEventListener('click', function () {
    if (state.results.ziweiData) downloadICS('mingpan-ziwei-liunian.ics',
      ziweiFortuneEvents(state.results.ziweiInput || {}, state.results.ziweiData), '紫微流年流月');
  });
  bindInterpCard('ziwei'); bindRecords('ziwei');
}

function wheelSVG(planets, asc) {
  var cx = 150, cy = 150, R = 140;
  var parts = ['<svg width="300" height="300" viewBox="0 0 300 300" role="img" aria-label="星盤輪">'];
  parts.push('<circle cx="'+cx+'" cy="'+cy+'" r="'+R+'" fill="none" stroke="#b98a4a"/>');
  parts.push('<circle cx="'+cx+'" cy="'+cy+'" r="100" fill="none" stroke="#ddd3bf"/>');
  for (var s = 0; s < 12; s++) {
    var a1 = (180 - (s*30 - asc)) * RAD;
    parts.push('<line x1="'+(cx+100*Math.cos(a1))+'" y1="'+(cy-100*Math.sin(a1))+'" x2="'+
      (cx+R*Math.cos(a1))+'" y2="'+(cy-R*Math.sin(a1))+'" stroke="#ddd3bf"/>');
    var am = (180 - (s*30 + 15 - asc)) * RAD;
    parts.push('<text x="'+(cx+120*Math.cos(am))+'" y="'+(cy-120*Math.sin(am))+
      '" font-size="11" text-anchor="middle" fill="#7a7264">' + ZODIAC[s].slice(0,2) + '</text>');
  }
  planets.forEach(function (p) {
    var a = (180 - (p.lon - asc)) * RAD;
    parts.push('<text x="'+(cx+82*Math.cos(a))+'" y="'+(cy-82*Math.sin(a))+
      '" font-size="12" text-anchor="middle" fill="#2b2620">' + p.name.slice(0,1) + '</text>');
  });
  parts.push('<text x="18" y="'+cy+'" font-size="12" fill="#8a5a2b">ASC</text>');
  parts.push('</svg>');
  return '<div class="wheel-wrap">' + parts.join('') + '</div>';
}
function renderAstro() {
  $('#panel').innerHTML = birthFormHTML('astro', { place:true }) + resultHTML('astro') +
    interpCardHTML('astro') + recordsHTML('astro');
  bindBirthForm('astro', function (input) {
    var r = computeAstro(input);
    var rows = r.planets.map(function (p) {
      return '<tr><td>' + p.name + '</td><td>' + ZODIAC[p.sign] + ' ' + p.deg.toFixed(1) + '°</td>' +
        '<td>第 ' + p.houseWhole + ' 宮</td><td>第 ' + p.houseEqual + ' 宮</td></tr>';
    }).join('');
    var sidRows = PLANETS.map(function (p) {
      return '<tr><td>' + p[1] + '</td><td>' + lonText(r.vedic.sidereal[p[0]]) + '</td></tr>';
    }).join('');
    var html = '<div class="card"><h2>西洋占星（回歸黃道）</h2>' +
      '<p class="hint">上升 ' + lonText(r.asc) + ' · 天頂 ' + lonText(r.mc) +
      '（出生地 ' + esc(input.place || '預設台北') + '）· 行星位置為低精度近似</p>' +
      wheelSVG(r.planets, r.asc) +
      '<table><tr><th>行星</th><th>位置</th><th>整宮制</th><th>等宮制</th></tr>' + rows + '</table>' +
      '<h3>元素分布</h3><p>' + Object.keys(r.elCounts).map(function (e) {
        return e + '象 ' + r.elCounts[e];
      }).join(' · ') + '</p>' +
      '<h3>主要相位</h3><p>' + (r.aspects.length ? r.aspects.map(function (a) {
        return a.a + '與' + a.b + a.type + '（容許度 ' + a.orb + '°）';
      }).join('；') : '無主要相位（容許度內）') + '</p>' +
      '<p class="hint">本版提供整宮制與等宮制；Placidus 分宮未實作。</p></div>' +
      '<div class="card"><h2>印度占星 Jyotish（恆星黃道）</h2>' +
      '<p class="hint">Lahiri 歲差近似 ' + r.vedic.ayanamsa.toFixed(2) + '° · Lagna（上升）' +
      lonText(r.vedic.lagna) + ' · 月亮宿 ' + r.vedic.moonNakshatra + '</p>' +
      '<table><tr><th>行星</th><th>恆星位置</th></tr>' + sidRows + '</table>' +
      '<h3>Navamsa（D9）重點</h3><p>Lagna 在' + ZODIAC[r.vedic.navamsa.lagna] +
      ' · 月亮在' + ZODIAC[r.vedic.navamsa.moon] + ' · 太陽在' + ZODIAC[r.vedic.navamsa.sun] + '</p>' +
      '<h3>Vimshottari 大運</h3><table><tr><th>主星</th><th>期間（約）</th></tr>' +
      r.vedic.dashas.map(function (d) {
        return '<tr><td>' + d.lord + '</td><td>' + d.from.toFixed(1) + ' – ' + d.to.toFixed(1) + '</td></tr>';
      }).join('') + '</table></div>';
    var sun = r.planets[0], moon = r.planets[1];
    var interp = fiveDimension('星座',
      '太陽' + ZODIAC[sun.sign] + '、月亮' + ZODIAC[moon.sign] + '、上升' + ZODIAC[signOf(r.asc)] +
      '；印度盤 Lagna ' + ZODIAC[signOf(r.vedic.lagna)] + '、月亮宿 ' + r.vedic.moonNakshatra + '。',
      { career:'天頂在' + ZODIAC[signOf(r.mc)] + '，公開形象與職涯方向可朝這個星座的特質經營；太陽星座是核心動力，選工作時先確認動力來源是否被滿足。',
        relation:'月亮星座看情緒需求，金星看喜好與相處方式；把需求說出口，比期待對方猜測更有效。',
        finance:'第二宮（整宮制）與金星、木星位置提示資源運用風格；元素分布中' +
          Object.keys(r.elCounts).sort(function(a,b){ return r.elCounts[b]-r.elCounts[a]; })[0] +
          '象最強，財務決策容易帶有這種風格，重大支出前先冷卻一天。',
        health:'第六宮與月亮節奏提示作息重點；星盤僅作節奏提醒，身體狀況以醫學檢查為準。',
        growth:'上升星座是與世界互動的門面，太陽是內在動力；兩者整合得越好，越能表裡一致地做選擇。' },
      { career:'天頂' + lonText(r.mc) + '、太陽' + ZODIAC[sun.sign],
        relation:'月亮' + ZODIAC[moon.sign] + '、金星' + ZODIAC[r.planets[3].sign],
        finance:'元素分布 ' + Object.keys(r.elCounts).map(function(e){ return e + '象' + r.elCounts[e]; }).join('、'),
        health:'月亮' + ZODIAC[moon.sign] + '、印度月亮宿' + r.vedic.moonNakshatra,
        growth:'上升' + ZODIAC[signOf(r.asc)] + '、太陽' + ZODIAC[sun.sign] });
    addRecord('astro', (input.name || '星座') + ' ' + input.year + '/' + input.month + '/' + input.day,
      '太陽' + ZODIAC[sun.sign] + ' 月亮' + ZODIAC[moon.sign] + ' 上升' + ZODIAC[signOf(r.asc)], interp);
    setResult('astro', html, interp, ZODIAC[sun.sign]);
  });
  bindInterpCard('astro'); bindRecords('astro');
}

function renderChengGu() {
  $('#panel').innerHTML = birthFormHTML('chenggu', {}) + resultHTML('chenggu') +
    interpCardHTML('chenggu') + recordsHTML('chenggu');
  bindBirthForm('chenggu', function (input) {
    var r = computeChengGu(input);
    if (!r) { alert('農曆換算不可用，請改用支援 Intl 中國曆的現代瀏覽器。'); return; }
    var rows = [r.parts.year, r.parts.month, r.parts.day, r.parts.hour].map(function (p) {
      if (!p) return '<tr><td>時</td><td>時辰不詳，未計入</td></tr>';
      return '<tr><td>' + esc(p.label) + '</td><td>' + p.qian + ' 錢</td></tr>';
    }).join('');
    var html = '<div class="card"><h2>稱骨論命</h2>' +
      '<p class="hint">農曆 ' + esc(lunarText(r.lunar)) + '</p>' +
      '<table><tr><th>項目</th><th>骨重</th></tr>' + rows + '</table>' +
      '<p>總骨重：<strong>' + r.liang + ' 兩 ' + r.qian + ' 錢</strong>' +
      (r.unknownHour ? '（未含時辰，僅供參考）' : '') + '</p>' +
      '<h3>現代白話詮釋</h3><p>' + esc(chengGuReading(r.totalQian)) + '</p>' +
      '<p class="hint">骨重表各版本略有出入（尤其年干支表），不同來源可能差 1–2 錢。傳統歌訣版本眾多且措辭宿命化，本版不收錄歌訣原文，改以白話詮釋呈現。</p></div>';
    var interp = fiveDimension('稱骨論命',
      '總骨重 ' + r.liang + ' 兩 ' + r.qian + ' 錢。',
      { career:chengGuReading(r.totalQian),
        relation:'骨重看的是承載節奏而非緣分好壞；關係品質取決於溝通與界線，這些都是可以練習的。',
        finance:'把骨重當作風險承受度的隱喻：資源累積速度因人而異，適合自己的節奏比跟別人比快慢更重要。',
        health:'承載力再強也需要保養；規律作息與運動是最划算的投資。',
        growth:'傳統說法只是起點的描述，後天的選擇與習慣才是複利的來源。' },
      { career:'總骨重' + r.liang + '兩' + r.qian + '錢', relation:'總骨重' + r.liang + '兩' + r.qian + '錢',
        finance:'總骨重' + r.liang + '兩' + r.qian + '錢', health:'總骨重' + r.liang + '兩' + r.qian + '錢',
        growth:'年／月／日／時骨重表合計' + r.totalQian + '錢' });
    addRecord('chenggu', (input.name || '稱骨') + ' ' + input.year + '/' + input.month + '/' + input.day,
      r.liang + '兩' + r.qian + '錢', interp);
    setResult('chenggu', html, interp, r.liang + '兩' + r.qian + '錢');
  });
  bindInterpCard('chenggu'); bindRecords('chenggu');
}

function renderQiZheng() {
  $('#panel').innerHTML = birthFormHTML('qizheng', { place:true }) + resultHTML('qizheng') +
    interpCardHTML('qizheng') + recordsHTML('qizheng');
  bindBirthForm('qizheng', function (input) {
    var r = computeQiZheng(input);
    var rows = r.bodies.map(function (b) {
      return '<tr><td>' + b.name + '</td><td>' + ZODIAC[b.sign] + ' ' + b.deg.toFixed(1) + '°</td><td>第 ' + b.house + ' 宮</td></tr>';
    }).join('');
    var html = '<div class="card"><h2>七政四餘</h2>' +
      '<p class="hint">命宮以上升點星座近似（' + ZODIAC[r.mingSign] + '）；傳統以日出時太陽所在宮位起命宮等法，各家不同，本版採上升點近似並標明。</p>' +
      '<table><tr><th>星體</th><th>位置</th><th>宮位（整宮）</th></tr>' + rows + '</table>' +
      '<h3>三主</h3><p>命主 ' + r.sanzhu.mingzhu + ' · 身主 ' + r.sanzhu.shenzhu + ' · 度主 ' + r.sanzhu.duzhu + '</p>' +
      '<h3>恩用仇難（依命主五行生剋簡化）</h3><p>恩星（生我）：' + (r.enYongChouNan.en.join('、') || '—') +
      '；用星（同我）：' + (r.enYongChouNan.yong.join('、') || '—') +
      '；仇星（剋我）：' + (r.enYongChouNan.chou.join('、') || '—') +
      '；難星（我剋）：' + (r.enYongChouNan.nan.join('、') || '—') + '</p>' +
      '<p class="hint">紫氣以約 28 年週期均速近似，起算點各家不同，僅供參考；月孛為月亮遠地點近似。行星位置為低精度天文近似。</p></div>';
    var interp = fiveDimension('七政四餘',
      '命宮' + ZODIAC[r.mingSign] + '，命主' + r.sanzhu.mingzhu + '，身主' + r.sanzhu.shenzhu + '。',
      { career:'命主星的狀態看事業推動方式；恩星與用星所在宮位，是容易得到支持的領域。',
        relation:'月亮與金星位置看情感需求與相處風格；仇星宮位的主題需要多一分耐心經營。',
        finance:'木星與金星宮位提示資源入口；難星主題適合用紀律與制度管理，而非硬碰硬。',
        health:'太陽與月亮的節奏提示作息；身體狀況以醫學檢查為準。',
        growth:'七政四餘的價值在於看「時機與節奏」，把力氣花在恩用之星的主題上，事半功倍。' },
      { career:'命宮' + ZODIAC[r.mingSign] + '、命主' + r.sanzhu.mingzhu,
        relation:'恩星' + (r.enYongChouNan.en.join('、') || '—') + '、仇星' + (r.enYongChouNan.chou.join('、') || '—'),
        finance:'用星' + (r.enYongChouNan.yong.join('、') || '—') + '、難星' + (r.enYongChouNan.nan.join('、') || '—'),
        health:'身主' + r.sanzhu.shenzhu + '、度主' + r.sanzhu.duzhu,
        growth:'三主：命主' + r.sanzhu.mingzhu + '、身主' + r.sanzhu.shenzhu + '、度主' + r.sanzhu.duzhu });
    addRecord('qizheng', (input.name || '七政') + ' ' + input.year + '/' + input.month + '/' + input.day,
      '命宮' + ZODIAC[r.mingSign] + ' 命主' + r.sanzhu.mingzhu, interp);
    setResult('qizheng', html, interp, ZODIAC[r.mingSign]);
  });
  bindInterpCard('qizheng'); bindRecords('qizheng');
}

function renderNumerology() {
  $('#panel').innerHTML = birthFormHTML('numerology', { englishName:true }) + resultHTML('numerology') +
    interpCardHTML('numerology') + recordsHTML('numerology');
  bindBirthForm('numerology', function (input) {
    var r = computeNumerology(input);
    var gridRows = [[3,6,9],[2,5,8],[1,4,7]].map(function (row) {
      return '<tr>' + row.map(function (n) {
        return '<td style="text-align:center;font-size:1.2rem">' +
          (r.grid[n] ? Array(r.grid[n]+1).join(n) : '<span class="hint">·</span>') + '</td>';
      }).join('') + '</tr>';
    }).join('');
    var html = '<div class="card"><h2>生命靈數</h2>' +
      '<p>生命路徑數：<strong style="font-size:1.6rem">' + r.lifePath + '</strong>' +
      '（原始總和 ' + r.lifeRaw + '）</p><p>' + esc(LIFE_PATH_TEXT[r.lifePath] || '') + '</p>' +
      '<h3>九宮格（出生日期數字分布）</h3><table>' + gridRows + '</table>' +
      '<p class="hint">數字出現越多，該面向的能量越明顯；缺數是後天可以刻意練習的面向，不是缺陷。</p>' +
      '<h3>個人年（' + r.personalYearFor + '）</h3><p><strong>' + r.personalYear + '</strong>：' +
      esc(LIFE_PATH_TEXT[r.personalYear] || '') + '</p>' +
      (r.nameNumber ? '<h3>英文名數字</h3><p>' + esc(input.englishName) + ' → ' +
        r.nameNumber.reduced + '（原始總和 ' + r.nameNumber.raw + '，畢達哥拉斯對應）</p>' : '') +
      '</div>';
    var interp = fiveDimension('生命靈數',
      '生命路徑數 ' + r.lifePath + '，' + r.personalYearFor + ' 個人年 ' + r.personalYear + '。',
      { career:LIFE_PATH_TEXT[r.lifePath] || '',
        relation:'九宮格中 2、6 的多寡提示關係中的給予與接收模式；先照顧好自己的節奏，關係自然穩定。',
        finance:'8 的能量與資源整合有關；無論盤面如何，預算與緊急預備金都是財務地基。',
        health:'個人年 ' + r.personalYear + ' 的主題可作為今年作息調整的參考；身體訊號以醫學檢查為準。',
        growth:'缺數面向是刻意練習的清單，每年挑一個小習慣累積即可。' },
      { career:'生命路徑數' + r.lifePath, relation:'九宮格 2 出現' + r.grid[2] + '次、6 出現' + r.grid[6] + '次',
        finance:'九宮格 8 出現' + r.grid[8] + '次', health:'個人年' + r.personalYear,
        growth:'生命路徑數' + r.lifePath + '、個人年' + r.personalYear });
    addRecord('numerology', (input.name || '靈數') + ' ' + input.year + '/' + input.month + '/' + input.day,
      '生命路徑數 ' + r.lifePath, interp);
    setResult('numerology', html, interp, String(r.lifePath));
  });
  bindInterpCard('numerology'); bindRecords('numerology');
}

function renderHumanDesign() {
  $('#panel').innerHTML = birthFormHTML('humandesign', {}) + resultHTML('humandesign') +
    interpCardHTML('humandesign') + recordsHTML('humandesign');
  bindBirthForm('humandesign', function (input) {
    var r = computeHumanDesign(input);
    var centers = Object.keys(HD_CENTERS).map(function (c) {
      var defined = r.definedCenters.indexOf(c) >= 0;
      return '<div class="center-box' + (defined ? ' defined' : '') + '">' + c +
        '<div class="hint">' + (defined ? '已定義' : '開放') + '</div></div>';
    }).join('');
    function actRows(list) {
      return list.map(function (a) {
        return '<tr><td>' + a.body + '</td><td>閘門 ' + a.gate + '.' + a.line + '</td></tr>';
      }).join('');
    }
    var html = '<div class="card"><h2>人類圖（近似）</h2>' +
      '<p>類型：<strong>' + esc(r.type) + '</strong> · 人生角色 ' + r.profile + '</p>' +
      '<p>策略：' + esc(r.strategy) + '<br>內在權威：' + esc(r.authority) + '</p>' +
      '<h3>能量中心</h3><div class="center-grid">' + centers + '</div>' +
      '<h3>已定義通道</h3><p>' + (r.channels.length ?
        r.channels.map(function(c){ return c[0] + '-' + c[1]; }).join(' · ') : '無（反映者）') + '</p>' +
      '<div class="grid grid-2"><div><h3>人格面（出生時）</h3><table>' + actRows(r.personality) +
      '</table></div><div><h3>設計面（約出生前 88 天）</h3><table>' + actRows(r.design) + '</table></div></div>' +
      '<p class="hint">設計面以出生前 88 天近似（正式算法為太陽退行 88°），行星位置為低精度近似；出生時刻接近閘門／爻線邊界時，類型與人生角色可能不同，請以專業軟體複核。</p></div>';
    var interp = fiveDimension('人類圖',
      '類型 ' + r.type + '，人生角色 ' + r.profile + '，權威 ' + r.authority + '。',
      { career:'策略是「' + r.strategy + '」；把工作方式調整成符合自己能量的節奏，比硬撐更持久。',
        relation:'開放中心容易放大他人的能量；覺察哪些情緒不是自己的，是關係裡的重要練習。',
        finance:'重大財務決定請依內在權威的流程走完再定案，避免在情緒或壓力高點做決定。',
        health:'已定義中心是穩定輸出的來源，開放中心需要留白與休息；身體狀況以醫學檢查為準。',
        growth:'人類圖是實驗手冊不是標籤：用三個月實測策略與權威，記錄結果再調整。' },
      { career:'類型' + r.type + '、策略' + r.strategy,
        relation:'已定義中心' + (r.definedCenters.join('、') || '無'),
        finance:'內在權威' + r.authority, health:'已定義通道' +
          (r.channels.length ? r.channels.map(function(c){ return c[0] + '-' + c[1]; }).join('、') : '無'),
        growth:'人生角色' + r.profile + '、權威' + r.authority });
    addRecord('humandesign', (input.name || '人類圖') + ' ' + input.year + '/' + input.month + '/' + input.day,
      r.type + ' ' + r.profile, interp);
    setResult('humandesign', html, interp, r.type);
  });
  bindInterpCard('humandesign'); bindRecords('humandesign');
}

/* ============ 出生資料頁 ============ */
function profileComplete(p) {
  return !p.unknownHour && p.lat != null && p.lon != null && !!p.place;
}
function renderProfiles() {
  var f = state.profileFilter;
  var dupKeys = {};
  store.profiles.forEach(function (p) {
    var key = [p.year,p.month,p.day,p.hour,p.minute].join('-');
    dupKeys[key] = (dupKeys[key] || 0) + 1;
  });
  var list = store.profiles.filter(function (p) {
    if (f.keyword && (p.name + ' ' + (p.place||'') + ' ' + (p.note||'')).indexOf(f.keyword) < 0) return false;
    if (f.completeness === 'complete' && !profileComplete(p)) return false;
    if (f.completeness === 'incomplete' && profileComplete(p)) return false;
    if (f.duplicatesOnly && dupKeys[[p.year,p.month,p.day,p.hour,p.minute].join('-')] < 2) return false;
    return true;
  });
  list.sort(function (a, b) {
    if (f.sort === 'name') return String(a.name).localeCompare(String(b.name), 'zh-Hant');
    if (f.sort === 'birthAsc') return (a.year-b.year) || (a.month-b.month) || (a.day-b.day);
    if (f.sort === 'birthDesc') return (b.year-a.year) || (b.month-a.month) || (b.day-a.day);
    if (f.sort === 'updated') return String(b.createdAt).localeCompare(String(a.createdAt));
    return String(a.createdAt).localeCompare(String(b.createdAt));
  });
  var counts = {
    total: store.profiles.length,
    complete: store.profiles.filter(profileComplete).length,
    noPlace: store.profiles.filter(function(p){ return !p.place; }).length,
    unknownHour: store.profiles.filter(function(p){ return p.unknownHour; }).length
  };
  var nowY = new Date().getFullYear();
  var cards = list.map(function (p) {
    var lunar = solarToLunar(p.year, p.month, p.day);
    return '<div class="record"><h4>' + esc(p.name || '未命名') +
      ' <span class="badge">' + (p.gender === 'female' ? '女' : '男') + '</span>' +
      ' <span class="badge">' + (nowY - p.year) + ' 歲</span>' +
      (profileComplete(p) ? ' <span class="badge on">資料完整</span>' : ' <span class="badge">待補資料</span>') +
      (dupKeys[[p.year,p.month,p.day,p.hour,p.minute].join('-')] > 1 ? ' <span class="badge">疑似重複</span>' : '') +
      (p.useTrueSolar ? ' <span class="badge">真太陽時</span>' : '') +
      '</h4><div class="hint">西曆 ' + p.year + '/' + pad(p.month) + '/' + pad(p.day) +
      (p.unknownHour ? ' 時辰不詳' : ' ' + pad(p.hour) + ':' + pad(p.minute || 0)) +
      ' · 農曆 ' + esc(lunarText(lunar)) +
      (p.place ? ' · ' + esc(p.place) : ' · 未填出生地') +
      (p.englishName ? ' · ' + esc(p.englishName) : '') + '</div>' +
      (p.note ? '<div>' + esc(p.note) + '</div>' : '') +
      '<div class="row" style="margin-top:8px">' +
      TABS.filter(function(t){ return t[0] !== 'profiles' && t[0] !== 'compare'; }).map(function (t) {
        return '<button type="button" class="btn btn-sm" data-action="chart" data-system="' + t[0] +
          '" data-id="' + p.id + '">' + t[1] + '</button>';
      }).join('') +
      '<button type="button" class="btn btn-sm" data-action="edit-profile" data-id="' + p.id + '">編輯</button>' +
      '<button type="button" class="btn btn-sm btn-danger" data-action="delete-profile" data-id="' + p.id + '">刪除</button>' +
      '</div></div>';
  }).join('');
  $('#panel').innerHTML =
    '<div class="card"><h2>出生資料（共用）</h2>' +
    '<p>已儲存 ' + counts.total + ' · 資料完整 ' + counts.complete +
    ' · 缺出生地 ' + counts.noPlace + ' · 時辰不詳 ' + counts.unknownHour + '</p>' +
    '<p class="hint">所有資料只存在這台裝置的瀏覽器 localStorage，清除瀏覽器資料會一併消失，請定期匯出 JSON 備份。起始狀態為空，不含任何範例人物。</p>' +
    '<div class="grid grid-3">' +
    '<label>關鍵字搜尋<input id="pf-keyword" value="' + esc(f.keyword) + '" placeholder="姓名、出生地、備註"></label>' +
    '<label>完整度<select id="pf-completeness">' +
      '<option value="all"' + (f.completeness==='all'?' selected':'') + '>全部</option>' +
      '<option value="complete"' + (f.completeness==='complete'?' selected':'') + '>資料完整</option>' +
      '<option value="incomplete"' + (f.completeness==='incomplete'?' selected':'') + '>待補資料</option></select></label>' +
    '<label>排序<select id="pf-sort">' +
      [['created','建立時間（舊→新）'],['updated','建立時間（新→舊）'],['name','姓名'],
       ['birthAsc','出生日期（早→晚）'],['birthDesc','出生日期（晚→早）']].map(function (o) {
        return '<option value="' + o[0] + '"' + (f.sort===o[0]?' selected':'') + '>' + o[1] + '</option>';
      }).join('') + '</select></label>' +
    '<label>疑似重複（同出生時刻）<select id="pf-dup">' +
      '<option value=""' + (!f.duplicatesOnly?' selected':'') + '>顯示全部</option>' +
      '<option value="1"' + (f.duplicatesOnly?' selected':'') + '>只看疑似重複</option></select></label>' +
    '</div><div class="row" style="margin-top:12px">' +
    '<button type="button" class="btn btn-primary" data-action="add-profile">新增出生資料</button>' +
    '<button type="button" class="btn" data-action="export-json">匯出 JSON 備份</button>' +
    '<label class="btn" style="cursor:pointer">匯入 JSON<input type="file" id="import-file" accept="application/json" style="display:none"></label>' +
    '</div></div>' +
    '<div class="card"><h2>清單（' + list.length + '）</h2>' +
    (cards ? '<div class="grid">' + cards + '</div>'
           : '<p class="hint">尚無符合條件的出生資料。按「新增出生資料」，或在任一命盤頁填好後按「存為共用出生資料」。</p>') +
    '</div>';
  $('#pf-keyword').addEventListener('input', function (e) {
    f.keyword = e.target.value;
    clearTimeout(state.profileFilterTimer);
    state.profileFilterTimer = setTimeout(function () {
      renderProfiles();
      var input = $('#pf-keyword');
      if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    }, 300);
  });
  $('#pf-completeness').addEventListener('change', function (e) { f.completeness = e.target.value; renderProfiles(); });
  $('#pf-sort').addEventListener('change', function (e) { f.sort = e.target.value; renderProfiles(); });
  $('#pf-dup').addEventListener('change', function (e) { f.duplicatesOnly = !!e.target.value; renderProfiles(); });
  var panel = $('#panel');
  $('[data-action="add-profile"]', panel).addEventListener('click', function () { editProfile(null); });
  $('[data-action="export-json"]', panel).addEventListener('click', exportJSON);
  $('#import-file').addEventListener('change', importJSON);
  $all('[data-action="chart"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var p = store.profiles.filter(function (x) { return x.id === btn.getAttribute('data-id'); })[0];
      if (!p) return;
      var system = btn.getAttribute('data-system');
      applyProfileToDraft(draftOf(system), p);
      switchTab(system);
      var computeBtn = $('[data-action="compute"]', $('#panel'));
      if (computeBtn) computeBtn.click();
    });
  });
  $all('[data-action="edit-profile"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var p = store.profiles.filter(function (x) { return x.id === btn.getAttribute('data-id'); })[0];
      if (p) editProfile(p);
    });
  });
  $all('[data-action="delete-profile"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!confirm('確定刪除這筆出生資料？此動作無法復原。')) return;
      store.profiles = store.profiles.filter(function (x) { return x.id !== btn.getAttribute('data-id'); });
      saveStore(); renderProfiles();
    });
  });
}
function editProfile(p) {
  var isNew = !p;
  p = p || { name:'', gender:'male', year:'', month:'', day:'', hour:12, minute:0,
    unknownHour:false, place:'', lat:'', lon:'', englishName:'', useTrueSolar:false, note:'' };
  $('#panel').innerHTML = '<div class="card"><h2>' + (isNew ? '新增' : '編輯') + '出生資料</h2>' +
    '<div class="grid grid-3">' +
    '<label>姓名／標籤<input id="ep-name" value="' + esc(p.name) + '"></label>' +
    '<label>性別<select id="ep-gender"><option value="male"' + (p.gender==='male'?' selected':'') + '>男</option>' +
    '<option value="female"' + (p.gender==='female'?' selected':'') + '>女</option></select></label>' +
    '<label>英文名（選填）<input id="ep-english" value="' + esc(p.englishName || '') + '"></label>' +
    '<label>年（西曆）<input id="ep-year" type="number" value="' + esc(p.year) + '"></label>' +
    '<label>月<input id="ep-month" type="number" min="1" max="12" value="' + esc(p.month) + '"></label>' +
    '<label>日<input id="ep-day" type="number" min="1" max="31" value="' + esc(p.day) + '"></label>' +
    '<label>時（0–23）<input id="ep-hour" type="number" min="0" max="23" value="' + esc(p.hour) + '"></label>' +
    '<label>分<input id="ep-minute" type="number" min="0" max="59" value="' + esc(p.minute || 0) + '"></label>' +
    '<label>時辰不詳<select id="ep-unknown"><option value=""' + (!p.unknownHour?' selected':'') + '>知道時辰</option>' +
    '<option value="1"' + (p.unknownHour?' selected':'') + '>時辰不詳</option></select></label>' +
    '<label>預設城市<select id="ep-city"><option value="">選擇帶入座標</option>' +
    CITIES.map(function(c){ return '<option value="' + esc(c[0]) + '">' + esc(c[0]) + '</option>'; }).join('') +
    '</select></label>' +
    '<label>出生地<input id="ep-place" value="' + esc(p.place || '') + '"></label>' +
    '<label>緯度<input id="ep-lat" type="number" step="any" value="' + esc(p.lat == null ? '' : p.lat) + '"></label>' +
    '<label>經度<input id="ep-lon" type="number" step="any" value="' + esc(p.lon == null ? '' : p.lon) + '"></label>' +
    '<label>真太陽時校正<select id="ep-truesolar"><option value=""' + (!p.useTrueSolar?' selected':'') + '>關閉</option>' +
    '<option value="1"' + (p.useTrueSolar?' selected':'') + '>開啟（八字／紫微排盤時依經度校正）</option></select></label>' +
    '<label>備註<input id="ep-note" value="' + esc(p.note || '') + '"></label>' +
    '</div><p class="warn" id="ep-error"></p><div class="row">' +
    '<button type="button" class="btn btn-primary" id="ep-save">儲存</button>' +
    '<button type="button" class="btn" id="ep-cancel">取消</button></div></div>';
  $('#ep-city').addEventListener('change', function (e) {
    var city = CITIES.filter(function (c) { return c[0] === e.target.value; })[0];
    if (city) { $('#ep-place').value = city[0]; $('#ep-lat').value = city[1]; $('#ep-lon').value = city[2]; }
  });
  $('#ep-cancel').addEventListener('click', renderProfiles);
  $('#ep-save').addEventListener('click', function () {
    var y = parseInt($('#ep-year').value,10), m = parseInt($('#ep-month').value,10),
        d = parseInt($('#ep-day').value,10);
    var check = new Date(Date.UTC(y, m-1, d));
    if (!y || check.getUTCFullYear() !== y || check.getUTCMonth() !== m-1 || check.getUTCDate() !== d) {
      $('#ep-error').textContent = '出生日期不完整或不存在，請檢查。'; return;
    }
    var data = { name: $('#ep-name').value.trim() || '未命名', gender: $('#ep-gender').value,
      englishName: $('#ep-english').value.trim(), year:y, month:m, day:d,
      hour: parseInt($('#ep-hour').value,10) || 0, minute: parseInt($('#ep-minute').value,10) || 0,
      unknownHour: !!$('#ep-unknown').value, place: $('#ep-place').value.trim(),
      lat: $('#ep-lat').value === '' ? null : Number($('#ep-lat').value),
      lon: $('#ep-lon').value === '' ? null : Number($('#ep-lon').value),
      useTrueSolar: !!$('#ep-truesolar').value, note: $('#ep-note').value.trim() };
    if (isNew) {
      data.id = uid(); data.createdAt = new Date().toISOString();
      store.profiles.unshift(data);
    } else {
      Object.keys(data).forEach(function (k) { p[k] = data[k]; });
    }
    saveStore(); renderProfiles();
  });
}
function exportJSON() {
  var payload = { app:'mingpan-open', version:1, exportedAt:new Date().toISOString(),
    profiles:store.profiles, records:store.records, analyses:store.analyses };
  var blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'mingpan-backup.json';
  a.click();
  URL.revokeObjectURL(a.href);
}
function importJSON(event) {
  var file = event.target.files && event.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    try {
      var data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.profiles)) throw new Error('格式不符');
      if (!confirm('匯入將合併 ' + data.profiles.length + ' 筆出生資料（同 id 者略過），確定？')) return;
      var existing = {};
      store.profiles.forEach(function (p) { existing[p.id] = true; });
      data.profiles.forEach(function (p) { if (p && p.id && !existing[p.id]) store.profiles.push(p); });
      if (data.records && typeof data.records === 'object') {
        Object.keys(data.records).forEach(function (sys) {
          var have = {};
          (store.records[sys] = store.records[sys] || []).forEach(function (r) { have[r.id] = true; });
          (data.records[sys] || []).forEach(function (r) {
            if (r && r.id && !have[r.id]) store.records[sys].push(r);
          });
        });
      }
      if (Array.isArray(data.analyses)) {
        var haveA = {};
        store.analyses.forEach(function (a) { haveA[a.id] = true; });
        data.analyses.forEach(function (a) { if (a && a.id && !haveA[a.id]) store.analyses.push(a); });
      }
      normalizeStore(); saveStore(); renderProfiles(); alert('匯入完成。');
    } catch (e) { alert('匯入失敗：檔案格式不正確。'); }
  };
  reader.readAsText(file);
}

/* ============ 比對・合盤 ============ */
function profileToInput(p) {
  return { year:p.year, month:p.month, day:p.day, hour:p.hour, minute:p.minute || 0,
    unknownHour:!!p.unknownHour, gender:p.gender, ziDayChange:'23', school:'tongxing',
    place:p.place || '', lat:p.lat, lon:p.lon, englishName:p.englishName || '', name:p.name || '',
    useTrueSolar: !!p.useTrueSolar };
}
function crossSystemSummary(p) {
  var input = profileToInput(p);
  var corrected = applyTrueSolar(input).input;
  var bazi = computeBaZi(corrected), ziwei = computeZiWei(corrected), astro = computeAstro(input);
  var chenggu = computeChengGu(input), num = computeNumerology(input), hd = computeHumanDesign(input);
  var ming = ziwei ? ziwei.palaces.filter(function(x){ return x.isMing; })[0] : null;
  var spouse = ziwei ? ziwei.palaces.filter(function(x){ return x.name === '夫妻宮'; })[0] : null;
  return { input:input, bazi:bazi, ziwei:ziwei, astro:astro, chenggu:chenggu, num:num, hd:hd,
    rows: [
      ['八字', bazi.pillars.map(function(x){ return x || '？？'; }).join(' ') +
        '，日主' + bazi.dayStem + bazi.dayEl + '（' + bazi.strength + '）'],
      ['紫微斗數', ziwei ? ('命宮' + ziwei.mingBranch + '（' + (ming.main.join('、') || '空宮') + '），' +
        ziwei.bureauEl + ziwei.bureau + '局，身宮' + ziwei.shenPalace) : '農曆換算不可用'],
      ['星座', '太陽' + ZODIAC[astro.planets[0].sign] + '、月亮' + ZODIAC[astro.planets[1].sign] +
        '、上升' + ZODIAC[signOf(astro.asc)] + '；印度 Lagna ' + ZODIAC[signOf(astro.vedic.lagna)] +
        '、月亮宿 ' + astro.vedic.moonNakshatra],
      ['稱骨論命', chenggu ? chenggu.liang + ' 兩 ' + chenggu.qian + ' 錢' : '—'],
      ['生命靈數', '生命路徑數 ' + num.lifePath + '，個人年 ' + num.personalYear],
      ['人類圖', hd.type + '，人生角色 ' + hd.profile + '，' + hd.authority]
    ],
    mingMain: ming ? ming.main : [], spouseMain: spouse ? spouse.main : [] };
}
function personYearFortune(profile, year) {
  var input = applyTrueSolar(profileToInput(profile)).input;
  var bazi = computeBaZi(input), ziwei = computeZiWei(input);
  var age = year - profile.year;
  var dayun = bazi.dayun.filter(function (d) { return age >= d.ageFrom && age <= d.ageTo; })[0] || null;
  var daxian = ziwei ? ziwei.daxian.filter(function (d) { return age >= d.ageFrom && age <= d.ageTo; })[0] : null;
  var liunianGz = gz(mod(year - 4, 60));
  var liunianPalace = ziwei ? ziwei.palaces[mod(year - 4, 12)].name : '—';
  var transition = bazi.dayun.some(function (d) { return d.yearFrom === year; }) ||
    (ziwei && ziwei.daxian.some(function (d) { return profile.year + d.ageFrom === year; }));
  return { age:age, dayun:dayun ? dayun.gz : '—', daxian:daxian ? daxian.palace : '—',
    liunian:liunianGz, liunianGod:tenGod(bazi.dayStem, stemOf(liunianGz)),
    liunianPalace:liunianPalace, transition:transition };
}
function fortuneTimeline(a, b, years) {
  var startYear = new Date().getFullYear();
  var rows = [];
  for (var i = 0; i < years; i++) {
    var year = startYear + i;
    var fa = personYearFortune(a, year), fb = personYearFortune(b, year);
    var branchA = branchOf(fa.liunian), branchB = branchOf(fb.liunian);
    var pair = branchA + branchB, pairR = branchB + branchA;
    var rhythm, reason;
    if (fa.transition || fb.transition) {
      rhythm = '需互相配合';
      reason = (fa.transition && fb.transition ? '兩人同年換運' :
        (fa.transition ? a.name : b.name) + '換大運／大限') + '，節奏轉換期多留緩衝';
    } else if (LIUHE[pair] || LIUHE[pairR]) {
      rhythm = '節奏相合'; reason = '流年地支' + pair + '六合（簡化指標）';
    } else if (CHONG.indexOf(pair) >= 0 || CHONG.indexOf(pairR) >= 0 ||
               HAI.indexOf(pair) >= 0 || HAI.indexOf(pairR) >= 0) {
      rhythm = '需互相配合'; reason = '流年地支' + pair + '有沖害（簡化指標），重要決定先溝通';
    } else {
      rhythm = '平穩配合'; reason = '無換運、流年地支無合沖害（簡化指標）';
    }
    rows.push({ year:year, a:fa, b:fb, rhythm:rhythm, reason:reason });
  }
  return rows;
}
function fortuneTimelineHTML(a, b, years) {
  var rows = fortuneTimeline(a, b, years);
  return '<h3>合盤運勢時間軸（未來 ' + years + ' 年）</h3>' +
    '<p class="hint">節奏標示為簡化指標：換大運／大限之年與流年地支沖害標「需互相配合」，六合標「節奏相合」；是安排溝通與緩衝的提醒，不是關係判決。</p>' +
    '<div class="table-wrap"><table><tr><th>年份</th><th>' + esc(a.name) + '</th><th>' + esc(b.name) +
    '</th><th>節奏</th></tr>' +
    rows.map(function (row) {
      function cell(f) {
        return '大運' + f.dayun + ' · 大限' + f.daxian + '<br>流年' + f.liunian +
          '（' + f.liunianGod + '）· 流年命宮' + f.liunianPalace;
      }
      return '<tr><td>' + row.year + '</td><td>' + cell(row.a) + '</td><td>' + cell(row.b) +
        '</td><td><span class="badge' + (row.rhythm === '節奏相合' ? ' on' : '') + '">' + row.rhythm +
        '</span><div class="hint">' + esc(row.reason) + '</div></td></tr>';
    }).join('') + '</table></div>' +
    '<div class="row" style="margin-top:10px"><button type="button" class="btn" data-action="ics-compare">匯出時間軸 ICS 行事曆</button>' +
    '<span class="hint">每年 1 月 1 日一筆，含前一天提醒。</span></div>';
}
function renderCompare() {
  var c = state.compare;
  function options(selected) {
    return '<option value="">— 選擇 —</option>' + store.profiles.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (selected === p.id ? ' selected' : '') + '>' +
        esc(profileLabel(p)) + '</option>';
    }).join('');
  }
  var analyses = store.analyses.map(function (a) {
    return '<div class="record"><h4>' + esc(a.title) + '</h4>' +
      '<div class="hint">' + esc(a.createdAt.slice(0,10)) + '</div>' +
      '<div class="interp">' + esc(a.text) + '</div>' +
      '<div class="row"><button type="button" class="btn btn-sm" data-action="copy-analysis" data-id="' + a.id + '">複製</button>' +
      '<button type="button" class="btn btn-sm btn-danger" data-action="delete-analysis" data-id="' + a.id + '">刪除</button></div></div>';
  }).join('');
  $('#panel').innerHTML =
    '<div class="card"><h2>單人跨系統比對</h2>' +
    (store.profiles.length ? '' : '<p class="hint">尚無出生資料，請先到「出生資料」頁新增。</p>') +
    '<div class="row"><label style="flex:1">選擇出生資料<select id="cmp-single">' + options(c.singleId) + '</select></label>' +
    '<button type="button" class="btn btn-primary" data-action="cmp-single-run">比對</button></div>' +
    '<div data-role="cmp-single-result">' + (state.results.compareSingle || '') + '</div></div>' +
    '<div class="card"><h2>雙人合盤</h2><div class="grid grid-3">' +
    '<label>第一人<select id="cmp-a">' + options(c.aId) + '</select></label>' +
    '<label>第二人<select id="cmp-b">' + options(c.bId) + '</select></label>' +
    '<label>關係<select id="cmp-relation">' +
      ['伴侶','家人','朋友','同事／合作夥伴'].map(function (r) {
        return '<option' + (c.relation === r ? ' selected' : '') + '>' + r + '</option>';
      }).join('') + '</select></label></div>' +
    '<div class="row" style="margin-top:12px"><label>時間軸年數<select id="cmp-years">' +
    '<option value="5"' + (c.timelineYears === 5 ? ' selected' : '') + '>未來 5 年</option>' +
    '<option value="10"' + (c.timelineYears === 10 ? ' selected' : '') + '>未來 10 年</option></select></label>' +
    '<button type="button" class="btn btn-primary" data-action="cmp-pair-run">合盤分析</button></div>' +
    '<div data-role="cmp-pair-result">' + (state.results.comparePair || '') + '</div></div>' +
    '<div class="card"><h2>已儲存分析（' + store.analyses.length + '）</h2>' +
    (analyses ? '<div class="grid">' + analyses + '</div>' : '<p class="hint">尚無分析紀錄。</p>') + '</div>';
  var panel = $('#panel');
  $('[data-action="cmp-single-run"]', panel).addEventListener('click', function () {
    var p = store.profiles.filter(function (x) { return x.id === $('#cmp-single').value; })[0];
    if (!p) { alert('請先選擇出生資料。'); return; }
    c.singleId = p.id;
    var s = crossSystemSummary(p);
    state.results.compareSingle = '<h3>' + esc(p.name) + ' 跨系統總覽</h3><table>' +
      s.rows.map(function (r) { return '<tr><th>' + r[0] + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('') +
      '</table><p class="hint">各系統看的是不同面向：八字看五行節奏、紫微看人生領域、星座看心理動力、靈數與人類圖看能量運作方式。互相印證處通常是核心特質，不一致處多半是不同情境下的不同面貌。</p>';
    renderCompare();
  });
  $('[data-action="cmp-pair-run"]', panel).addEventListener('click', function () {
    var a = store.profiles.filter(function (x) { return x.id === $('#cmp-a').value; })[0];
    var b = store.profiles.filter(function (x) { return x.id === $('#cmp-b').value; })[0];
    if (!a || !b) { alert('請選擇兩位出生資料。'); return; }
    if (a.id === b.id) { alert('請選擇兩位不同的人。'); return; }
    c.aId = a.id; c.bId = b.id; c.relation = $('#cmp-relation').value;
    c.timelineYears = Number($('#cmp-years').value) || 10;
    var sa = crossSystemSummary(a), sb = crossSystemSummary(b);
    var godAB = tenGod(sa.bazi.dayStem, sb.bazi.dayStem);
    var godBA = tenGod(sb.bazi.dayStem, sa.bazi.dayStem);
    var weakA = ELEMENTS.slice().sort(function(x,y){ return sa.bazi.counts[x]-sa.bazi.counts[y]; })[0];
    var weakB = ELEMENTS.slice().sort(function(x,y){ return sb.bazi.counts[x]-sb.bazi.counts[y]; })[0];
    var strongA = ELEMENTS.slice().sort(function(x,y){ return sb.bazi.counts[y]-sb.bazi.counts[x]; })[0];
    var strongB = ELEMENTS.slice().sort(function(x,y){ return sa.bazi.counts[y]-sa.bazi.counts[x]; })[0];
    var highlights = [
      '日主十神：' + a.name + '看' + b.name + '為「' + godAB + '」，' + b.name + '看' + a.name + '為「' + godBA + '」',
      '五行互補：' + a.name + '較弱的是' + weakA + '，' + b.name + '較弱的是' + weakB +
        '（對方盤中較旺的五行可作為互補參考）',
      '紫微命宮：' + a.name + '命宮主星 ' + (sa.mingMain.join('、') || '空宮') +
        '，' + b.name + '命宮主星 ' + (sb.mingMain.join('、') || '空宮'),
      '紫微夫妻宮：' + a.name + '夫妻宮 ' + (sa.spouseMain.join('、') || '空宮') +
        '，' + b.name + '夫妻宮 ' + (sb.spouseMain.join('、') || '空宮'),
      '生年四化：' + a.name + ' ' + (sa.ziwei ? Object.keys(sa.ziwei.sihua).map(function(s){ return s+sa.ziwei.sihua[s]; }).join('、') : '—') +
        '；' + b.name + ' ' + (sb.ziwei ? Object.keys(sb.ziwei.sihua).map(function(s){ return s+sb.ziwei.sihua[s]; }).join('、') : '—'),
      '人類圖：' + a.name + ' ' + sa.hd.type + '；' + b.name + ' ' + sb.hd.type
    ];
    var text = fiveDimension('合盤（' + c.relation + '）',
      a.name + ' 與 ' + b.name + '。重點：' + highlights.join('；') + '。',
      { career:'十神關係提示合作模式：一方偏主導、一方偏支援時，先講好分工與決策權，摩擦會少很多。',
        relation:'夫妻宮與月亮星座看情感需求；把需求與界線說清楚，是所有關係類型共通的地基。',
        finance:'五行互補提示資源運用風格不同；共同財務先訂規則（預算、帳戶、決策門檻），再談金額。',
        health:'作息節奏不同時，互相配合的關鍵是固定共同時間，而非要求對方完全同步。',
        growth:'合盤看的是互動模式不是分數；把差異當分工資訊，關係就能從「磨合」變成「互補」。' },
      { career:'日主十神 ' + godAB + '／' + godBA,
        relation:'夫妻宮主星 ' + (sa.spouseMain.join('、') || '空宮') + '／' + (sb.spouseMain.join('、') || '空宮'),
        finance:'五行較弱 ' + weakA + '／' + weakB,
        health:'人類圖類型 ' + sa.hd.type + '／' + sb.hd.type,
        growth:'命宮主星 ' + (sa.mingMain.join('、') || '空宮') + '／' + (sb.mingMain.join('、') || '空宮') });
    var title = a.name + ' × ' + b.name + '（' + c.relation + '）';
    store.analyses.unshift({ id: uid(), title: title, text: text, createdAt: new Date().toISOString() });
    saveStore();
    state.results.comparePairData = { a:a, b:b, relation:c.relation, years:c.timelineYears };
    state.results.comparePair = '<h3>' + esc(title) + ' 重點</h3><ul>' +
      highlights.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul>' +
      fortuneTimelineHTML(a, b, c.timelineYears) +
      '<div class="interp">' + esc(text) + '</div><p class="hint">分析已自動存到下方「已儲存分析」。</p>';
    renderCompare();
  });
  var cmpIcsBtn = $('[data-action="ics-compare"]', panel);
  if (cmpIcsBtn) cmpIcsBtn.addEventListener('click', function () {
    var d = state.results.comparePairData;
    if (!d) return;
    var events = fortuneTimeline(d.a, d.b, d.years).map(function (row) {
      return { uid:'compare-' + row.year, year:row.year, month:1, day:1,
        summary:'合盤運勢 ' + row.year + ' ' + d.a.name + ' × ' + d.b.name + '（' + row.rhythm + '）',
        description:d.a.name + '：大運' + row.a.dayun + '、大限' + row.a.daxian + '、流年' + row.a.liunian +
          '；' + d.b.name + '：大運' + row.b.dayun + '、大限' + row.b.daxian + '、流年' + row.b.liunian +
          '。' + row.reason + '。節奏提醒，不是判決。' };
    });
    downloadICS('mingpan-compare-timeline.ics', events, '合盤運勢時間軸');
  });
  $all('[data-action="copy-analysis"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var a = store.analyses.filter(function (x) { return x.id === btn.getAttribute('data-id'); })[0];
      if (a) copyText(a.title + '\n' + a.text);
    });
  });
  $all('[data-action="delete-analysis"]', panel).forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!confirm('確定刪除這筆分析？')) return;
      store.analyses = store.analyses.filter(function (x) { return x.id !== btn.getAttribute('data-id'); });
      saveStore(); renderCompare();
    });
  });
}

/* ============ AI 解盤（使用者自備金鑰） ============ */
function runAiInterpretation(system) {
  var resultEl = $('[data-role="ai-result"]', $('#panel'));
  var endpoint = (store.settings.endpoint || '').replace(/\/$/, '');
  var model = store.settings.model || '';
  var key = '';
  try { key = sessionStorage.getItem('mingpan-api-key') || ''; } catch (e) {}
  if (!endpoint || !model || !key) {
    alert('尚未設定 AI。請點右上角「AI 解盤設定」，填自己的 API 端點、模型與金鑰；未設定時可使用上方範本解讀。');
    return;
  }
  var r = state.results[system];
  if (!r) return;
  if (resultEl) { resultEl.style.display = 'block'; resultEl.textContent = 'AI 解盤中…'; }
  fetch(endpoint + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type':'application/json', 'Authorization':'Bearer ' + key },
    body: JSON.stringify({
      model: model,
      messages: [
        { role:'system', content:'你是現代人生策略顧問。依提供的命盤摘要，用繁體中文寫五個面向（事業、關係、財務、健康節奏、成長課題）的去宿命化解讀：命盤是出廠設定與天氣預報，不是判決；把傳統術語翻譯成現代職場、關係與財務語言；客觀、犀利、有同理心；不得使用恐嚇性措辭；不得捏造摘要中沒有的盤面資訊。' },
        { role:'user', content:'系統：' + system + '\n盤面摘要與範本解讀如下，請在此基礎上深化：\n' + r.interpretation }
      ]
    })
  }).then(function (resp) {
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return resp.json();
  }).then(function (data) {
    var text = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : '（AI 未回傳內容）';
    if (resultEl) resultEl.textContent = text;
  }).catch(function (err) {
    if (resultEl) resultEl.textContent = 'AI 解盤失敗（' + err.message +
      '）。請檢查端點、模型、金鑰與網路；部分 API 不允許瀏覽器直接呼叫（CORS），此時請改用範本解讀。';
  });
}
function initAiDialog() {
  var dialog = $('#ai-dialog');
  if (!dialog) return;
  $('#ai-settings-btn').addEventListener('click', function () {
    $('#ai-endpoint').value = store.settings.endpoint || '';
    $('#ai-model').value = store.settings.model || '';
    var key = '';
    try { key = sessionStorage.getItem('mingpan-api-key') || ''; } catch (e) {}
    $('#ai-key').value = key;
    $('#ai-status').textContent = key ? '目前已設定金鑰（只存在本分頁）。' : '目前未設定金鑰，將使用範本解讀。';
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
  });
  $('#ai-close').addEventListener('click', function () { dialog.close(); });
  $('#ai-clear').addEventListener('click', function () {
    try { sessionStorage.removeItem('mingpan-api-key'); } catch (e) {}
    $('#ai-key').value = '';
    $('#ai-status').textContent = '金鑰已清除。';
  });
  $('#ai-form').addEventListener('submit', function () {
    store.settings.endpoint = $('#ai-endpoint').value.trim();
    store.settings.model = $('#ai-model').value.trim();
    saveStore();
    var key = $('#ai-key').value.trim();
    try {
      if (key) sessionStorage.setItem('mingpan-api-key', key);
      else sessionStorage.removeItem('mingpan-api-key');
    } catch (e) {}
  });
}

/* ============ 頁籤與啟動 ============ */
var RENDERERS = { bazi:renderBaZi, ziwei:renderZiWei, astro:renderAstro, chenggu:renderChengGu,
  qizheng:renderQiZheng, numerology:renderNumerology, humandesign:renderHumanDesign,
  compare:renderCompare, profiles:renderProfiles };
function renderTabs() {
  $('#tabs').innerHTML = TABS.map(function (t) {
    return '<button type="button" class="tab' + (state.tab === t[0] ? ' active' : '') +
      '" data-tab="' + t[0] + '">' + t[1] + '</button>';
  }).join('');
  $all('[data-tab]', $('#tabs')).forEach(function (btn) {
    btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
  });
}
function switchTab(tab) { state.tab = tab; renderTabs(); renderPanel(); }
function renderPanel() { RENDERERS[state.tab](); }
if (hasDOM) {
  loadStore();
  renderTabs();
  renderPanel();
  initAiDialog();
}

/* 供 Node 測試匯出純函式（瀏覽器中忽略） */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { solarToLunar, lunarToSolar, computeBaZi, computeZiWei, computeAstro,
    computeChengGu, computeQiZheng, computeNumerology, computeHumanDesign, tenGod,
    dayPillarIndex, gz, hdGateLine, planetPositions, ascendantMC,
    equationOfTimeMinutes, trueSolarCorrection, applyTrueSolar, buildICS,
    baziFortuneEvents, ziweiFortuneEvents, verificationStats, fortuneTimeline,
    fiveDimension, shiftInputHours };
}
})();
