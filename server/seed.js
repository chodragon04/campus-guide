// 초기 데이터: 서버를 처음 배포했을 때도 바로 둘러볼 수 있도록 시험용 계정과 기본 컨텐츠를 DB에 직접 넣는다
//  - test, test2 계정 (비밀번호는 환경 변수 TEST_PASSWORD, 없으면 "test1234")
//  - 각 계정은 학과 하나의 2학년 수업으로 이번 학기 시간표를 약 18학점 채운다
//    (강좌 ID의 분반 번호 첫 자리가 학년: 109261-21001 → 2학년)
//  - 두 계정 모두 관리자(admin) 계정과 친구
//  - 학생식당 메뉴 한줄평: test 3개, test2 2개 (한 메뉴는 둘 다 남김)
//  - 계정이 이미 있으면 그 계정과 데이터는 건드리지 않는다 (서버를 다시 시작해도 중복으로 생기지 않음)
//  - 관리자 계정은 미리 만들어 둔 계정을 쓰므로 여기서 만들지 않는다 (없으면 친구 연결만 건너뜀)
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { courseData, semesterIndex, readData } from "./data.js";
import { adminUsernames } from "./auth.js";

const TARGET_CREDITS = 18;

// 학과는 2학년 강좌로 18학점을 채울 수 있는 학과 중에서 무작위로 골랐다
const TEST_ACCOUNTS = [
  {
    username: "test",
    nickname: "테스트",
    dept: "지능형반도체공학과",
    reviews: [
      { cafeteria: "st-table", brand: "바비든든", menu: "스팸마요덮밥 + 제육 한접시 SET", rating: 5, text: "제육까지 같이 나와서 양이 넉넉해요" },
      { cafeteria: "st-table", brand: "경성카츠", menu: "등심돈카츠", rating: 4, text: "바삭하고 소스가 진해요. 점심엔 줄이 좀 있어요" },
      { cafeteria: "st-dining", brand: "광뚝", menu: "순대국밥", rating: 4, text: "추운 날 먹기 좋아요. 국물이 진해요" },
    ],
  },
  {
    username: "test2",
    nickname: "테스트2",
    dept: "행정학과",
    reviews: [
      { cafeteria: "st-table", brand: "바비든든", menu: "스팸마요덮밥 + 제육 한접시 SET", rating: 4, text: "가성비는 좋은데 조금 짜요" },
      { cafeteria: "st-table", brand: "포포420", menu: "우삼겹쌀국수", rating: 5, text: "국물이 깔끔하고 고기가 많아요" },
    ],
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
      picked.push(course);
      credits += course.credit;
    }
  }
  return picked;
}

// 한줄평 대상이 지금 메뉴판에 있는지 (메뉴가 바뀌었으면 그 한줄평은 건너뜀)
function menuTarget(review) {
  const cafeteria = (readData("food.json").cafeterias || []).find((c) => c.id === review.cafeteria);
  const brand = cafeteria && (cafeteria.brands || []).find((b) => b.brand === review.brand);
  const found = brand && brand.menus.some((m) => m.name === review.menu);
  return found ? `${review.cafeteria}|${review.brand}|${review.menu}` : null;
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

    // 한줄평
    for (let review of account.reviews) {
      const target = menuTarget(review);
      if (!target) continue;
      await db.reviews.updateOne(
        { target: target, userId: user._id },
        {
          $set: { rating: review.rating, text: review.text, updatedAt: now },
          $setOnInsert: { _id: crypto.randomUUID(), createdAt: now },
        },
        { upsert: true }
      );
    }
    const credits = picked.reduce((sum, c) => sum + c.credit, 0);
    console.log(`초기 데이터: ${account.username} (${account.dept} 2학년, ${picked.length}과목 ${credits}학점${admin ? ", 관리자와 친구" : ""})`);
  }
  return made;
}
