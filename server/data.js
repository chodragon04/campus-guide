// 데이터 파일(data/*.json) 읽기: GitHub Actions가 갱신해 커밋하므로 파일이 바뀌었을 때만 다시 읽는다
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."); // 저장소 최상위

const cache = {};

export function readData(name) {
  const file = path.join(ROOT, "data", name);
  const modified = fs.statSync(file).mtimeMs;
  if (!cache[name] || cache[name].modified !== modified) {
    cache[name] = { modified: modified, data: JSON.parse(fs.readFileSync(file, "utf-8")) };
  }
  return cache[name].data;
}

// ---------- 학기별 강좌 ----------
// data/semesters.json: { current: "2026-2", semesters: [{ id, name, count, updatedAt }, ...] } (직전·현재·다음 학기)
// data/courses/<학기>.json: 그 학기의 전체 강좌

export function semesterIndex() {
  return readData("semesters.json");
}

// 요청에 적힌 학기 → 실제 있는 학기. 안 적었으면 현재 학기, 목록에 없는 값이면 null
// (목록에 있는 값만 파일 이름으로 쓰므로 "../" 같은 경로는 들어올 수 없다)
export function resolveSemester(value) {
  const index = semesterIndex();
  if (value === undefined || value === null || value === "") return index.current;
  return index.semesters.some((s) => s.id === value) ? value : null;
}

export function courseData(semester) {
  return readData(`courses/${semester}.json`);
}

// 강좌 ID → 강좌 (시간표 저장 때 ID가 실제 강좌인지 확인하고, 불러올 때 강좌 정보로 바꾸는 데 사용)
// 같은 과목·분반 번호가 다른 학기에도 있으므로 학기마다 따로 만든다
export function courseMap(semester) {
  const data = courseData(semester);
  const key = `courseMap:${semester}`;
  if (!cache[key] || cache[key].source !== data) {
    cache[key] = { source: data, map: new Map(data.courses.map((c) => [c.id, c])) };
  }
  return cache[key].map;
}
