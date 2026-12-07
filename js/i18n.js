// 영어 화면 (외국인 학생·방문자용)
//  - 한국어 문장을 그대로 사전 키로 쓰고, 영어 화면일 때만 사전에서 찾아 바꾼다 (사전에 없으면 한국어 그대로)
//  - html에 적힌 글자는 페이지를 열 때 한 번 바꾸고(translatePage), 스크립트가 만드는 글자는 make()·setStatus()·t()가 바꾼다
//  - 사용자가 쓴 글(닉네임·한줄평)은 번역하지 않는다 (translate="no" 또는 makeRaw)
//  - 데이터: 건물 이름은 "Dasan Hall (다산관)", 강좌는 수강신청시스템의 영어 표기, 학식 메뉴는 한글 + 로마자
//  - 언어는 헤더의 EN / 한국어 버튼으로 바꾸고, 이 브라우저에 기억한다 (주소에 ?lang=en 으로도 가능)

const LANG_KEY = "cg.lang";

function detectLang() {
  const fromUrl = new URLSearchParams(location.search).get("lang");
  if (fromUrl === "en" || fromUrl === "ko") {
    try {
      localStorage.setItem(LANG_KEY, fromUrl);
    } catch {}
    return fromUrl;
  }
  try {
    return localStorage.getItem(LANG_KEY) === "en" ? "en" : "ko";
  } catch {
    return "ko";
  }
}

const LANG = detectLang();
const EN_MODE = LANG === "en";
document.documentElement.lang = LANG;

function setLang(lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {}
  // 주소에 ?lang=이 남아 있으면 지우고 다시 연다 (모든 글자를 새 언어로 다시 그리기)
  const url = new URL(location.href);
  url.searchParams.delete("lang");
  location.replace(url.toString());
}

// 번역: t("{name}님의 오늘", { name: "앨리스" }) → 영어 화면이면 "Alice's day" 꼴
function t(text, vars) {
  if (text === undefined || text === null) return "";
  let out = String(text);
  if (EN_MODE && Object.prototype.hasOwnProperty.call(EN, out)) out = EN[out];
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, key) => (key in vars ? String(vars[key]) : m));
  if (EN_MODE && vars) out = singular(out);
  return out;
}

// 영어에서 숫자가 1이면 단수형으로 (1 friends → 1 friend)
const SINGULAR = { friends: "friend", places: "place", reviews: "review", courses: "course", credits: "credit", stars: "star" };
function singular(text) {
  return text.replace(/(^|[^\d.])1 (friends|places|reviews|courses|credits|stars)\b/g, (m, pre, word) => pre + "1 " + SINGULAR[word]);
}

// 앞뒤 공백은 두고 가운데 글자만 사전에서 찾기
function translateText(text) {
  const trimmed = text.trim();
  if (!trimmed || !Object.prototype.hasOwnProperty.call(EN, trimmed)) return text;
  return text.replace(trimmed, EN[trimmed]);
}

// html에 적힌 글자와 속성(placeholder, aria-label, title, alt) 바꾸기
function translatePage(root) {
  if (!EN_MODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest("script, style, [translate='no']")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (let node of nodes) {
    // 헤더 메뉴는 휴대폰 한 줄에 들어가도록 짧은 이름 ("메뉴:캠퍼스 지도" → "Map")
    const menuKey = `메뉴:${node.nodeValue.trim()}`;
    if (node.parentElement.closest("#menu") && Object.prototype.hasOwnProperty.call(EN, menuKey)) node.nodeValue = EN[menuKey];
    else node.nodeValue = translateText(node.nodeValue);
  }
  for (let el of root.querySelectorAll("[placeholder], [aria-label], [title], [alt]")) {
    if (el.closest("[translate='no']")) continue;
    for (let attr of ["placeholder", "aria-label", "title", "alt"]) {
      if (el.hasAttribute(attr)) el.setAttribute(attr, translateText(el.getAttribute(attr)));
    }
  }
  // 탭 제목: "캠퍼스 지도 | 과기대 캠퍼스 가이드"
  document.title = document.title
    .split(" | ")
    .map((part) => translateText(part))
    .join(" | ");
}

// ---------- 데이터 표시 ----------

// 건물 이름: 영어 화면에서는 "Dasan Hall (다산관)" (학교 안 표지판의 한글과 맞춰 볼 수 있게)
function buildingName(building) {
  if (!EN_MODE) return building.name;
  const en = t(building.name);
  return en === building.name ? building.name : `${en} (${building.name})`;
}

// 영어 이름만 (핀 이름표처럼 짧아야 하는 곳)
function buildingShortName(building) {
  return t(building.name);
}

// "지하 1층 ~ 지상 7층" → "B1 – 7F"
function floorsText(floors) {
  if (!EN_MODE || !floors) return floors;
  return floors
    .replace(/지하\s*(\d+)층/g, "B$1")
    .replace(/지상\s*(\d+)층/g, "$1F")
    .replace(/\s*~\s*/g, " – ");
}

// 학기 이름: "2026-2" → "2026학년도 2학기" / "Fall 2026"
const TERM_EN = { 1: "Spring", 2: "Fall", 3: "Summer Session", 4: "Winter Session" };
function semesterName(semester) {
  if (!EN_MODE) return semester.name;
  const [year, term] = semester.id.split("-");
  return `${TERM_EN[term] || term} ${year}`;
}

// 요일 한 글자 → 영어 세 글자
const DAY_EN = { 월: "Mon", 화: "Tue", 수: "Wed", 목: "Thu", 금: "Fri", 토: "Sat", 일: "Sun" };
function dayName(day) {
  return EN_MODE ? DAY_EN[day] || day : day;
}

// 날짜·시각 표시
function formatDate(date) {
  return new Date(date).toLocaleDateString(EN_MODE ? "en-US" : "ko-KR");
}
function formatDateTime(date) {
  return new Date(date).toLocaleString(EN_MODE ? "en-US" : "ko-KR");
}

// 값: 3,900원 / ₩3,900
function priceText(price) {
  return EN_MODE ? `₩${price.toLocaleString("en-US")}` : `${price.toLocaleString()}원`;
}

// 강좌: 수강신청시스템의 영어 표기가 있으면 그것 (예전 데이터는 한글 그대로)
function courseName(course) {
  return (EN_MODE && course.nameEn) || course.name;
}
function courseProf(course) {
  if (EN_MODE) return course.profEn || course.prof || "TBA";
  return course.prof || "교수 미정";
}
function courseDept(course) {
  return (EN_MODE && course.deptEn) || course.dept;
}
function courseType(course) {
  return (EN_MODE && course.typeEn) || course.type;
}
function courseRoomText(course) {
  if (EN_MODE) return course.roomEn || course.room || "Room TBA";
  return course.room || "강의실 미정";
}

// ---------- 한글 → 로마자 (국어의 로마자 표기법, 학식 메뉴용) ----------
// 글자마다 옮기고, 받침 뒤에 ㅇ으로 시작하는 글자가 오면 받침을 다음 글자로 넘겨 읽는다 (볶음 → bokkeum)
// 콧소리되기 같은 다른 소리 바뀜은 따르지 않는다 (국물 → gukmul, 표준은 gungmul)
const RR_INITIAL = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
const RR_VOWEL = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"];
const RR_FINAL = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"];
// 받침이 다음 글자의 첫소리로 넘어갈 때 (ㅇ 받침은 넘어가지 않음)
const RR_FINAL_CARRY = ["", "g", "kk", "ks", "n", "nj", "nh", "d", "r", "lg", "lm", "lb", "ls", "lt", "lp", "lh", "m", "b", "ps", "s", "ss", "", "j", "ch", "k", "t", "p", "h"];

function romanize(text) {
  const chars = [...String(text)];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) {
      out += chars[i];
      continue;
    }
    const initial = Math.floor(code / 588);
    const vowel = Math.floor((code % 588) / 28);
    const final = code % 28;
    // 앞 글자의 받침이 넘어왔으면 ㅇ 첫소리 자리에 그 소리
    out += RR_INITIAL[initial] + RR_VOWEL[vowel];
    const next = chars[i + 1] ? chars[i + 1].charCodeAt(0) - 0xac00 : -1;
    const nextStartsWithVowel = next >= 0 && next <= 11171 && Math.floor(next / 588) === 11;
    if (final === 0) continue;
    if (nextStartsWithVowel && final !== 21) out += RR_FINAL_CARRY[final];
    else if (final === 8 && next >= 0 && next <= 11171 && Math.floor(next / 588) === 5) out += "l"; // ㄹㄹ → ll
    else out += RR_FINAL[final];
  }
  return out;
}

// ---------- 헤더의 언어 버튼 ----------

function addLangToggle() {
  const header = document.querySelector("#site-header");
  if (!header) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lang-toggle";
  button.lang = EN_MODE ? "ko" : "en";
  button.innerText = EN_MODE ? "한국어" : "EN";
  button.setAttribute("aria-label", EN_MODE ? "한국어로 보기" : "View in English");
  button.addEventListener("click", () => setLang(EN_MODE ? "ko" : "en"));
  header.appendChild(button);
}

translatePage(document.body);
addLangToggle();
