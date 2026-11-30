// [임시] 수강신청시스템에서 어떤 학기를 조회할 수 있는지 시험 (결과만 출력, 파일 저장 안 함)
const HOST = "https://for-s.seoultech.ac.kr";
const PAGE = "/html/pub/schedule.jsp";
let cookie = "";
async function request(path, options = {}) {
  const res = await fetch(HOST + path, {
    ...options,
    headers: { "User-Agent": "Mozilla/5.0 (campus-guide student project)", Referer: HOST + PAGE, Cookie: cookie, ...(options.headers || {}) },
    signal: AbortSignal.timeout(60000),
  });
  const jar = {};
  for (let pair of cookie.split("; ").filter((c) => c !== "")) { const [k, v] = pair.split(/=(.*)/s); jar[k] = v; }
  for (let sc of res.headers.getSetCookie()) { const [k, v] = sc.split(";")[0].split(/=(.*)/s); jar[k] = v; }
  cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
  return res;
}
const html = await (await request(PAGE)).text();
for (let s of ["/js/fsp/sz_fsp_json.js.jsp", "/js/stech/lang.js.jsp"]) await request(s);
console.log("maxYmst 등 학기 관련 값:", [...new Set(html.match(/\w*[Yy]mst\w*\s*=\s*'[^']*'/g) || [])]);
console.log("페이지 안의 학기 코드 후보:", [...new Set(html.match(/20\d{2}[1-4]\b/g) || [])].join(", "));
for (let ymst of ["20251", "20252", "20253", "20254", "20261", "20262", "20263", "20264", "20271", "20272"]) {
  let total = 0, msg = "";
  for (let dn of ["00500001", "00500002"]) {
    const res = await request("/JSONMain", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({ fsp_action: "GridAction", fsp_cmd: "getScheduleGridData", SP_YMST: ymst, LESS_CD: "", DN_DIV: dn, SUBJ_NM: "", LECT_DIV: "", DOTW_CD: "" }),
    });
    const text = await res.text();
    try {
      const data = JSON.parse(text);
      if (String(data.ErrorCode) !== "0") msg += ` [${dn} 오류: ${data.ErrorMsg}]`;
      total += (data.rows || []).length;
    } catch (e) { msg += ` [${dn} JSON 아님 HTTP ${res.status}: ${text.slice(0, 80)}]`; }
  }
  console.log(`${ymst}: ${total}개${msg}`);
}
