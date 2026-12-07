// index.html: 홈
//  - 오늘 날짜, 인사(로그인했으면 닉네임), 주요 페이지 바로가기
//  - 오늘 수업: 내 시간표(로그인했으면 계정, 아니면 이 브라우저)에서 오늘 요일 수업을 시간 순서로, 지금·다음 수업 강조
//  - 학식: 지금(또는 다음) 식사의 생활관 메뉴

const now = new Date();
const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

document.querySelector("#today").innerText = EN_MODE
  ? now.toLocaleDateString("en-US", { weekday: "short", year: "numeric", month: "long", day: "numeric" })
  : `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 (${DAY_NAMES[now.getDay()]})`;

getMe().then((me) => {
  if (me.user) document.querySelector("#greeting").innerText = t("{name}님의 오늘", { name: displayName(me.user) });
});

// "13:00" → 780 (분)
function toMinutes(text) {
  const [hour, minute] = text.split(":").map(Number);
  return hour * 60 + minute;
}

function emptyItem(text, link) {
  const li = make("li", "home-empty", text);
  if (link) {
    const a = make("a", "", link.text);
    a.href = link.href;
    li.appendChild(document.createTextNode(" "));
    li.appendChild(a);
  }
  return li;
}

// ---------- 오늘 수업 ----------

const classList = document.querySelector("#class-list");

Promise.all([loadMyCourses().catch(() => ({ courses: [] })), loadBuildings(), loadClassmates()]).then(
  ([result, buildings, classmates]) => {
    const todaySlots = [];
    for (let course of result.courses) {
      for (let slot of course.slots) {
        if (slot.day === DAY_NAMES[now.getDay()]) todaySlots.push({ course: course, slot: slot });
      }
    }
    todaySlots.sort((a, b) => a.slot.start - b.slot.start);

    if (result.courses.length === 0) {
      classList.appendChild(emptyItem("아직 시간표를 만들지 않았어요.", { text: "시간표 만들기 →", href: "timetable.html" }));
      return;
    }
    if (todaySlots.length === 0) {
      classList.appendChild(emptyItem("오늘은 수업이 없어요."));
      return;
    }

    // 지금 듣고 있는 수업, 없으면 다음 수업 하나에 표시
    const minutes = now.getHours() * 60 + now.getMinutes();
    const times = todaySlots.map((item) => ({
      start: toMinutes(periodStart(item.slot.start)),
      end: toMinutes(periodEnd(item.slot.end)),
    }));
    let marked = times.findIndex((t) => t.start <= minutes && minutes < t.end);
    let label = "지금";
    if (marked === -1) {
      marked = times.findIndex((t) => minutes < t.start);
      label = "다음";
    }

    todaySlots.forEach((item, index) => {
      const li = make("li", "home-item");
      if (times[index].end <= minutes) li.classList.add("done"); // 끝난 수업은 흐리게
      if (index === marked) li.classList.add("marked");
      li.appendChild(make("span", "home-time", slotTime(item.slot)));
      const body = make("div", "home-body");
      const title = make("strong", "", courseName(item.course));
      if (index === marked) title.appendChild(make("span", "now-label", label));
      body.appendChild(title);
      const meta = make("p", "home-meta");
      meta.appendChild(makeRoomLinks(item.course.room, buildings)); // 강의실 → 지도 링크
      const friends = classmates.get(item.course.id); // 같은 수업을 듣는 친구
      if (friends) meta.appendChild(makeRaw("span", "classmates", t(" · 함께 듣는 친구: {names}", { names: friends.join(", ") })));
      body.appendChild(meta);
      li.appendChild(body);
      classList.appendChild(li);
    });
  }
);

// ---------- 학식 ----------

const foodTime = document.querySelector("#food-time");
const foodList = document.querySelector("#food-list");

// 보여 줄 식사: 평일은 지금(또는 다음) 식사, 석식이 끝난 뒤에는 내일 조식, 주말은 중식
function pickMeal() {
  const day = now.getDay();
  const current = currentMeal();
  if (current) {
    const meal = t(current.meal.name);
    const text = current.now ? t("지금은 {meal} 시간이에요", { meal: meal }) : t("다음 식사는 {meal}이에요", { meal: meal });
    return { date: todayKey(), name: current.meal.name, text: `${text} (${current.meal.text})` };
  }
  if (day === 0 || day === 6) {
    return { date: todayKey(), name: "중식", text: "오늘 중식 (주말은 식사 시간이 달라요)" };
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const weekend = tomorrow.getDay() === 6;
  return {
    date: dateKey(tomorrow),
    name: weekend ? "중식" : "조식",
    text: weekend ? "오늘 식사는 끝났어요 · 내일 중식" : t("오늘 식사는 끝났어요 · 내일 조식 ({time})", { time: MEAL_HOURS[0].text }),
  };
}

fetchJson("api/food", "data/food.json")
  .then((data) => {
    const pick = pickMeal();
    foodTime.innerText = t(pick.text);
    let found = false;
    for (let cafeteria of data.cafeterias) {
      if (cafeteria.type !== "daily") continue; // 생활관 식당만 (날마다 바뀌는 식단)
      const day = cafeteria.days[pick.date];
      const meal = day && day.meals.find((m) => m.name === pick.name);
      const li = make("li", "home-item");
      li.appendChild(make("span", "home-time", cafeteria.name));
      const body = make("div", "home-body");
      body.appendChild(meal ? makeFoodText("p", "", meal.items.join(", ")) : make("p", "home-meta", "등록된 식단이 없어요"));
      li.appendChild(body);
      foodList.appendChild(li);
      if (meal) found = true;
    }
    if (!found) {
      foodList.innerHTML = "";
      foodList.appendChild(emptyItem("등록된 생활관 식단이 없어요."));
    }
  })
  .catch(() => {
    foodList.appendChild(emptyItem("학식 정보를 불러오지 못했어요."));
  });
