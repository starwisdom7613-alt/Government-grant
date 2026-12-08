# 지원금 찾기 서비스 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 질문 4개에 답하면 받을 수 있는 정부·지자체 지원금이 쉬운 말로 나오고, 매일 공식 데이터로 자동 갱신되는 공개 웹사이트를 만든다.

**Architecture:** Node 스크립트(pipeline)가 공공데이터포털 API 3종을 전부 받아 정규화하고, 바뀐 지원금만 Claude API로 요약한 뒤 정적 JSON을 만든다. 서버 없는 정적 사이트(site)가 그 JSON을 받아 브라우저 안에서 조건을 판정한다. GitHub Actions가 매일 파이프라인을 돌리고 GitHub Pages에 배포한다.

**Tech Stack:** Node 20+ (내장 `fetch`, `node:test`), 의존성 0개. 프레임워크 없는 HTML/CSS/ES 모듈. GitHub Actions + GitHub Pages. Claude API(`claude-haiku-5-5`, HTTP 직접 호출).

**Spec:** `docs/superpowers/specs/2026-12-08-subsidy-finder-design.md`

## Global Constraints

- npm 의존성을 추가하지 않는다. 테스트는 `node --test tests/`.
- 사용자 답은 서버로 보내지 않는다. 상태는 URL의 `#` 뒤(해시)에만 둔다. 분석·추적 스크립트 금지.
- 인증키(`DATA_GO_KR_KEY`, `ANTHROPIC_API_KEY`)는 환경변수로만 읽는다. `site/` 아래 어떤 파일에도 들어가면 안 된다.
- 화면 문구는 한국어, 쉬운 말. 모든 화면 하단: `정보 기준일: YYYY-MM-DD · 신청 전 공식 공고를 꼭 확인하세요`.
- 조건 정보가 없거나 불확실한 지원금은 결과에서 빼지 않고 배지로 표시한다 (`조건 확인 필요`, `소득 조건 있음`).
- `ANTHROPIC_API_KEY`가 없으면 요약 단계를 건너뛰고 `서비스목적요약`으로 대신한다. 사이트는 그래도 완전히 동작해야 한다.
- 휴대폰 폭 360px에서 가로 스크롤이 없어야 한다.
- API: `https://api.odcloud.kr/api/gov24/v3/{serviceList|serviceDetail|supportConditions}?page=N&perPage=1000&serviceKey=KEY`. 응답 `{ page, perPage, totalCount, currentCount, data: [...] }`. 실제 키를 받으면 Task 7에서 호스트·응답 모양을 확인한다.

## Review Focus

1. **API가 일부만 내려주거나 0건을 준다** → 반쪽 데이터로 사이트를 덮어쓰지 않고 실행이 실패해야 한다. (Task 4)
2. **조건 행이 없는 지원금 / 한 그룹의 코드가 전부 Y인 지원금** → 제외되지 않아야 한다. (Task 2, 5)
3. **소관기관명이 규칙에 안 맞는다** (예: "경기도교육청", "서울특별시 강남구 보건소", 세종특별자치시) → 시·도는 잡고, 못 잡으면 전국이 아니라 `지역 확인 필요`로 표시한다. (Task 2)
4. **Claude 요약이 실패하거나 JSON이 아니다** → 그 지원금은 원문 요약으로 대신하고 실행은 계속된다. (Task 3)
5. **깨진 해시나 없는 지역이 담긴 공유 링크** → 오류 화면 대신 첫 질문부터 시작한다. (Task 5)

---

## File Structure

```
package.json                  scripts: test, build, serve
pipeline/fetch.mjs            API 전체 페이지 받기
pipeline/region.mjs           소관기관 → 지역
pipeline/conditions.mjs       조건 코드 행 → 정규화된 조건
pipeline/summarize.mjs        쉬운 요약 + 캐시
pipeline/build.mjs            전체 조립, site/data/ 쓰기
pipeline/sample.mjs           키 없이 쓰는 견본 데이터 (30건)
data/summaries.json           요약 캐시 (커밋됨)
site/index.html  style.css
site/app.js                   화면 흐름·그리기
site/match.js                 조건 판정 (순수 함수)
site/state.js                 해시 ↔ 답
site/data/                    index.json, meta.json, detail/{id}.json (생성물)
tests/*.test.mjs  tests/fixtures/*.json
.github/workflows/update.yml
README.md                     준비물 안내 (한국어)
```

공유 데이터 모양 (모든 Task가 이 이름을 쓴다):

```js
// Conditions
{ gender: ['M','F'] | null,        // null = 제한 없음
  ageMin: number|null, ageMax: number|null,
  income: ['JA0201',...] | null,
  groups: { family:[], household:[], school:[], work:[], farm:[], biz:[] } } // 빈 배열 = 제한 없음
// IndexItem (site/data/index.json 의 items[])
{ id, name, field, type,           // 서비스ID, 서비스명, 서비스분야, 지원유형
  org, sido, sigungu, regionKnown, // sido null + regionKnown true = 전국
  line,                            // 한 줄 요약
  deadline, cond: Conditions|null }
// Detail (site/data/detail/{id}.json)
{ id, name, summary:{line,who,amount,deadline,where}|null,
  raw:{ 지원대상, 선정기준, 지원내용, 신청방법, 신청기한, 구비서류, 문의처 }, applyUrl, detailUrl, org, updated }
// Answers (사용자 답)
{ sido, sigungu, age, gender:'M'|'F', tags:['JA0302',...], income:'JA0203'|null }
```

그룹별 코드: family `JA0301~0303`, household `JA0401~0404, JA0411~0414`, school `JA0317~0320`, work `JA0326~0330`, farm `JA0313~0316`, biz `JA1101~1103`. 성별 `JA0101`(남) `JA0102`(여), 나이 `JA0110`~`JA0111`, 소득 `JA0201~0205`. 그 밖의 코드(JA21xx, JA22xx 등 법인·업종)는 개인 대상이 아니므로 1차에선 무시한다.

---

### Task 1: 프로젝트 뼈대 + API 받기

**Files:** Create `package.json`, `pipeline/fetch.mjs`, `tests/fetch.test.mjs`, `.gitignore` (`site/data/`, `node_modules/`)

**Interfaces — Produces:** `fetchAll(endpoint: string, opts: { key: string, fetchImpl?: typeof fetch, perPage?: number }): Promise<object[]>`

- [ ] **Step 1:** `git init`. `package.json`: `"type":"module"`, scripts `test: node --test tests/`, `build: node pipeline/build.mjs`, `serve: npx --yes serve site`.
- [ ] **Step 2: 실패하는 테스트** — 가짜 `fetchImpl`로:
  - `totalCount: 2500, perPage: 1000` → 3번 호출, 2500행 반환, URL에 `page=1..3`와 `serviceKey=` 포함.
  - HTTP 500 한 번 뒤 성공 → 재시도해서 성공 (최대 3회, 그 뒤엔 throw).
  - 받은 행 수 ≠ `totalCount` → `Error('incomplete')` throw. *(Review Focus 1)*
  - `totalCount: 0` → `Error('empty')` throw. *(Review Focus 1)*
- [ ] **Step 3:** 실행해서 실패 확인. **Step 4:** 구현. **Step 5:** 통과 확인, 커밋 `feat: paged API fetch`.

### Task 2: 지역·조건 정규화

**Files:** Create `pipeline/region.mjs`, `pipeline/conditions.mjs`, `tests/region.test.mjs`, `tests/conditions.test.mjs`

**Interfaces — Produces:**
- `parseRegion(orgType: string, orgName: string): { sido: string|null, sigungu: string|null, regionKnown: boolean }`
- `normalizeConditions(row: object|undefined): Conditions|null`
- `SIDO: string[]` (17개 정식 명칭), `GROUPS` (위 그룹별 코드 표)

- [ ] **Step 1: 실패하는 테스트 (region)**

| orgType, orgName | 기대 |
|---|---|
| `중앙행정기관`, `보건복지부` | `{sido:null, sigungu:null, regionKnown:true}` |
| `공공기관`, `한국장학재단` | 전국 |
| `지방자치단체`, `서울특별시 강남구` | `서울특별시`, `강남구` |
| `지방자치단체`, `경기도 수원시 장안구` | `경기도`, `수원시` |
| `지방자치단체`, `세종특별자치시` | `세종특별자치시`, `null` |
| `지방자치단체`, `서울특별시 강남구 보건소` | `서울특별시`, `강남구` |
| `교육청`, `경기도교육청` | `경기도`, `null` |
| `지방자치단체`, `강원도 춘천시` | `강원특별자치도`, `춘천시` (옛 이름 → 현재 이름; 전라북도도 같음) |
| `지방자치단체`, `알수없는기관` | `{sido:null, sigungu:null, regionKnown:false}` *(Review Focus 3)* |

- [ ] **Step 2: 실패하는 테스트 (conditions)** — 값이 `'Y'`인 코드만 해당으로 본다.
  - `undefined` → `null` *(Review Focus 2)*
  - `JA0101:'Y', JA0102:'Y'` → `gender: null`; `JA0102:'Y'`만 → `['F']`
  - `JA0110:19, JA0111:34` → `ageMin 19, ageMax 34`; `0`~`999` 또는 빈 값 → 둘 다 `null`
  - 소득 5개 전부 Y 또는 전부 아님 → `income: null`; 일부만 → 그 코드 배열
  - 한 그룹 코드가 전부 Y 또는 전부 아님 → `[]`; 일부만 → 그 코드 배열 *(Review Focus 2)*
- [ ] **Step 3~5:** 실패 확인 → 구현 → 통과, 커밋 `feat: region and condition normalization`.

### Task 3: 쉬운 요약

**Files:** Create `pipeline/summarize.mjs`, `tests/summarize.test.mjs`, `data/summaries.json` (`{}`)

**Interfaces — Produces:**
- `summarizeOne(svc: {서비스명,지원대상,선정기준,지원내용,신청방법,신청기한}, opts:{apiKey, fetchImpl?}): Promise<{line,who,amount,deadline,where}>`
- `updateSummaries(services: object[], cache: object, opts:{apiKey?, fetchImpl?, max?: number}): Promise<{cache, made: number, failed: number}>` — `cache[id] = { updated: 수정일시, summary }`

요청: `POST https://api.anthropic.com/v1/messages`, 헤더 `x-api-key`, `anthropic-version: 2023-06-01`, model `claude-haiku-5-5`, `max_tokens: 400`. 프롬프트 요지: "아래 정부 지원금 안내를 중학생도 이해할 쉬운 한국어로 요약. 원문에 없는 금액·날짜를 만들지 말 것. 모르면 '공고 확인'. JSON만 출력: line(40자 이내, 누가+얼마), who, amount, deadline, where (각 60자 이내)."

- [ ] **Step 1: 실패하는 테스트** (가짜 `fetchImpl`)
  - 정상 응답 → 다섯 필드 객체.
  - 캐시의 `updated`가 서비스 `수정일시`와 같으면 호출하지 않음; 다르면 다시 호출.
  - `apiKey` 없음 → 호출 0회, `made: 0`, 캐시 그대로.
  - `max: 2`에 대상 5건 → 2건만 만들고 나머지는 다음 실행으로 남김.
  - 응답이 JSON이 아님 / HTTP 500 / 필드 누락 → 그 건은 캐시에 넣지 않고 `failed` 증가, throw 없음. *(Review Focus 4)*
  - `line`이 60자를 넘으면 실패로 처리.
- [ ] **Step 2~4:** 실패 확인 → 구현 (동시 4건) → 통과, 커밋 `feat: plain-language summaries with cache`.

### Task 4: 빌드 조립

**Files:** Create `pipeline/build.mjs`, `pipeline/sample.mjs`, `tests/build.test.mjs`, `tests/fixtures/{list,detail,conditions}.json` (각 5~6행, 문서화된 필드명 사용)

**Interfaces — Consumes:** Task 1~3 전부. **Produces:**
- `assemble(list, details, conds, cache, now: Date): { index: {items: IndexItem[]}, details: Detail[], meta: {updatedAt: 'YYYY-MM-DD', count: number} }` (순수 함수)
- `checkSafe(prevCount: number|null, newCount: number): void` — `newCount < prevCount * 0.5`면 `Error('shrunk')` throw *(Review Focus 1)*
- CLI `node pipeline/build.mjs [--sample]`: `--sample` 또는 `DATA_GO_KR_KEY` 없음 → `sample.mjs`의 견본 30건으로 빌드하고 `meta.sample = true`. 환경변수 `MAX_SUMMARIES` 기본 `1500`.

- [ ] **Step 1: 실패하는 테스트**
  - `line` = 캐시 요약의 `line`, 없으면 `서비스목적요약`, 그것도 없으면 `지원내용` 앞 60자.
  - 조건 행 없는 서비스 → `cond: null`; 상세 행 없는 서비스 → 목록 필드만으로 Detail 생성, `applyUrl: null`.
  - `meta.updatedAt`는 `now`의 한국 시간(Asia/Seoul) 날짜.
  - `checkSafe(10000, 4000)` throw, `checkSafe(null, 30)`와 `checkSafe(10000, 9000)` 통과.
  - 출력 JSON 전체 문자열에 `serviceKey`·환경변수 값이 없음.
- [ ] **Step 2~4:** 실패 확인 → 구현 (쓰기는 임시 폴더에 다 쓴 뒤 `site/data/`로 교체) → 통과.
- [ ] **Step 5:** `node pipeline/build.mjs --sample` → `site/data/index.json`에 30건. 견본은 기존 시트의 실제 지원금(청년월세, 부모급여, 기초연금, 서울 입원 생활비, 부산 청년 기쁨두배통장 등)으로 만들고 전국·시도·시군구·조건 없음·소득 조건 있음 사례를 모두 포함. 커밋 `feat: build pipeline`.

### Task 5: 조건 판정 + 상태

**Files:** Create `site/match.js`, `site/state.js`, `tests/match.test.mjs`, `tests/state.test.mjs`

**Interfaces — Produces:**
- `matchItem(item: IndexItem, a: Answers): { ok: boolean, badges: string[] }`
- `encodeState(a: Partial<Answers>): string` / `decodeState(hash: string, regions: Record<string,string[]>): Partial<Answers>`
- `regionsFrom(items: IndexItem[]): Record<sido, sigungu[]>` (17개 시·도는 항상 포함)

판정 규칙:
1. 지역: 전국, 또는 `sido` 일치이면서 (`sigungu` 없음 또는 일치). `regionKnown:false`는 포함 + 배지 `지역 확인 필요`.
2. `cond: null` → 포함 + 배지 `조건 확인 필요`.
3. 성별·나이: 제한이 있으면 맞아야 함.
4. 소득: 답이 `null`이면 거르지 않고, `cond.income`이 있으면 배지 `소득 조건 있음`. 답이 있으면 포함 여부로 판정.
5. 그룹: 제한(빈 배열 아님)이 있는 그룹마다 사용자의 `tags` 중 하나 이상이 들어 있어야 함.

- [ ] **Step 1: 실패하는 테스트 (match)** — 위 규칙마다 통과·탈락 한 쌍씩. 추가로: 34세가 `19~34`에 통과, 35세 탈락; 태그를 하나도 안 고른 사용자가 제한 없는 지원금엔 통과, `household:['JA0412']` 지원금엔 탈락; 강남구 사용자가 서울시 전체 지원금에 통과, 서초구 지원금에 탈락. *(Review Focus 2)*
- [ ] **Step 2: 실패하는 테스트 (state)** — 왕복(`decode(encode(a))` = `a`), 한글 지역명 포함. `decodeState('#%%%')`, `'#a=abc'`, 없는 시·도, 나이 `-1`/`200`, 모르는 태그 → throw 없이 그 항목만 빠진 객체. *(Review Focus 5)*
- [ ] **Step 3~5:** 실패 확인 → 구현 → 통과, 커밋 `feat: matching and URL state`.

### Task 6: 화면

**Files:** Create `site/index.html`, `site/style.css`, `site/app.js`

**Interfaces — Consumes:** `matchItem`, `encodeState`, `decodeState`, `regionsFrom`; `data/index.json`, `data/meta.json`, `data/detail/{id}.json`.

화면 (spec 4절의 스케치 그대로):
1. `어디 사세요?` — 시·도, 시·군·구 선택.
2. `나이와 성별은요?` — 숫자 입력, 남/여 버튼.
3. `해당하는 걸 모두 골라 주세요` — 칩 버튼, `건너뛰기`. 칩 문구와 코드: 임신 준비·난임 JA0301, 임신 중 JA0302, 출산·입양 JA0303, 다자녀 JA0411, 무주택 JA0412, 1인 가구 JA0404, 한부모·조손 JA0403, 다문화 JA0401, 북한이탈주민 JA0402, 초등학생 JA0317, 중학생 JA0318, 고등학생 JA0319, 대학(원)생 JA0320, 직장인 JA0326, 구직 중 JA0327, 장애 JA0328, 국가보훈 JA0329, 질병·투병 JA0330, 농업 JA0313, 어업 JA0314, 축산 JA0315, 임업 JA0316, 창업 준비 JA1101, 자영업 JA1102, 폐업·재기 JA1103.
4. `소득 (선택)` — `잘 모르겠어요` 또는 5개 구간(예: `중위소득 50% 이하`). 구간 옆에 "기준표 보기" 접이식: 2026년 기준 중위소득 표는 구현 시 보건복지부 고시를 찾아 넣고 출처를 적는다. 못 찾으면 표 없이 복지로 모의계산 링크만 둔다.
5. 결과 — `받을 수 있는 지원금 N개`, 분야 칩 필터, 카드(이름, 지원유형, `line`, 신청기한, 배지, `자세히`). 한 번에 30개씩 `더 보기`. 0개면 `조건을 줄여 보세요` + 다시 고르기. `답 고치기`, `링크 복사`.
6. 상세 — 요약 5줄 → `신청하러 가기`(`applyUrl` 없으면 `detailUrl`, `rel="noopener"` 새 창) → 접힌 원문.

- 단계가 바뀔 때마다 해시 갱신, 뒤로 가기가 이전 질문으로 간다. `meta.sample`이면 상단에 `견본 데이터입니다` 띠.
- 원문 텍스트는 `textContent`로만 넣는다 (`innerHTML` 금지). URL은 `https:`로 시작할 때만 링크.
- 디자인: 큰 글씨(본문 17px 이상), 버튼 높이 48px 이상, 한 화면 한 질문, 차분한 한 가지 강조색. 구현 전 `anthropic-skills:frontend-design` 참고.

- [ ] **Step 1:** 구현.
- [ ] **Step 2: 확인** — `npm run build -- --sample && npm run serve` 후 Playwright 스크립트(임시, 커밋하지 않음)로: 서울특별시/강남구/34/여/무주택/잘 모르겠어요 → 결과 수가 `matchItem`으로 직접 센 값과 같음; 카드 → 상세 → 뒤로; 결과 URL을 새 탭에 열면 같은 결과; 폭 360px에서 `document.documentElement.scrollWidth <= 360`; 콘솔 오류 0.
- [ ] **Step 3:** 스크린샷(질문, 결과, 상세)을 사람에게 보여 준다. 커밋 `feat: site UI`.

### Task 7: 자동 갱신·배포 + 안내서

**Files:** Create `.github/workflows/update.yml`, `README.md`

- 워크플로: `schedule: cron '17 18 * * *'`(한국 시간 03:17) + `workflow_dispatch` + `push`(main). 단계: checkout → Node 20 → `npm test` → `npm run build`(secrets `DATA_GO_KR_KEY`, `ANTHROPIC_API_KEY`) → `data/summaries.json`이 바뀌었으면 커밋·푸시 → `actions/upload-pages-artifact`(`site/`) → `actions/deploy-pages`. `permissions: contents: write, pages: write, id-token: write`. `concurrency: update`.
- 이전 건수는 배포된 `meta.json`을 받아 `checkSafe`에 넘긴다 (없으면 `null`).
- `README.md`(한국어, 비개발자용): ① 공공데이터포털 가입·활용신청·키 복사 ② GitHub 저장소 만들기·올리기 ③ Secrets 두 개 넣기 ④ Pages를 "GitHub Actions"로 켜기 ⑤ 수동 실행 한 번 ⑥ 실패 메일이 오면 볼 곳. 요약 비용 안내 포함.

- [ ] **Step 1:** 작성. `npm test` 전체 통과 확인.
- [ ] **Step 2 (키를 받은 뒤):** `DATA_GO_KR_KEY=... node pipeline/build.mjs`를 실제로 돌려 호스트·응답 필드명·`supportConditions` 전체 페이지 조회가 되는지 확인. 다르면 `fetch.mjs`/`conditions.mjs`와 fixture를 실제 모양에 맞춰 고치고 테스트를 갱신. 그룹 판정 규칙(같은 그룹은 "하나라도 해당")이 실제 데이터와 맞는지 아는 지원금 10건(청년월세, 부모급여, 기초연금 등)으로 대조.
- [ ] **Step 3:** 커밋 `feat: daily update workflow and setup guide`.
