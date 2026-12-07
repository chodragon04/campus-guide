// 개설 강좌 크롤러: 수강신청시스템의 시간표 조회(로그인 불필요)에서 직전·현재·다음 학기 강좌 목록을 받아
// data/courses/<학기>.json(예: data/courses/2026-2.json)과 학기 목록 data/semesters.json으로 저장한다.
// GitHub Actions(.github/workflows/crawl-courses.yml)가 주 1회 실행한다.
//  - 현재 학기: 조회 화면의 maxYmst. 계절학기(끝자리 3·4)가 열려 있으면 직전 정규 학기를 현재 학기로 본다
//  - 직전 학기: 지난 학기는 바뀌지 않으므로 파일이 없을 때만 한 번 받는다
//  - 직전 계절학기: 직전 학기와 현재 학기 사이의 계절학기(예: 2026-1과 2026-2 사이의 2026 여름학기)도
//    열렸으면 같이 넣는다. 이것도 지난 학기라 한 번만 받는다
//  - 이번 계절학기: 현재 학기 바로 뒤의 계절학기(예: 2026-2 뒤의 2026 겨울학기)도 강좌가 올라왔으면 넣는다.
//    진행 중이거나 곧 열릴 학기라 매번 다시 받는다
//  - 다음 학기: 매번 조회해 보고 강좌가 충분히(NEXT_MIN개 이상) 올라왔을 때만 목록에 넣는다
//  - 셋 외의 오래된 학기 파일은 지운다
//  - 영어 화면용으로 수강신청시스템의 영어 표기(과목명·학과·교수·이수구분·강의실)도 함께 저장한다
//    (영어 표기가 없는 예전 파일은 지난 학기여도 한 번 다시 받는다)
//
// 시간표 조회 화면(https://for-s.seoultech.ac.kr/html/pub/schedule.jsp)은 표를 그릴 때
// /JSONMain 주소에 JSON으로 조회 조건을 보내고 JSON으로 강좌 목록을 받는다. 같은 요청을 보낸다.
//  - 먼저 조회 화면을 열어 세션 쿠키를 받아야 "need login" 오류가 나지 않는다.

import fs from "node:fs";

const HOST = "https://for-s.seoultech.ac.kr";
const PAGE = "/html/pub/schedule.jsp";
const DIR = "data/courses";
const INDEX = "data/semesters.json";
const NEXT_MIN = 200; // 다음 학기는 개설 초기에 강좌가 몇 개만 보이므로(예: 2027-1에 1개) 이만큼 올라와야 넣는다
const DAY_NIGHT = { "00500001": "주간", "00500002": "야간" };

// ---------- 세션 쿠키를 유지하며 요청 ----------

let cookie = "";

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(HOST + path, {
      ...options,
      headers: {
        "User-Agent": "Mozilla/5.0 (campus-guide student project)",
        Referer: HOST + PAGE,
        Cookie: cookie,
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(60000),
    });
  } catch (err) {
    const cause = err.cause ? ` (${err.cause.code || err.cause.message})` : "";
    throw new Error(`${err.message}${cause}`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  // 받은 쿠키를 모두 저장해 두었다가 다음 요청에 함께 보낸다 (브라우저가 하는 일)
  const jar = {};
  for (let pair of cookie.split("; ").filter((c) => c !== "")) {
    const [key, value] = pair.split(/=(.*)/s);
    jar[key] = value;
  }
  for (let setCookie of res.headers.getSetCookie()) {
    const [key, value] = setCookie.split(";")[0].split(/=(.*)/s);
    jar[key] = value;
  }
  cookie = Object.entries(jar).map(([key, value]) => `${key}=${value}`).join("; ");
  return res;
}

// ---------- 데이터 다듬기 ----------

// "수(3 ~ 4), 목(3)" → [{ day: "수", start: 3, end: 4 }, { day: "목", start: 3, end: 3 }]
// 괄호 안에 구간이 여러 개인 경우도 있다: "화(2 ~ 2, 11 ~ 13)", "화(2, 8 ~ 9)", "화(1A, 2 ~ 2)"
function parseTimes(text) {
  const slots = [];
  for (let match of (text || "").matchAll(/([월화수목금토일])\(([^)]*)\)/g)) {
    const day = match[1];
    for (let part of match[2].split(",")) {
      const numbers = part.split("~").map((n) => parseInt(n)); // "1A" → 1
      if (numbers.some((n) => isNaN(n))) continue;
      const start = numbers[0];
      const end = numbers[numbers.length - 1];
      // 같은 구간이 반복해서 적힌 경우("5A ~ 5A, 5A ~ 5A") 한 번만
      if (!slots.some((s) => s.day === day && s.start === start && s.end === end)) {
        slots.push({ day: day, start: start, end: end });
      }
    }
  }
  return slots;
}

// "다산관-316 다산관-316 " → "다산관-316" (같은 강의실이 반복되면 한 번만)
// 건물 이름에 띄어쓰기가 있는 경우도 있어서("중앙도서관 별관-103", "Techno Cube(테크노 큐브)-403")
// 공백으로 자르지 않고 "건물-호실" 단위로 찾는다
function cleanRoom(text) {
  const rooms = ((text || "").trim().match(/.+?-\S+(?=\s|$)/g) || []).map((r) => r.trim());
  return [...new Set(rooms)].join(", ");
}

// 영어 강의실 "Mirae Hall(060)-320 " → "Mirae Hall-320" (건물 번호 괄호와 빈 괄호는 뺀다)
function cleanRoomEn(text) {
  const rooms = cleanRoom(text)
    .split(", ")
    .map((room) => room.replace(/\(\)\s*/g, "").replace(/\(\d+[A-Z]?\)/g, "").trim())
    .filter(Boolean);
  return [...new Set(rooms)].join(", ");
}

function toCourse(row) {
  return {
    id: `${row.SUBJ_CD}-${row.LECT_NUMB}`,
    name: row.SUBJ_KNM,
    dept: row.MNG_LESS_NM,
    type: row.CMPT_DIV_NM, // 전필, 전선, 교필 ...
    credit: Number(row.UNIT),
    prof: row.PROF_NM || "",
    time: row.LSTM_LIST || "",
    slots: parseTimes(row.LSTM_LIST),
    room: cleanRoom(row.BLDG_COUM),
    dayNight: row.DN_DIV_NM,
    // 영어 화면용 (수강신청시스템을 영어로 설정했을 때 나오는 값)
    nameEn: row.SUBJ_ENM || "",
    deptEn: row.MNG_LESS_ENM || "",
    typeEn: row.CMPT_DIV_ENM || "",
    profEn: row.PROF_ENM || "",
    roomEn: cleanRoomEn(row.BLDG_COUM_ENM),
  };
}

// ---------- 학기 ----------

// 학교 코드 "20262" ↔ 우리 표기 "2026-2". 끝자리 1·2는 정규 학기, 3·4는 여름·겨울 계절학기
const toId = (ymst) => `${ymst.slice(0, 4)}-${ymst.slice(4)}`;
const toYmst = (id) => id.replace("-", "");
const TERM_NAMES = { 1: "1학기", 2: "2학기", 3: "여름학기", 4: "겨울학기" };
const termName = (id) => `${id.slice(0, 4)}학년도 ${TERM_NAMES[id.slice(5)]}`;

function previousRegular(id) {
  const year = Number(id.slice(0, 4));
  return id.endsWith("-2") ? `${year}-1` : `${year - 1}-2`;
}

// 정규 학기 바로 앞의 계절학기: 2학기 앞은 같은 해 여름(3), 1학기 앞은 전년도 겨울(4)
function seasonBefore(id) {
  const year = Number(id.slice(0, 4));
  return id.endsWith("-2") ? `${year}-3` : `${year - 1}-4`;
}

// 정규 학기 바로 뒤의 계절학기: 1학기 뒤는 여름(3), 2학기 뒤는 겨울(4)
function seasonAfter(id) {
  return `${id.slice(0, 4)}-${id.endsWith("-1") ? 3 : 4}`;
}

function nextRegular(id) {
  const year = Number(id.slice(0, 4));
  return id.endsWith("-1") ? `${year}-2` : `${year + 1}-1`;
}

// 한 학기의 주간·야간 전체 강좌
async function fetchSemester(id) {
  const courses = [];
  for (let code in DAY_NIGHT) {
    const res = await request("/JSONMain", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({
        fsp_action: "GridAction",
        fsp_cmd: "getScheduleGridData",
        SP_YMST: toYmst(id),
        LESS_CD: "", // 전체 학과
        DN_DIV: code,
        SUBJ_NM: "",
        LECT_DIV: "",
        DOTW_CD: "",
      }),
    });
    const data = await res.json();
    if (String(data.ErrorCode) !== "0") throw new Error(`${id} ${DAY_NIGHT[code]} 조회 실패: ${data.ErrorMsg}`);
    for (let row of data.rows || []) courses.push(toCourse(row));
  }
  courses.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return courses;
}

function save(id, courses) {
  const result = { updatedAt: new Date().toISOString(), semester: id, count: courses.length, courses: courses };
  fs.writeFileSync(`${DIR}/${id}.json`, JSON.stringify(result) + "\n"); // 파일이 커서 줄바꿈 없이 저장
  console.log(`${DIR}/${id}.json 저장 (${courses.length}개)`);
  return { id: id, name: termName(id), count: courses.length, updatedAt: result.updatedAt };
}

// 이미 받아 둔 파일을 그대로 쓸 수 있는지 (영어 표기가 들어 있는 파일만)
function hasSaved(id) {
  const file = `${DIR}/${id}.json`;
  if (!fs.existsSync(file)) return false;
  const data = JSON.parse(fs.readFileSync(file, "utf-8"));
  return data.courses.length === 0 || "nameEn" in data.courses[0];
}

function savedInfo(id) {
  const data = JSON.parse(fs.readFileSync(`${DIR}/${id}.json`, "utf-8"));
  return { id: id, name: termName(id), count: data.count, updatedAt: data.updatedAt };
}

// ---------- 실행 ----------

async function main() {
  fs.mkdirSync(DIR, { recursive: true });

  // 1) 조회 화면 열기: 세션 쿠키 받기 + 현재 조회 가능한 학기(maxYmst) 읽기
  const pageHtml = await (await request(PAGE)).text();
  for (let script of ["/js/fsp/sz_fsp_json.js.jsp", "/js/stech/lang.js.jsp"]) await request(script);
  const found = pageHtml.match(/maxYmst\s*=\s*'(\d{5})'/);
  if (!found) throw new Error("조회 가능한 학기를 찾지 못함");
  const REGULAR_TERM = { 1: "1", 2: "2", 3: "1", 4: "2" }; // 계절학기면 직전 정규 학기
  const current = toId(found[1].slice(0, 4) + REGULAR_TERM[found[1][4]]);
  if (toYmst(current) !== found[1]) console.log(`조회 가능한 학기 ${toId(found[1])}는 계절학기라 ${current}를 현재 학기로 봄`);
  const previous = previousRegular(current);
  const season = seasonBefore(current);
  const seasonNow = seasonAfter(current);
  const next = nextRegular(current);

  const semesters = [];

  // 2) 직전 학기: 이미 받아 둔 파일이 있으면 그대로
  if (hasSaved(previous)) {
    console.log(`${previous}: 이미 있음 (지난 학기는 다시 받지 않음)`);
    semesters.push(savedInfo(previous));
  } else {
    semesters.push(save(previous, await fetchSemester(previous)));
  }

  // 3) 직전 계절학기: 열렸던 경우만 (강좌가 없으면 넣지 않음), 받아 둔 파일이 있으면 그대로
  if (hasSaved(season)) {
    console.log(`${season}: 이미 있음 (지난 학기는 다시 받지 않음)`);
    semesters.push(savedInfo(season));
  } else {
    try {
      const seasonCourses = await fetchSemester(season);
      if (seasonCourses.length > 0) semesters.push(save(season, seasonCourses));
      else console.log(`${season}: 계절학기 강좌가 없어 넣지 않음`);
    } catch (err) {
      console.log(`${season}: 조회 실패라 넣지 않음 (${err.message})`);
    }
  }

  // 4) 현재 학기: 매번 새로 (수강 정정 등으로 바뀔 수 있음)
  const currentCourses = await fetchSemester(current);
  if (currentCourses.length === 0) throw new Error(`${current} 강좌가 하나도 없음`);
  semesters.push(save(current, currentCourses));

  // 5) 이번 계절학기: 강좌가 올라왔을 때만, 매번 새로
  try {
    const seasonNowCourses = await fetchSemester(seasonNow);
    if (seasonNowCourses.length > 0) semesters.push(save(seasonNow, seasonNowCourses));
    else console.log(`${seasonNow}: 계절학기 강좌가 아직 없어 넣지 않음`);
  } catch (err) {
    console.log(`${seasonNow}: 조회 실패라 넣지 않음 (${err.message})`);
  }

  // 6) 다음 학기: 강좌가 충분히 올라왔을 때만
  try {
    const nextCourses = await fetchSemester(next);
    if (nextCourses.length >= NEXT_MIN) semesters.push(save(next, nextCourses));
    else console.log(`${next}: 강좌 ${nextCourses.length}개라 아직 넣지 않음`);
  } catch (err) {
    console.log(`${next}: 조회 실패라 넣지 않음 (${err.message})`);
  }

  // 7) 학기 목록 저장(시간 순서: 직전 학기 → 그 뒤 계절학기 → 현재 → 이번 계절학기 → 다음), 목록에 없는 오래된 학기 파일 지우기
  const keep = new Set(semesters.map((s) => `${s.id}.json`));
  for (let file of fs.readdirSync(DIR)) {
    if (!keep.has(file)) {
      fs.unlinkSync(`${DIR}/${file}`);
      console.log(`${DIR}/${file} 삭제 (보관 범위 밖)`);
    }
  }
  fs.writeFileSync(INDEX, JSON.stringify({ updatedAt: new Date().toISOString(), current: current, semesters: semesters }, null, 2) + "\n");
  console.log(`${INDEX} 저장: ${semesters.map((s) => s.id).join(", ")} (현재 ${current})`);
}

main().catch((err) => {
  // 실패하면 기존 파일을 그대로 두고 Actions에 실패로 표시
  console.error(`강좌 수집 실패: ${err.message}`);
  process.exit(1);
});
