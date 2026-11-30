// 내 시간표 저장: 로그인한 사람마다 학기별로 강좌 ID 목록만 DB에 저장하고,
// 불러올 때 data/courses/<학기>.json에서 강좌 정보로 바꿔 보낸다
//  - 같은 과목·분반 번호가 다른 학기에도 있을 수 있어서 학기마다 따로 저장한다
//  - 학기를 안 적으면 현재 학기
import express from "express";
import { requireLogin } from "./auth.js";
import { courseMap, resolveSemester } from "./data.js";

const MAX_COURSES = 40;

export function timetableRouter(db) {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!db) return res.status(503).json({ error: "시간표 저장을 사용할 수 없습니다. (DB 미연결)" });
    next();
  });
  router.use(requireLogin);

  function toCourses(semester, ids) {
    const map = courseMap(semester);
    return ids.map((id) => map.get(id)).filter(Boolean); // 강좌 목록에서 빠진 강좌는 빼고
  }

  // GET /api/timetable?semester=2026-2
  router.get("/", async (req, res, next) => {
    try {
      const semester = resolveSemester(req.query.semester);
      if (!semester) return res.status(400).json({ error: "없는 학기입니다." });
      const doc = await db.timetables.findOne({ userId: req.session.userId, semester: semester });
      res.json({
        semester: semester,
        courses: toCourses(semester, doc ? doc.courseIds : []),
        updatedAt: doc ? doc.updatedAt : null,
      });
    } catch (err) {
      next(err);
    }
  });

  // 한 학기 시간표 전체 저장: { semester: "2026-2", courseIds: ["123456-01", ...] }
  router.put("/", async (req, res, next) => {
    try {
      const semester = resolveSemester(req.body.semester);
      if (!semester) return res.status(400).json({ error: "없는 학기입니다." });
      const ids = req.body.courseIds;
      if (!Array.isArray(ids) || ids.length > MAX_COURSES || !ids.every((id) => typeof id === "string")) {
        return res.status(400).json({ error: `강좌 목록이 올바르지 않습니다. (최대 ${MAX_COURSES}개)` });
      }
      const unique = [...new Set(ids)];
      const map = courseMap(semester);
      if (!unique.every((id) => map.has(id))) {
        return res.status(400).json({ error: "없는 강좌가 포함되어 있습니다." });
      }

      const updatedAt = new Date();
      await db.timetables.updateOne(
        { userId: req.session.userId, semester: semester },
        { $set: { courseIds: unique, updatedAt: updatedAt } },
        { upsert: true }
      );
      res.json({ semester: semester, courses: toCourses(semester, unique), updatedAt: updatedAt });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
