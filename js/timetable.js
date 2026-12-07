// timetable.html: 내 시간표
//  - 직전·현재·다음 학기 강좌(GitHub Actions가 수강신청시스템에서 수집)에서 과목을 검색해 담는다
//  - 학기마다 시간표가 따로 있다. timetable.html?semester=2026-1 처럼 학기를 고르고, 안 적으면 현재 학기
//  - 로그인하면 담은 과목을 서버(DB)에 저장해 어느 기기에서든 같은 시간표가 보이고,
//    로그인하지 않으면 이 브라우저(localStorage)에 저장한다
//  - timetable.html?friend=아이디 로 열면 친구의 시간표를 읽기 전용으로 보여 준다 (서로 친구일 때만)

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const COLORS = ["#dbe8ff", "#ffe3d6", "#dff5e1", "#fff2c7", "#eadcff", "#ffd9e6", "#d6f3f5", "#e8e8e8"];

const searchInput = document.querySelector("#course-search");
const searchResults = document.querySelector("#search-results");
const message = document.querySelector("#message");
const timetable = document.querySelector("#timetable");
const courseList = document.querySelector("#course-list");

let allCourses = []; // 서버 없이 열었을 때만 사용 (전체 강좌)
let buildings = []; // 강의실 → 지도 링크용
let classmates = new Map(); // 강좌 ID → 함께 듣는 친구 아이디들 (로그인했을 때)
let myCourses = [];
let savedWhere = "local"; // "server"(로그인) 또는 "local"

const params = new URLSearchParams(location.search);
const friendName = params.get("friend"); // 친구 시간표 보기일 때 친구 아이디
let semester = null; // 보고 있는 학기 ("2026-2")
let alsoMine = new Set(); // 친구 시간표 보기: 나도 듣는 강좌 ID

// ---------- 저장 / 불러오기 ----------

// 담은 과목 저장: 로그인했으면 서버에 강좌 ID 목록을 보내고, 아니면 브라우저에 저장
function saveCourses() {
  if (savedWhere === "local") {
    saveLocalCourses(semester, myCourses);
    return;
  }
  sendJson("PUT", "api/timetable", { semester: semester, courseIds: myCourses.map((c) => c.id) }).then((result) => {
    if (!result.ok) {
      showMessage(result.data.error || "시간표를 저장하지 못했습니다. 다시 시도해 주세요.", "error");
      return;
    }
    refreshClassmates(); // 새로 담은 과목을 듣는 친구가 있는지 다시 확인
  });
}

// type: "success" | "error" | "info" (공통 setStatus)
function showMessage(text, type) {
  setStatus(message, text, type);
}

// ---------- 담기 / 빼기 ----------

// 두 과목의 시간이 겹치는지 확인
function overlaps(a, b) {
  for (let s1 of a.slots) {
    for (let s2 of b.slots) {
      if (s1.day === s2.day && s1.start <= s2.end && s2.start <= s1.end) return true;
    }
  }
  return false;
}

function addCourse(course) {
  if (myCourses.some((c) => c.id === course.id)) {
    showMessage(t("{name}은(는) 이미 담았습니다.", { name: courseName(course) }), "info");
    return;
  }
  const conflict = myCourses.find((c) => overlaps(c, course));
  if (conflict) {
    showMessage(t("{name}과(와) 시간이 겹쳐서 담을 수 없습니다.", { name: courseName(conflict) }), "error");
    return;
  }
  myCourses.push(course);
  saveCourses();
  showMessage(t("{name}을(를) 담았습니다.", { name: courseName(course) }), "success");
  render();
}

function removeCourse(id) {
  myCourses = myCourses.filter((c) => c.id !== id);
  saveCourses();
  showMessage("");
  render();
}

// ---------- 검색 ----------

const LIMIT = 30;
let searchTimer = null;
let latestKeyword = "";
let noServer = false; // API가 한 번 실패하면(서버 없음) 다음부터 바로 브라우저에서 검색

// 서버 없이(GitHub Pages) 열었을 때만 쓰는 방법: 전체 강좌 파일을 받아 브라우저에서 검색
function searchLocally(keyword) {
  const load = allCourses.length > 0
    ? Promise.resolve()
    : fetch(`data/courses/${semester}.json`).then((res) => res.json()).then((data) => (allCourses = data.courses));
  return load.then(() => {
    const fields = (c) => [c.name, c.prof, c.nameEn || "", c.profEn || ""].join(" ").toLowerCase();
    const found = allCourses.filter((c) => fields(c).includes(keyword));
    const startsWith = (c) => Number(c.name.toLowerCase().startsWith(keyword));
    found.sort((a, b) => startsWith(b) - startsWith(a));
    return { total: found.length, courses: found.slice(0, LIMIT) };
  });
}

// 서버 API로 검색: 서버가 검색해서 결과 30개만 보내 준다 (실패하면 브라우저에서 검색)
function searchCourses(keyword) {
  if (noServer) return searchLocally(keyword);
  return fetch(`api/courses?q=${encodeURIComponent(keyword)}&limit=${LIMIT}&semester=${encodeURIComponent(semester)}`)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .catch(() => {
      noServer = true;
      return searchLocally(keyword);
    });
}

function showResults(result) {
  searchResults.innerHTML = "";
  if (result.courses.length === 0) {
    searchResults.appendChild(make("li", "notice", "검색 결과가 없습니다."));
    return;
  }
  for (let course of result.courses) {
    const li = make("li", "result");
    const info = make("div");
    info.appendChild(make("strong", "", courseName(course)));
    info.appendChild(make("span", "meta", ` ${courseDept(course)} · ${courseType(course)} · ${t("{credit}학점", { credit: course.credit })}`));
    info.appendChild(make("p", "meta", `${courseProf(course)} · ${courseTime(course)} · ${courseRoomText(course)}`));
    const button = make("button", "btn secondary", "담기");
    button.addEventListener("click", () => addCourse(course));
    li.appendChild(info);
    li.appendChild(button);
    searchResults.appendChild(li);
  }
  if (result.total > LIMIT) {
    searchResults.appendChild(
      make("li", "notice", t("{total}개 중 {limit}개만 표시합니다. 검색어를 더 자세히 입력하세요.", { total: result.total, limit: LIMIT }))
    );
  }
}

function search(keyword) {
  keyword = keyword.trim().toLowerCase(); // 영어 과목명은 대소문자 구분 없이 ("database" → "Database")
  latestKeyword = keyword;
  if (keyword.length < 2) {
    searchResults.innerHTML = "";
    return;
  }
  searchCourses(keyword).then((result) => {
    // 응답이 늦게 온 예전 검색어의 결과는 버린다
    if (keyword === latestKeyword) showResults(result);
  });
}

// 글자를 칠 때마다 요청하지 않도록, 입력이 0.2초 멈추면 검색
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => search(searchInput.value), 200);
});

// ---------- 시간표 그리기 ----------

// 휴대폰(600px 이하): 한 주를 그대로 보여 주되 칸이 좁으므로 블록에는 과목명과 줄인 강의실만 넣고,
// 블록을 누르면 아래에서 올라오는 상세 창(교수·시간·강의실 지도 링크·함께 듣는 친구·빼기)을 연다
const narrowScreen = window.matchMedia("(max-width: 600px)");
narrowScreen.addEventListener("change", () => {
  closeSheet();
  render();
});

// "미래관-320" → "미래320", "다빈치관-402, 다빈치관-403" → "다빈치402 외"
// 영어 화면: "Mirae 320", "Davinci 402 +"
function shortRoom(roomText) {
  if (!roomText) return "";
  const rooms = roomText.split(",").map((r) => r.trim());
  const match = rooms[0].match(/^(.+?)-(\S+)$/);
  if (!match) return rooms[0];
  const more = rooms.length > 1 ? t(" 외") : "";
  const found = EN_MODE ? findBuildingByRoom(buildings, rooms[0]) : null;
  if (found) {
    const english = buildingShortName(found).replace(/\s*\(.*\)/, "").replace(/ (Hall|Dormitory|Building)$/, "");
    return `${english} ${match[2]}${more}`;
  }
  const building = match[1].replace(/\(.*\)/, "").replace(/\s/g, "").replace(/관$/, "").slice(0, 4);
  return `${building}${match[2]}${more}`;
}

function drawTimetable() {
  timetable.innerHTML = "";
  const compact = narrowScreen.matches;
  timetable.classList.toggle("compact", compact);

  // 토·일 수업이 있을 때만 주말 칸 표시, 시간은 최소 9교시(17시)까지
  const usedDays = myCourses.flatMap((c) => c.slots.map((s) => s.day));
  const dayCount = usedDays.includes("일") ? 7 : usedDays.includes("토") ? 6 : 5;
  const lastPeriod = Math.max(9, ...myCourses.flatMap((c) => c.slots.map((s) => s.end)));
  const today = ["일", "월", "화", "수", "목", "금", "토"][new Date().getDay()];
  timetable.style.gridTemplateColumns = `${compact ? 22 : 52}px repeat(${dayCount}, 1fr)`;

  // 머리줄(요일)과 시간 칸 (한 줄 = 한 교시). 휴대폰은 "9:00" 대신 "9"
  timetable.appendChild(make("div", "corner"));
  for (let d = 0; d < dayCount; d++) {
    timetable.appendChild(make("div", DAYS[d] === today ? "day-head today" : "day-head", DAYS[d]));
  }
  for (let p = 1; p <= lastPeriod; p++) {
    const label = make("div", "period", compact ? String(8 + p) : periodStart(p));
    label.style.gridRow = p + 1;
    timetable.appendChild(label);
    for (let d = 0; d < dayCount; d++) {
      const cell = make("div", "cell");
      cell.style.gridRow = p + 1;
      cell.style.gridColumn = d + 2;
      timetable.appendChild(cell);
    }
  }

  // 과목 블록: grid-row로 시작 교시부터 끝 교시까지 차지
  myCourses.forEach((course, index) => {
    for (let slot of course.slots) {
      const block = make("div", "class-block");
      block.style.gridColumn = DAYS.indexOf(slot.day) + 2;
      block.style.gridRow = `${slot.start + 1} / ${slot.end + 2}`;
      block.style.backgroundColor = COLORS[index % COLORS.length];
      block.appendChild(make("strong", "", courseName(course)));
      const friends = classmates.get(course.id);

      if (compact) {
        block.appendChild(make("span", "block-room", shortRoom(course.room)));
        if (friendName ? alsoMine.has(course.id) : friends) block.appendChild(make("span", "block-dot"));
        // 누르면 상세 창 (키보드로도 열 수 있게 버튼 역할)
        block.tabIndex = 0;
        block.setAttribute("role", "button");
        block.setAttribute(
          "aria-label",
          t("{name}, {day} {time}, 자세히 보기", { name: courseName(course), day: dayName(slot.day), time: slotTime(slot) })
        );
        block.addEventListener("click", () => openSheet(course, block));
        block.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openSheet(course, block);
          }
        });
      } else {
        block.appendChild(makeRoomLinks(course.room, buildings));
        if (friendName) {
          if (alsoMine.has(course.id)) block.appendChild(make("span", "classmates", "나도 들음"));
        } else if (friends) {
          const badge = make("span", "classmates", t("친구 {n}명", { n: friends.length }));
          badge.title = t("함께 듣는 친구: {names}", { names: friends.join(", ") });
          block.appendChild(badge);
        }
      }
      timetable.appendChild(block);
    }
  });
}

// ---------- 휴대폰: 과목 상세 창 (아래에서 올라오는 대화상자) ----------

const sheetBackdrop = make("div", "sheet-backdrop");
const sheet = make("div", "course-sheet");
sheet.setAttribute("role", "dialog");
sheet.setAttribute("aria-modal", "true");
sheet.setAttribute("aria-labelledby", "sheet-title");
sheet.tabIndex = -1;
document.body.appendChild(sheetBackdrop);
document.body.appendChild(sheet);
let sheetOpener = null; // 창을 닫으면 포커스를 돌려줄 블록

sheetBackdrop.addEventListener("click", closeSheet);

function openSheet(course, opener) {
  sheetOpener = opener;
  sheet.innerHTML = "";
  sheet.appendChild(make("div", "sheet-grab"));
  const close = make("button", "btn-close sheet-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", t("닫기"));
  close.addEventListener("click", closeSheet);
  sheet.appendChild(close);

  const title = make("h2", "", courseName(course));
  title.id = "sheet-title";
  sheet.appendChild(title);
  sheet.appendChild(make("p", "sheet-meta", `${courseTime(course)} · ${courseProf(course)} · ${t("{credit}학점", { credit: course.credit })}`));
  const rooms = make("p", "sheet-rooms");
  rooms.appendChild(makeRoomLinks(course.room, buildings));
  sheet.appendChild(rooms);

  const friends = classmates.get(course.id);
  if (friendName) {
    if (alsoMine.has(course.id)) sheet.appendChild(make("p", "classmates", "나도 듣는 수업"));
  } else if (friends) {
    sheet.appendChild(makeRaw("p", "classmates", t("함께 듣는 친구: {names}", { names: friends.join(", ") })));
  }

  const actions = make("div", "sheet-actions");
  const firstRoom = (course.room || "").split(",")[0].trim();
  const building = firstRoom ? findBuildingByRoom(buildings, firstRoom) : null;
  if (building) {
    const map = make("a", "btn big sheet-button", "지도에서 보기");
    map.href = `map.html?b=${encodeURIComponent(building.id)}`;
    actions.appendChild(map);
  }
  if (!friendName) {
    const remove = make("button", "btn big secondary sheet-button", "시간표에서 빼기");
    remove.type = "button";
    remove.addEventListener("click", () => {
      closeSheet();
      removeCourse(course.id);
      showMessage(t("{name}을(를) 뺐습니다.", { name: courseName(course) }), "success");
    });
    actions.appendChild(remove);
  }
  if (actions.children.length > 0) sheet.appendChild(actions);

  sheetBackdrop.classList.add("open");
  sheet.classList.add("open");
  document.body.classList.add("sheet-open"); // 뒤 화면 스크롤 막기
  sheet.focus();
}

function closeSheet() {
  if (!sheet.classList.contains("open")) return;
  sheet.classList.remove("open");
  sheetBackdrop.classList.remove("open");
  document.body.classList.remove("sheet-open");
  if (sheetOpener && sheetOpener.isConnected) sheetOpener.focus();
  sheetOpener = null;
}

// Esc로 닫기, Tab은 창 안에서만 돌게
document.addEventListener("keydown", (event) => {
  if (!sheet.classList.contains("open")) return;
  if (event.key === "Escape") {
    closeSheet();
    return;
  }
  if (event.key !== "Tab") return;
  const items = [...sheet.querySelectorAll("a[href], button")];
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

function drawList() {
  courseList.innerHTML = "";
  let credits = 0;
  for (let course of myCourses) {
    credits += course.credit;
    const li = make("li");
    const text = make("span", "", `${courseName(course)} (${courseProf(course)}) · ${courseTime(course)} · `);
    text.appendChild(makeRoomLinks(course.room, buildings));
    const friends = classmates.get(course.id);
    if (friendName) {
      if (alsoMine.has(course.id)) text.appendChild(make("span", "classmates", " · 나도 듣는 수업"));
    } else if (friends) {
      text.appendChild(makeRaw("span", "classmates", t(" · 함께 듣는 친구: {names}", { names: friends.join(", ") })));
    }
    li.appendChild(text);
    if (!friendName) {
      const button = make("button", "btn secondary", "삭제");
      button.addEventListener("click", () => removeCourse(course.id));
      li.appendChild(button);
    }
    courseList.appendChild(li);
  }
  if (myCourses.length === 0) {
    const empty = friendName ? "아직 담은 과목이 없습니다." : "아직 담은 과목이 없습니다. 위에서 검색해 담아 보세요.";
    courseList.appendChild(make("li", "notice", empty));
  }
  document.querySelector("#credit-sum").innerText = t("({n}과목, {credits}학점)", { n: myCourses.length, credits: credits });
}

function render() {
  drawTimetable();
  drawList();
}

// ---------- 시작 ----------

render();

// 학기 목록을 받아 볼 학기를 정한 뒤 시간표를 불러온다
loadSemesters()
  .then((info) => {
    const wanted = params.get("semester");
    semester = info.semesters.some((s) => s.id === wanted) ? wanted : info.current;
    showSemesters(info);
    if (friendName) startFriendView();
    else startMyView();
  })
  .catch(() => showMessage("강좌 목록을 불러오지 못했습니다. 새로고침해 주세요.", "error"));

// 학기 고르기 탭 (지난 학기 / 이번 학기 / 다음 학기)과 강좌 수 안내
function showSemesters(info) {
  const tabs = document.querySelector("#semester-tabs");
  tabs.innerHTML = "";
  const currentIndex = info.semesters.findIndex((s) => s.id === info.current);
  info.semesters.forEach((s, index) => {
    const seasonal = s.id.endsWith("-3") || s.id.endsWith("-4"); // 여름·겨울 계절학기
    let when = "이번 학기";
    if (index < currentIndex) when = "지난 학기";
    else if (index > currentIndex) when = seasonal ? "계절학기" : "다음 학기";
    const link = make("a", s.id === semester ? "semester-tab active" : "semester-tab");
    if (s.id === semester) link.setAttribute("aria-current", "page");
    link.appendChild(make("strong", "", EN_MODE ? semesterName(s) : s.name.replace("학년도", "년")));
    link.appendChild(make("span", "", when));
    const query = new URLSearchParams({ semester: s.id });
    if (friendName) query.set("friend", friendName);
    link.href = `timetable.html?${query}`;
    tabs.appendChild(link);
  });
  const shown = info.semesters.find((s) => s.id === semester);
  document.querySelector("#semester").innerText = t("{name} 개설 강좌 {count}개 · 수강신청시스템 시간표 조회 기준", {
    name: semesterName(shown),
    count: shown.count,
  });
}

// 내 시간표 불러오기 (로그인했으면 서버에서)
function startMyView() {
  loadMyCourses(semester)
    .then((result) => {
      savedWhere = result.where;
      myCourses = result.courses;
      const local = loadLocalCourses(semester);

      // 처음 로그인했을 때: 계정 시간표가 비어 있고 이 브라우저에 담아 둔 과목이 있으면 계정으로 옮긴다
      if (savedWhere === "server" && myCourses.length === 0 && local.length > 0) {
        return sendJson("PUT", "api/timetable", { semester: semester, courseIds: local.map((c) => c.id) }).then((moved) => {
          if (!moved.ok) return;
          myCourses = moved.data.courses;
          saveLocalCourses(semester, []);
          showMessage("이 브라우저에 담아 둔 과목을 계정 시간표로 옮겼습니다.", "success");
        });
      }
    })
    .catch(() => showMessage("시간표를 불러오지 못했습니다. 새로고침해 주세요.", "error"))
    .then(() => {
      render();
      showSaveInfo();
      refreshClassmates();
    });
}

// 친구 시간표 보기: 검색·삭제 없이 친구가 담은 과목만 보여 준다
function startFriendView() {
  document.querySelector("#search-area").style.display = "none";
  document.querySelector("#list-title").innerText = t("듣는 과목");
  const info = document.querySelector("#save-info");

  // 볼 수 없을 때: 빈 시간표 대신 안내만
  function cannotView(text, link, type) {
    timetable.style.display = "none";
    document.querySelector("#list-head").style.display = "none";
    courseList.style.display = "none";
    showMessage(text, type || "error");
    if (link) {
      const a = make("a", "", link.text);
      a.href = link.href;
      info.appendChild(a);
    }
  }

  getMe()
    .then((me) => {
      if (!me.accounts) {
        return cannotView("이 주소에서는 친구 시간표를 볼 수 없습니다. https://campus-guide-az3a.onrender.com 에서 이용해 주세요.", null, "info");
      }
      if (!me.user) {
        const next = encodeURIComponent(`timetable.html?friend=${friendName}`);
        return cannotView("친구 시간표는 로그인 후 볼 수 있습니다.", { text: "로그인하기 →", href: `login.html?next=${next}` }, "info");
      }
      if (friendName.toLowerCase() === me.user.username) {
        location.replace("timetable.html"); // 내 아이디면 내 시간표로
        return;
      }
      const friendRequest = fetch(
        `api/friends/${encodeURIComponent(friendName)}/timetable?semester=${encodeURIComponent(semester)}`
      ).then((res) =>
        res.json().then((data) => ({ ok: res.ok, data: data }))
      );
      const mine = loadMyCourses(semester).catch(() => ({ courses: [] }));
      return Promise.all([friendRequest, mine]).then(([friend, my]) => {
        if (!friend.ok) {
          return cannotView(friend.data.error || "친구 시간표를 불러오지 못했습니다.", { text: "친구 목록으로 →", href: "friends.html" });
        }
        const name = displayName(friend.data.friend);
        document.querySelector("#page-title").innerText = t("{name}님의 시간표", { name: name });
        document.title = `${t("{name}님의 시간표", { name: name })} | ${t("과기대 캠퍼스 가이드")}`;
        info.innerText = t("친구의 시간표는 볼 수만 있어요. ");
        const back = make("a", "", "친구 목록으로 →");
        back.href = "friends.html";
        info.appendChild(back);
        myCourses = friend.data.courses;
        alsoMine = new Set(my.courses.map((c) => c.id));
        render();
      });
    })
    .catch(() => cannotView("친구 시간표를 불러오지 못했습니다. 새로고침해 주세요."));
}

// 같은 강좌를 담은 친구 (로그인했을 때만)
function refreshClassmates() {
  loadClassmates(semester).then((map) => {
    classmates = map;
    render();
  });
}

// 시간표가 어디에 저장되는지 안내
function showSaveInfo() {
  getMe().then((me) => {
    const info = document.querySelector("#save-info");
    info.innerHTML = "";
    if (me.user) {
      info.innerText = t("{name} 계정에 저장됩니다. 다른 기기에서 로그인해도 같은 시간표가 보입니다.", { name: me.user.username });
    } else {
      info.innerText = t("지금은 이 브라우저에만 저장됩니다. ");
      if (me.accounts) {
        const login = make("a", "", "로그인하면 어느 기기에서든 볼 수 있어요 →");
        login.href = `login.html?next=${encodeURIComponent(`timetable.html?semester=${semester}`)}`;
        info.appendChild(login);
      }
    }
  });
}

// 건물 목록을 받으면 강의실을 지도 링크로 다시 그린다
loadBuildings().then((data) => {
  buildings = data;
  render();
});
