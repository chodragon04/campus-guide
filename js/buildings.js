// buildings.html: 건물·시설 목록, 검색, 종류·편의시설 필터
// data/buildings.json의 건물 정보를 카드로 보여준다

const searchInput = document.querySelector("#search");
const categoryButtons = document.querySelectorAll("#category-filters button");
const facilityButtons = document.querySelectorAll("#facility-filters button");
const list = document.querySelector("#building-list");
const resultCount = document.querySelector("#result-count");
const findBar = document.querySelector("#find-bar");
const filterToggle = document.querySelector("#filter-toggle");

let buildings = [];
let categoryNames = {};
let selectedCategory = "all";
let selectedFacility = null; // null이면 편의시설 조건 없음

// ---------- 카드 만들기 ----------

function makeCard(building) {
  const li = make("li", "building-card");
  li.appendChild(makeBuildingInfo(building, categoryNames));
  const link = make("a", "map-link", "지도에서 보기 →");
  link.href = `map.html?b=${building.id}`;
  li.appendChild(link);
  return li;
}

// ---------- 검색·필터 ----------

// 건물 하나에서 검색할 글자들을 한 줄로 모으기 (영어 이름도 같이 넣어 영어로도 찾을 수 있게)
function searchText(building) {
  const words = [building.name, String(building.no)];
  words.push(...(building.aliases || []));
  words.push(...(building.colleges || []));
  words.push(...(building.offices || []));
  for (let facility of building.facilities || []) {
    words.push(facility.name, FACILITY_LABELS[facility.type]);
  }
  const english = words.map((word) => EN[word]).filter(Boolean);
  return words.concat(english).join(" ").toLowerCase();
}

function matches(building) {
  if (selectedCategory !== "all" && building.category !== selectedCategory) return false;
  if (selectedFacility && !(building.facilities || []).some((f) => f.type === selectedFacility)) return false;
  const keyword = searchInput.value.trim().toLowerCase();
  if (keyword !== "" && !searchText(building).includes(keyword)) return false;
  return true;
}

function render() {
  list.innerHTML = "";
  const found = buildings.filter(matches);
  for (let building of found) list.appendChild(makeCard(building));
  resultCount.innerText = t("{count}곳", { count: found.length });
  if (found.length === 0) list.appendChild(make("li", "notice", "조건에 맞는 건물이 없습니다."));
}

// ---------- 휴대폰: 위에 붙은 검색칸 줄과 "필터" 버튼 ----------

// 필터 버튼에 고른 필터 개수 표시 (종류 "전체"와 편의시설 없음은 세지 않음)
function updateFilterToggle() {
  const count = (selectedCategory !== "all" ? 1 : 0) + (selectedFacility ? 1 : 0);
  filterToggle.innerText = t("필터");
  if (count > 0) {
    const badge = make("span", "filter-count", String(count));
    badge.setAttribute("aria-hidden", "true");
    filterToggle.appendChild(badge);
  }
  filterToggle.setAttribute("aria-label", count > 0 ? t("필터, {count}개 고름", { count: count }) : t("필터"));
}

filterToggle.addEventListener("click", () => {
  const open = !findBar.classList.contains("open");
  findBar.classList.toggle("open", open);
  filterToggle.setAttribute("aria-expanded", String(open));
});

// 내려가 있는 상태에서 결과가 바뀌면 목록 처음으로 (짧아진 목록의 빈 아래쪽에 남지 않게)
function showResultsTop() {
  if (!findBar.classList.contains("stuck")) return;
  const y = resultCount.getBoundingClientRect().top + window.scrollY - findBar.offsetHeight - 8;
  window.scrollTo(0, y);
}

function update() {
  render();
  updateFilterToggle();
  showResultsTop();
}

watchStuck(findBar);
addToTopButton();

searchInput.addEventListener("input", update);

for (let button of categoryButtons) {
  button.addEventListener("click", function () {
    selectedCategory = this.dataset.category;
    for (let b of categoryButtons) setPressed(b, b === this);
    update();
  });
}

// 처음 선택 상태 ("전체"만 선택됨)
for (let b of categoryButtons) setPressed(b, b.classList.contains("active"));
for (let b of facilityButtons) setPressed(b, false);

// 편의시설 버튼은 한 번 더 누르면 해제
for (let button of facilityButtons) {
  button.addEventListener("click", function () {
    selectedFacility = selectedFacility === this.dataset.facility ? null : this.dataset.facility;
    for (let b of facilityButtons) setPressed(b, b.dataset.facility === selectedFacility);
    update();
  });
}

// ---------- 데이터 불러오기 ----------

fetch("data/buildings.json")
  .then((res) => res.json())
  .then((data) => {
    buildings = data.buildings;
    categoryNames = data.categories;
    render();
  })
  .catch(() => {
    resultCount.innerText = t("건물 정보를 불러오지 못했습니다.");
  });
