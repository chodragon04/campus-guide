// 모든 페이지 공통 스크립트

// 현재 페이지 메뉴 강조
const currentPage = document.body.dataset.page;
const menuLinks = document.querySelectorAll("#menu a");
for (let link of menuLinks) {
  if (link.dataset.key === currentPage) {
    link.classList.add("current");
    link.setAttribute("aria-current", "page"); // 화면 읽기 프로그램에 "현재 페이지"로 알림
  }
}

// 교시 → 시각: 1교시 9:00~10:00, 2교시 10:00~11:00 ... (한 교시 = 한 시간)
function periodStart(period) {
  return `${8 + period}:00`;
}

function periodEnd(period) {
  return `${9 + period}:00`;
}

// { start: 1, end: 4 } → "9:00~13:00"
function slotTime(slot) {
  return `${periodStart(slot.start)}~${periodEnd(slot.end)}`;
}

// 날짜 → "2026-12-01" (학식 데이터의 날짜 형식)
function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function todayKey() {
  return dateKey(new Date());
}

// ---------- 생활관 식사 시간 (학식·홈에서 사용) ----------

// 학기 중 평일 식사 시간 (분 단위). 주말은 시간이 달라 표시하지 않는다
const MEAL_HOURS = [
  { name: "조식", start: 7 * 60 + 30, end: 8 * 60 + 50, text: "07:30~08:50" },
  { name: "중식", start: 11 * 60 + 30, end: 13 * 60 + 30, text: "11:30~13:30" },
  { name: "석식", start: 17 * 60 + 30, end: 18 * 60 + 40, text: "17:30~18:40" },
];

// 지금 먹고 있는 식사 또는 다음 식사: { meal, now: true/false } (평일만, 석식 뒤에는 null)
function currentMeal() {
  const now = new Date();
  const day = now.getDay();
  if (day === 0 || day === 6) return null;
  const minutes = now.getHours() * 60 + now.getMinutes();
  for (let meal of MEAL_HOURS) {
    if (minutes < meal.start) return { meal: meal, now: false };
    if (minutes <= meal.end) return { meal: meal, now: true };
  }
  return null;
}

// 과목의 모든 수업 시간 → "화 9:00~13:00, 목 11:00~12:00" (영어 화면: "Tue 9:00~13:00")
function courseTime(course) {
  if (!course.slots || course.slots.length === 0) return t("시간 미정");
  return course.slots.map((slot) => `${dayName(slot.day)} ${slotTime(slot)}`).join(", ");
}

// 안내 문구 표시: type은 "success"(✓ 초록) | "error"(! 빨강) | "info"(i 남색). 글자가 비면 지운다
// 색만으로 구분하지 않도록 아이콘도 함께 (색을 구분하기 어려운 사람도 알 수 있게)
function setStatus(el, text, type) {
  el.innerText = t(text); // 서버가 보낸 안내도 영어 화면이면 사전에서 바꾼다
  el.classList.add("msg");
  el.classList.remove("is-success", "is-error", "is-info");
  if (text) el.classList.add(`is-${type || "info"}`);
}

// ---------- 대화상자 (한줄평 창, 지도 정보 창) ----------
// 열 때 포커스를 창으로 옮기고, 닫으면 창을 연 버튼으로 돌려준다.
// 다른 화면을 가리는 창(aria-modal)은 Tab이 창 안에서만 돌게 한다

// 창 안에서 Tab으로 갈 수 있는 것들
function focusableIn(container) {
  return [...container.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), textarea, select, summary")].filter(
    (el) => el.getClientRects().length > 0
  );
}

// Tab·Shift+Tab이 창 밖으로 나가려 하면 반대쪽 끝으로 보낸다
function keepFocusInside(container, event) {
  if (event.key !== "Tab") return;
  const items = focusableIn(container);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === container || !container.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !container.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

// 필터·탭 버튼의 선택 상태: 화면(active 클래스)과 화면 읽기 프로그램(aria-pressed)에 같이 표시
function setPressed(button, on) {
  button.classList.toggle("active", on);
  button.setAttribute("aria-pressed", String(on));
}

// ---------- 긴 페이지 이동 ----------

// 위에 붙는(sticky) 줄이 실제로 붙었을 때 stuck 클래스 (아래 테두리·그림자 표시용)
function watchStuck(el) {
  const update = () => {
    const sticky = getComputedStyle(el).position === "sticky";
    el.classList.toggle("stuck", sticky && el.getBoundingClientRect().top <= 0.5 && window.scrollY > 0);
  };
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
}

// 한 화면 넘게 내려가면 오른쪽 아래에 "맨 위로" 버튼
function addToTopButton() {
  const button = make("button", "to-top", "↑");
  button.type = "button";
  button.setAttribute("aria-label", t("맨 위로"));
  button.hidden = true;
  button.addEventListener("click", () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    document.querySelector("#content").focus({ preventScroll: true }); // 키보드로 눌렀을 때 포커스도 맨 위로
  });
  document.body.appendChild(button);
  const update = () => {
    button.hidden = window.scrollY < window.innerHeight;
  };
  window.addEventListener("scroll", update, { passive: true });
  update();
}

// 태그 하나 만들기 (글자는 innerText로 넣어 데이터가 HTML로 해석되지 않게 한다)
// 영어 화면이면 글자를 사전에서 찾아 바꾼다 (사전에 없는 글자는 그대로)
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.innerText = t(text);
  return el;
}

// 학식 메뉴 이름: 영어 화면에서는 한글 아래에 로마자 표기 (예: 순두부찌개 / sundubujjigae)
// 메뉴는 매일 바뀌어 사람이 번역할 수 없어서, 식당에서 한글 메뉴판과 맞춰 읽을 수 있게 한다
function makeFoodText(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.appendChild(document.createTextNode(text));
  if (EN_MODE && /[가-힣]/.test(text)) {
    const roman = makeRaw("span", "romanized", romanize(text));
    roman.lang = "ko-Latn";
    el.appendChild(roman);
  }
  el.setAttribute("translate", "no");
  return el;
}

// 사용자가 쓴 글(닉네임·한줄평)을 넣는 태그: 번역하지 않는다
function makeRaw(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.innerText = text;
  el.setAttribute("translate", "no");
  return el;
}

// ---------- 건물 정보 (건물·시설 페이지 카드와 지도 정보 창에서 같이 사용) ----------

const FACILITY_LABELS = {
  cafe: "카페",
  food: "식당",
  store: "매점",
  atm: "ATM",
  print: "증명서·복사",
  bank: "은행·우체국",
  health: "보건",
  etc: "기타",
};

// 입주 대학·부서 이름 (부서 "생활관"은 건물 종류 "생활관"과 영어 이름이 달라서 따로 찾는다)
function memberName(name) {
  return EN_MODE && EN[`입주:${name}`] ? EN[`입주:${name}`] : t(name);
}

// 번호·이름·종류, 층, 편의시설 태그, 입주 대학·부서(접기)를 담은 요소
function makeBuildingInfo(building, categoryNames) {
  const box = make("div", "building-info");

  const head = make("div", "card-head");
  head.appendChild(make("span", "no", String(building.no)));
  head.appendChild(make("h2", "", buildingName(building)));
  head.appendChild(make("span", `tag cat-${building.category}`, categoryNames[building.category]));
  box.appendChild(head);

  if (building.floors) box.appendChild(make("p", "floors", floorsText(building.floors)));

  // 편의시설 태그 (종류는 테두리 색으로 구분)
  if (building.facilities) {
    const ul = make("ul", "facilities");
    for (let facility of building.facilities) {
      ul.appendChild(make("li", `fac fac-${facility.type}`, facility.name));
    }
    box.appendChild(ul);
  }

  // 입주 대학·부서는 길어서 접어 둔다
  const members = (building.colleges || []).concat(building.offices || []);
  if (members.length > 0) {
    const details = make("details", "members");
    details.appendChild(make("summary", "", t("입주 대학·부서 ({n})", { n: members.length })));
    details.appendChild(make("p", "", members.map(memberName).join(", ")));
    box.appendChild(details);
  }
  return box;
}

// ---------- 서버 API (서버가 없으면 정적 JSON 파일로 대신) ----------

// Render 서버에서는 api/... 가 응답하고, GitHub Pages처럼 파일만 있는 곳에서는 404가 난다.
// 그때는 같은 내용을 담은 data/*.json 파일을 대신 불러온다.
function fetchJson(apiUrl, fallbackUrl) {
  return fetch(apiUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .catch(() => fetch(fallbackUrl).then((res) => res.json()));
}

// ---------- 강의실 → 건물 연결 ----------

let buildingsPromise = null;

// 건물 목록은 한 번만 불러와서 재사용
function loadBuildings() {
  if (!buildingsPromise) {
    buildingsPromise = fetch("data/buildings.json")
      .then((res) => res.json())
      .then((data) => data.buildings)
      .catch(() => []);
  }
  return buildingsPromise;
}

// "미래관-320" → 미래관 건물. 이름이나 다른 이름(aliases)이 "이름-"으로 시작하는 건물을 찾는다
function findBuildingByRoom(buildings, room) {
  let found = null;
  let foundLength = 0;
  for (let building of buildings) {
    for (let name of [building.name].concat(building.aliases || [])) {
      // 더 긴 이름을 우선 ("중앙도서관 별관-103"이 "중앙도서관"보다 "중앙도서관 별관"에 맞도록)
      if (room.startsWith(name + "-") && name.length > foundLength) {
        found = building;
        foundLength = name.length;
      }
    }
  }
  return found;
}

// 강의실 이름의 건물 부분만 영어로: "청운관(남관)-326" → "Chungwoon Hall-326"
function roomInEnglish(room, building) {
  const number = room.slice(room.lastIndexOf("-") + 1);
  return `${buildingShortName(building)}-${number}`;
}

// "미래관-320, 다산관-101" → 강의실마다 지도 링크(map.html?b=건물ID)를 붙인 요소
function makeRoomLinks(roomText, buildings) {
  const span = make("span", "rooms");
  if (!roomText) {
    span.innerText = t("강의실 미정");
    return span;
  }
  // 강의실 사이 구분자는 ", " (건물 이름 안에는 쉼표가 없다)
  roomText.split(", ").forEach((room, index) => {
    if (index > 0) span.appendChild(document.createTextNode(", "));
    const building = findBuildingByRoom(buildings, room);
    if (building) {
      // 영어 화면: "미래관-320" → "Mirae Hall-320"
      const a = make("a", "room-link", EN_MODE ? roomInEnglish(room, building) : room);
      a.href = `map.html?b=${building.id}`;
      a.title = t("{name} 위치 보기", { name: buildingName(building) });
      span.appendChild(a);
    } else {
      span.appendChild(document.createTextNode(room));
    }
  });
  return span;
}

// ---------- 로그인 상태와 내 시간표 ----------

// JSON으로 보내고 JSON으로 받기 (회원·시간표 API용)
function sendJson(method, url, body) {
  return fetch(url, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  }).then((res) =>
    res
      .json()
      .catch(() => ({}))
      .then((data) => ({ ok: res.ok, status: res.status, data: data }))
  );
}

let mePromise = null;

// 지금 로그인한 사람: { accounts, user }
// accounts가 false면 회원 기능이 없는 곳(GitHub Pages, DB 미연결)
function getMe() {
  if (!mePromise) {
    mePromise = fetch("api/auth/me")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .catch(() => ({ accounts: false, user: null }));
  }
  return mePromise;
}

// 헤더 오른쪽에 "로그인" 또는 "아이디 · 로그아웃" 표시
function setupAuthMenu() {
  getMe().then((me) => {
    if (!me.accounts) return;
    const box = make("div", "auth-menu");
    if (me.user) {
      // 친구 페이지 링크 (받은 친구 신청이 있으면 숫자 표시)
      const friends = make("a", "auth-friends", "친구");
      friends.href = "friends.html";
      if (currentPage === "friends") {
        friends.classList.add("current");
        friends.setAttribute("aria-current", "page");
      }
      if (me.user.friendRequests > 0) friends.appendChild(make("span", "badge", String(me.user.friendRequests)));
      box.appendChild(friends);
      // 아이디를 누르면 계정 설정(비밀번호 변경)
      const account = makeRaw("a", "auth-user", me.user.nickname || me.user.username);
      account.href = "settings.html";
      account.title = t("계정 설정");
      if (currentPage === "settings") {
        account.classList.add("current");
        account.setAttribute("aria-current", "page");
      }
      box.appendChild(account);
      const logout = make("button", "auth-button", "로그아웃");
      logout.addEventListener("click", () => {
        sendJson("POST", "api/auth/logout").then(() => location.reload());
      });
      box.appendChild(logout);
    } else if (currentPage !== "login") {
      const login = make("a", "auth-button", "로그인");
      // 로그인 후 지금 보던 페이지로 돌아오도록
      const here = location.pathname.split("/").pop() || "index.html";
      login.href = `login.html?next=${encodeURIComponent(here + location.search)}`;
      box.appendChild(login);
    }
    document.querySelector("#site-header").appendChild(box);
  });
}

setupAuthMenu();

// 로그인 상태가 바뀌었을 때(가입·복구 직후) 헤더를 다시 그린다
function refreshAuthMenu() {
  mePromise = null;
  const old = document.querySelector(".auth-menu");
  if (old) old.remove();
  setupAuthMenu();
}

// 내 시간표: 로그인했으면 서버(DB)에, 아니면 이 브라우저(localStorage)에 저장
// ---------- 학기와 내 시간표 ----------
// 강좌는 직전·현재·다음 학기를 모아 두고(data/semesters.json), 시간표도 학기마다 따로 저장한다

let semestersPromise = null;

// { current: "2026-2", semesters: [{ id, name, count, updatedAt }, ...] }
function loadSemesters() {
  if (!semestersPromise) semestersPromise = fetchJson("api/courses/info", "data/semesters.json");
  return semestersPromise;
}

// 학기를 안 정했으면 현재 학기
function resolveSemester(semester) {
  return semester ? Promise.resolve(semester) : loadSemesters().then((info) => info.current);
}

// 로그인하지 않았을 때 쓰는 브라우저 저장소. 학기마다 키가 다르다 ("campus-guide-timetable:2026-2")
const LOCAL_TIMETABLE_KEY = "campus-guide-timetable";
const OLD_SEMESTER = "2026-2"; // 학기별 저장 전에는 키가 하나였고, 그때 담은 과목은 모두 2026-2학기 것

function localKey(semester) {
  return `${LOCAL_TIMETABLE_KEY}:${semester}`;
}

function loadLocalCourses(semester) {
  try {
    // 예전 키에 담아 둔 과목은 2026-2학기 키로 옮긴다
    const old = localStorage.getItem(LOCAL_TIMETABLE_KEY);
    if (old !== null) {
      if (localStorage.getItem(localKey(OLD_SEMESTER)) === null) localStorage.setItem(localKey(OLD_SEMESTER), old);
      localStorage.removeItem(LOCAL_TIMETABLE_KEY);
    }
    return JSON.parse(localStorage.getItem(localKey(semester))) || [];
  } catch {
    return [];
  }
}

function saveLocalCourses(semester, courses) {
  try {
    if (courses.length === 0) localStorage.removeItem(localKey(semester));
    else localStorage.setItem(localKey(semester), JSON.stringify(courses));
  } catch {
    // 저장소를 쓸 수 없는 브라우저(일부 시크릿 창)는 이번 방문 동안만 유지
  }
}

// 한 학기의 내 시간표: { semester, courses, where: "server" | "local" } (학기를 안 적으면 현재 학기)
function loadMyCourses(semester) {
  return Promise.all([resolveSemester(semester), getMe()]).then(([sem, me]) => {
    if (!me.user) return { semester: sem, courses: loadLocalCourses(sem), where: "local" };
    return fetch(`api/timetable?semester=${encodeURIComponent(sem)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => ({ semester: sem, courses: data.courses, where: "server" }));
  });
}

// 친구 이름 표시: 닉네임이 있으면 닉네임, 없으면 아이디
function displayName(person) {
  return person.nickname || person.username;
}

// 함께 듣는 친구: 강좌 ID → 그 강좌를 같이 듣는 친구 이름 목록 (로그인하지 않았으면 빈 Map, 학기를 안 적으면 현재 학기)
function loadClassmates(semester) {
  return Promise.all([resolveSemester(semester), getMe()]).then(([sem, me]) => {
    const classmates = new Map();
    if (!me.user) return classmates;
    return fetch(`api/friends?semester=${encodeURIComponent(sem)}`)
      .then((res) => (res.ok ? res.json() : { friends: [] }))
      .then((data) => {
        for (let friend of data.friends) {
          for (let id of friend.sharedCourseIds) {
            if (!classmates.has(id)) classmates.set(id, []);
            classmates.get(id).push(displayName(friend));
          }
        }
        return classmates;
      })
      .catch(() => classmates);
  });
}

// 복구 코드 안내 상자: 코드는 이때 한 번만 보여 주므로 저장했다고 체크해야 다음으로 넘어간다
function makeRecoveryCodeBox(code, doneText, onDone) {
  const box = make("section", "recovery-box");
  box.appendChild(make("h2", "", "복구 코드"));
  box.appendChild(
    make("p", "", "비밀번호를 잊었을 때 이 코드로 재설정할 수 있어요. 다시 보여 드릴 수 없으니 캡처하거나 안전한 곳에 적어 두세요.")
  );
  box.appendChild(make("p", "recovery-code", code));

  const copy = make("button", "btn secondary big recovery-copy", "코드 복사");
  copy.type = "button";
  copy.addEventListener("click", () => {
    navigator.clipboard.writeText(code).then(() => (copy.innerText = t("복사했습니다")));
  });
  box.appendChild(copy);

  const label = make("label", "recovery-check");
  const check = make("input");
  check.type = "checkbox";
  label.appendChild(check);
  label.appendChild(document.createTextNode(t(" 복구 코드를 저장했습니다")));
  box.appendChild(label);

  const done = make("button", "btn big recovery-done", doneText);
  done.type = "button";
  done.disabled = true;
  check.addEventListener("change", () => (done.disabled = !check.checked));
  done.addEventListener("click", onDone);
  box.appendChild(done);
  return box;
}
