// 초기 데이터: 서버를 처음 배포했을 때도 바로 둘러볼 수 있도록 시험용 계정과 기본 컨텐츠를 DB에 직접 넣는다
//  - test, test2, test3 계정 (비밀번호는 환경 변수 TEST_PASSWORD, 없으면 "test1234")
//  - 각 계정은 학과 하나의 2학년 수업으로 이번 학기 시간표를 약 18학점 채운다
//    (강좌 ID의 분반 번호 첫 자리가 학년: 109261-21001 → 2학년)
//  - 세 계정 모두 관리자(admin) 계정과 친구
//  - 학식 한줄평: 학식 전체(학생식당 메뉴 전부 + 생활관 식사)를 셋으로 나눠 test는 1·2묶음, test2는 2·3묶음,
//    test3은 1·3묶음을 맡는다 → 각자 전체의 약 2/3, 대상마다 두 명이 남김. 별점과 한줄평 문장은 메뉴 종류에 맞춰 만든다
//    생활관 식사는 이미 지난 식사만 (서버가 다시 시작할 때마다 그사이 지난 식사가 더해짐)
//    한 번 남긴 대상은 기록해 두어, 관리자가 지운 한줄평이 다시 생기지 않는다
//  - 계정이 이미 있으면 계정·시간표·친구는 건드리지 않는다 (서버를 다시 시작해도 중복으로 생기지 않음)
//  - 관리자 계정은 미리 만들어 둔 계정을 쓰므로 여기서 만들지 않는다 (없으면 친구 연결만 건너뜀)
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { courseData, semesterIndex, readData } from "./data.js";
import { adminUsernames } from "./auth.js";

const TARGET_CREDITS = 18;

// test·test2의 학과는 2학년 강좌로 18학점을 채울 수 있는 학과 중에서 무작위로 골랐다
const TEST_ACCOUNTS = [
  {
    username: "test",
    nickname: "테스트",
    dept: "지능형반도체공학과",
    reviewParts: [0, 1],
  },
  {
    username: "test2",
    nickname: "테스트2",
    dept: "행정학과",
    reviewParts: [1, 2],
  },
  {
    username: "test3",
    nickname: "테스트3",
    dept: "컴퓨터공학과",
    reviewParts: [0, 2],
  },
];

function overlaps(a, b) {
  return a.slots.some((x) => b.slots.some((y) => x.day === y.day && x.start <= y.end && y.start <= x.end));
}

const isSecondYear = (course) => course.id.split("-")[1].startsWith("2");
const koreanName = (course) => /[가-힣]/.test(course.name); // 같은 과목의 영어 강의보다 한국어 강의 먼저

// 학과의 2학년 강좌로 시간이 겹치지 않게 약 18학점 (전필 먼저). 모자라면 다른 학과 2학년 강좌로 채운다
function pickCourses(courses, dept) {
  const usable = courses.filter((c) => isSecondYear(c) && c.slots.length && c.room && c.dayNight !== "야간");
  const order = (list) =>
    [...list].sort(
      (a, b) =>
        (a.type === "전필" ? 0 : 1) - (b.type === "전필" ? 0 : 1) ||
        (koreanName(a) ? 0 : 1) - (koreanName(b) ? 0 : 1) ||
        a.id.localeCompare(b.id)
    );
  const picked = [];
  let credits = 0;
  for (let pool of [usable.filter((c) => c.dept === dept), usable.filter((c) => c.dept !== dept)]) {
    for (let course of order(pool)) {
      if (credits >= TARGET_CREDITS) return picked;
      if (course.credit > TARGET_CREDITS + 2 - credits) continue; // 코업처럼 학점이 큰 강좌는 건너뜀
      if (picked.some((p) => p.name === course.name || overlaps(p, course))) continue;
      // 같은 교수의 영어 강의는 이미 고른 한국어 강의와 같은 과목일 가능성이 높아서 건너뜀 (오픈소스소프트웨어 / Open Source Software)
      if (!koreanName(course) && picked.some((p) => p.prof && p.prof === course.prof)) continue;
      picked.push(course);
      credits += course.credit;
    }
  }
  return picked;
}

// ---------- 학식 한줄평 ----------

// 문자열 → 0 이상 정수 (대상마다 늘 같은 별점·문장이 나오도록)
function hashOf(text) {
  return parseInt(crypto.createHash("sha1").update(text).digest("hex").slice(0, 8), 16);
}

// 같은 시드에서 늘 같은 순서로 나오는 0~1 난수
function randomFrom(seedText) {
  let a = hashOf(seedText);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (random, list) => list[Math.floor(random() * list.length)];

// 메뉴 종류별 문장 (좋을 때 / 아쉬울 때)
const MENU_KINDS = [
  [/쌀국수|우동|칼국수|라면|면/, ["면이 쫄깃해요", "국물이 깔끔해요", "고기 고명이 넉넉해요"], ["면이 조금 불어 있었어요", "국물이 좀 밍밍해요"]],
  [/찌개|국밥|국$|장국|탕|스프|만국/, ["국물이 진하고 따뜻해요", "국물이 칼칼해서 좋아요", "추운 날 먹기 딱이에요"], ["국물이 조금 짜요", "건더기가 적어요"]],
  [/카츠|까스/, ["바삭하고 고기가 두꺼워요", "소스가 맛있어요", "튀김이 눅눅하지 않아요"], ["튀김옷이 좀 두꺼워요", "조금 식어서 나왔어요"]],
  [/카레|라이스/, ["카레가 진하고 건더기가 많아요", "부드럽고 순한 맛이에요"], ["카레가 조금 묽어요", "밥 양에 비해 카레가 적어요"]],
  [/덮밥|비빔밥|볶음밥|나시고랭|카오팟/, ["양이 넉넉해요", "간이 딱 맞아요", "재료가 골고루 들어 있어요"], ["조금 싱거워요", "밥이 살짝 질었어요"]],
  [/닭갈비|삼겹|두루치기|찜닭|구이|제육|고기/, ["고기 양이 많아요", "매콤해서 밥이랑 잘 어울려요", "불맛이 나요"], ["조금 기름져요", "고기가 살짝 질겼어요"]],
  [/만두|편육/, ["같이 시켜 먹기 좋아요", "가볍게 곁들이기 좋아요"], ["양이 조금 적어요"]],
];
const GENERAL_GOOD = [
  "무난하게 먹기 좋아요", "가성비 좋아요", "다시 먹을 의향 있어요", "생각보다 맛있어요", "점심으로 딱이에요",
  "자주 시켜 먹어요", "양 대비 가격 괜찮아요", "친구한테도 추천했어요", "공강 때 먹기 좋아요", "실패 없는 메뉴",
];
const GENERAL_BAD = ["가격에 비해 아쉬워요", "줄이 너무 길어요", "그냥 무난해요", "기대보다는 평범해요", "양이 조금 적어요", "나오는 데 오래 걸려요"];
const DORM_MORE_GOOD = ["다시 먹고 싶어요", "배부르게 먹었어요", "이번 주 중에 제일 괜찮았어요"];
const DORM_MORE_BAD = ["다음엔 좀 더 기대할게요", "그래도 먹을 만했어요"];

// 생활관 식사에서 한줄평에 이름을 넣을 반찬 (밥·김치·우유처럼 매일 나오는 것은 빼고)
const PLAIN_ITEM = /^(잡곡밥|백미밥|쌀밥|밥)$|김치|우유|요구르트|요플레|씨리얼|시리얼|피클|선택|쥬시쿨|푸딩|잼|빵$|토스트|샐러드$|계란후라이/;

function reviewFor(username, target, info, now) {
  const random = randomFrom(`${username}|${target}`);
  const r = random();
  const rating = r < 0.07 ? 2 : r < 0.25 ? 3 : r < 0.65 ? 4 : 5;
  const good = rating >= 4;
  let phrases;
  if (info.items) {
    // 생활관 식사
    const mains = info.items.filter((item) => !PLAIN_ITEM.test(item));
    const main = mains.length ? pick(random, mains) : "반찬";
    phrases = good
      ? [`${main} 맛있었어요`, `${main} 최고`, "반찬 구성이 좋아요", info.meal === "조식" ? "아침으로 든든해요" : "양이 넉넉해요"]
      : [`${main} 간이 좀 셌어요`, "반찬이 조금 아쉬워요", "그냥 무난했어요"];
  } else {
    // 메뉴에 맞는 문장이 있으면 그쪽을 더 자주
    const kind = MENU_KINDS.find(([pattern]) => pattern.test(info.menu));
    const own = kind ? (good ? kind[1] : kind[2]) : [];
    phrases = own.length && random() < 0.65 ? [...own] : good ? [...GENERAL_GOOD] : [...GENERAL_BAD];
    if (!good && info.price >= 8000) phrases.push("가격이 조금 비싸요");
  }
  let text = "";
  if (random() < 0.9) {
    text = pick(random, phrases);
    if (random() < 0.3) {
      const more = info.items ? (good ? DORM_MORE_GOOD : DORM_MORE_BAD) : good ? GENERAL_GOOD : GENERAL_BAD;
      const second = pick(random, more);
      if (second !== text) text += `. ${second}`;
    }
  }
  // 남긴 시각: 생활관 식사는 그 식사 뒤 1~6시간, 학생식당 메뉴는 최근 2주 사이 (지금보다 늦지 않게)
  const base = info.items ? mealStart(info.date, info.meal).getTime() + 3600000 * (1 + random() * 5) : now.getTime() - 86400000 * 14 * random();
  return { rating: rating, text: text, at: new Date(Math.min(base, now.getTime())) };
}

// 식사 시작 시각이 지났는지 (한국 시간)
const MEAL_START = { 조식: "07:30", 중식: "11:30", 석식: "17:30" };
function mealStart(date, meal) {
  return new Date(`${date}T${MEAL_START[meal] || "12:00"}:00+09:00`);
}
function mealPassed(date, meal, now) {
  return mealStart(date, meal) <= now;
}

// 학식 전체 한줄평 대상: 학생식당 메뉴 전부 + 이미 지난 생활관 식사
function reviewTargets(now) {
  const targets = [];
  for (let cafeteria of readData("food.json").cafeterias || []) {
    if (cafeteria.type === "fixed") {
      for (let brand of cafeteria.brands || []) {
        for (let menu of brand.menus || []) {
          targets.push({ target: `${cafeteria.id}|${brand.brand}|${menu.name}`, info: { menu: menu.name, price: menu.price } });
        }
      }
    }
    if (cafeteria.type === "daily") {
      for (let [date, day] of Object.entries(cafeteria.days || {})) {
        for (let meal of (day && day.meals) || []) {
          if (!meal.items || meal.items.length === 0 || !mealPassed(date, meal.name, now)) continue;
          targets.push({ target: `${cafeteria.id}|${date}|${meal.name}`, info: { date: date, meal: meal.name, items: meal.items } });
        }
      }
    }
  }
  return targets;
}

// 시험용 계정의 한줄평: 처음 한 번은 예전 초기 한줄평을 지우고 새로 시작, 그 뒤로는 아직 남기지 않은 대상만 더한다
async function seedDemoReviews(db, user, account, now) {
  let done = user.demoReviewed;
  if (!Array.isArray(done)) {
    await db.reviews.deleteMany({ userId: user._id });
    done = [];
  }
  const doneSet = new Set(done);
  let added = 0;
  for (let { target, info } of reviewTargets(now)) {
    if (doneSet.has(target) || !account.reviewParts.includes(hashOf(target) % 3)) continue;
    const { rating, text, at } = reviewFor(user.username, target, info, now);
    await db.reviews.updateOne(
      { target: target, userId: user._id },
      { $setOnInsert: { _id: crypto.randomUUID(), rating: rating, text: text, createdAt: at, updatedAt: at } },
      { upsert: true }
    );
    doneSet.add(target);
    added++;
  }
  await db.users.updateOne({ _id: user._id }, { $set: { demoReviewed: [...doneSet] } });
  return added;
}

export async function seedDemoData(db) {
  if (!db) return [];
  const password = process.env.TEST_PASSWORD || "test1234";
  const now = new Date();
  const semester = semesterIndex().current;
  const courses = courseData(semester).courses;
  const admin = await db.users.findOne({ username: adminUsernames()[0] });
  const made = [];

  for (let account of TEST_ACCOUNTS) {
    if (await db.users.findOne({ username: account.username })) continue; // 이미 있으면 그대로
    const user = {
      _id: crypto.randomUUID(),
      username: account.username,
      passwordHash: await bcrypt.hash(password, 10),
      nickname: account.nickname,
      createdAt: now,
      demo: true, // 시험용 계정 표시 (비밀번호·닉네임 변경 막기)
    };
    try {
      await db.users.insertOne(user);
    } catch (err) {
      if (err.code === 11000) continue; // 서버 두 대가 동시에 시작한 경우: 먼저 만든 쪽을 그대로 둔다
      throw err;
    }
    made.push(account.username);

    // 시간표
    const picked = pickCourses(courses, account.dept);
    await db.timetables.updateOne(
      { userId: user._id, semester: semester },
      { $set: { courseIds: picked.map((c) => c.id), updatedAt: now } },
      { upsert: true }
    );

    // 관리자와 친구
    if (admin) {
      const pair = [user._id, admin._id].sort().join("|");
      if (!(await db.friendships.findOne({ pair: pair }))) {
        await db.friendships.insertOne({
          _id: crypto.randomUUID(),
          pair: pair,
          from: user._id,
          to: admin._id,
          fromName: user.username,
          toName: admin.username,
          status: "accepted",
          createdAt: now,
          acceptedAt: now,
        });
      }
    }

    const credits = picked.reduce((sum, c) => sum + c.credit, 0);
    console.log(`초기 데이터: ${account.username} (${account.dept} 2학년, ${picked.length}과목 ${credits}학점${admin ? ", 관리자와 친구" : ""})`);
  }

  // 한줄평: 이번에 만들었든 전에 만들었든 시험용 계정이면
  for (let account of TEST_ACCOUNTS) {
    const user = await db.users.findOne({ username: account.username });
    if (!user || !user.demo) continue; // 같은 아이디의 실제 사용자 계정은 건드리지 않음
    const added = await seedDemoReviews(db, user, account, now);
    if (added) console.log(`초기 데이터: ${account.username} 한줄평 ${added}개 추가`);
  }
  return made;
}
