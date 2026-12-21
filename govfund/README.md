# Government funding module

실제 저장소: https://github.com/asea-college/asea · 경로: `govfund/` · 예정 주소: https://asea-college.github.io/asea/govfund/

## 로그인 없는 전체 자료 조회

소유자의 요청에 따라 모든 방문자가 로그인 없이 기관 프로필, 자격, 증빙 파일, 출처·URL·키워드, 공고, 판정·준비 상태, 보고서·이력을 조회할 수 있습니다. 읽기 공개 범위에는 이후 등록하는 업무 자료와 증빙도 포함됩니다. 계정 테이블과 계정 권한 변경 이력은 공개하지 않습니다. 익명 사용자는 등록·수정·삭제할 수 없습니다. 관리 기능은 별도 인증과 관리자 권한을 사용합니다. `bangdw` 계정이나 새 비밀번호는 만들지 않았습니다.

신규 설치 시 `schema.sql` 다음 `public-read.sql`을 적용합니다. 운영 DB에는 두 구조가 적용되었습니다. 비로그인 초기 진입과 로그아웃은 모두 공개 조회로 연결됩니다.

기존 GitHub Pages + Supabase `asea-workspace` 인증을 재사용합니다. 다른 업무 테이블·서비스워커·루트 리디렉션을 변경하지 않습니다. `gf_` 접두사는 명세의 16개 데이터 모델을 구분합니다. 모델별 상세 필드는 `data` JSONB에 저장하며 관계·역할·상태·시각·URL 중복은 SQL 제약으로 관리합니다.

## 구현 범위

- 기관 프로필, 단독/컨소시엄 역할별 자격, 비공개 증빙(PDF/PNG/JPEG 10MB), 출처·복수 URL·키워드 묶음 CRUD와 비활성화
- 기존 계정 로그인, 별도 정부사업 admin/reviewer/reader 권한. 신규 가입자·기존 다른 앱 관리자는 자동 권한 없음
- 공개 RSS/Atom 및 XML API 수집, 출처별 오류·시도 횟수·수집 수·마지막 성공 확인
- HTTPS/443·서버 고정 허용 도메인·모든 DNS 응답의 공개 IP 검사, TLS 호스트 검증, IP 고정 연결, 리디렉션 재검사, 응답 제한. 소스 요청에 Supabase 인증정보 전송 안 함
- 공고 URL/공고번호/제목+발행기관의 정확 일치 중복 통합, 출처별 관측 기록, 원문 비교 변경 표시
- 일정·첨부 원문 확인 입력, 현재 시각 상태 계산, 7/3/1일 마감 표시, 자격 확인 필요 기본 판정과 수동 근거 기록
- 신청 준비 상태·담당자·메모, 게시기간·출처·검색어·판정 필터
- 0건·부분 실패를 포함한 날짜별 영구 보고서, 프로필·증빙·판정 스냅샷, CSV(수식 방어)/브라우저 PDF 인쇄
- 수집 결과·이력·보고서를 단일 DB 트랜잭션으로 저장, 실행 키별 중복 보고 방지, GitHub 원격 예약 및 시험 조회 디스패치

## 운영 연결 순서

1. 신규 설치에만 `schema.sql`, `public-read.sql`을 차례로 적용합니다. 현재 운영 프로젝트에는 이미 적용했습니다. 신규 모듈이므로 기존 자료를 바꾸지 않습니다. `gf_users`에 실제 관리자 계정 UUID를 등록합니다. SQL 예: `insert into public.gf_users(id,role) values ('실제 auth.users UUID','admin');`. reviewer는 판정/준비 상태 변경, reader는 보고서 조회용입니다. 회원 역할 변경은 운영자가 SQL로 수행합니다.
2. GitHub Actions secrets에 `GOVFUND_SUPABASE_URL`, `GOVFUND_SUPABASE_SERVICE_ROLE_KEY`를 설정합니다. 서비스 키는 파일·PR·브라우저·로그에 넣지 않습니다. 이 저장소는 public이므로 워크플로와 의존 변경에 대한 보호·리뷰가 필요합니다.
3. `dispatch.ts`를 `govfund-dispatch` Edge Function으로 배포합니다(JWT 검증 사용). 함수 비밀 저장소에 이 저장소의 Actions write 권한만 있는 fine-grained token을 `GOVFUND_GITHUB_TOKEN`으로 설정합니다. 기존 서비스 키 서버 환경을 사용합니다.
4. PR을 main에 반영하면 기존 Pages가 `/asea/govfund/`를 배포합니다. 관리자 로그인 → URL·키워드 등록 → 시험 조회 → 실행 로그와 보고서 생성 확인 순서로 검증합니다. 시험 조회는 GitHub 원격 작업이라 대기 시간이 발생할 수 있습니다.
5. 기본 출처를 실제 정책에 맞게 활성화합니다. 초기 자격은 비어 있고 법적 지위를 추정하지 않습니다. 첨부파일은 **링크만** 저장합니다.
6. 아래 ChatGPT 작업을 연결한 후 첫 실제 실행에서 도구 접근/보고서 접근을 검증합니다. 웹 저장과 채팅 알림은 독립적입니다.

## 출처 확인

기업마당 공식 API 안내: https://www.bizinfo.go.kr/apiDetail.do?id=bizinfoApi (인증키 필요). URL 쿼리의 API 비밀키는 공용 테이블에 저장하지 말고 별도 서버 자격정보 매핑을 추가한 뒤 사용하세요. 현재 수집기는 인증이 필요 없는 공개 XML 피드만 지원합니다.

중소벤처기업부 공식 RSS 안내: https://www.mss.go.kr/site/smba/contents/view.do?menuCd=20905000000002024122902&siteCd=smba · 피드 https://mss.go.kr/rss/smba/board/310.do . 실제 접근 결과는 `SOURCE-CHECK.md` 참조.

고용노동부/지방청 HTML은 범용 링크를 공고로 오인하지 않도록 전용 파서가 준비되기 전 수동 확인으로 기록합니다. JSON API, 로그인/CAPTCHA 우회, 자동 원본 사본 보관은 구현하지 않았습니다. 출처 등록은 수집 허용으로 간주하지 않습니다.

## 예약과 알림의 정확한 한계

GitHub Actions의 `0 23 * * *`는 한국시간 08:00 예약이며 노트북과 무관합니다. GitHub의 대기·지연·비활성화 정책 때문에 **정각 실행 SLA를 보장하지 않습니다**. 정각 보장이 운영 필수라면 관리형 스케줄러/큐 워커로 같은 Python 명령을 실행해야 합니다. 피드 재시도는 최대 3회입니다. 보고서 저장 이후 알림 장애는 보고서를 취소하지 않습니다.

ChatGPT 예약 작업 제안: Asia/Seoul 매일 08:20. 작업 지침은 `CHATGPT-TASK.md`에 있습니다. 현재는 예약 작업을 만들지 않았습니다. 실제 보고서가 없는 상태에서 빈 알림을 발송하지 않기 위함입니다. ChatGPT 도구 접근 권한은 예약 실행 환경에서 별도로 검증해야 합니다.

## 검증 및 남은 운영 검증

`python -m unittest discover -s govfund/tests -v` · `node --check govfund/app.js` · `npx playwright test -c govfund/tests/playwright.config.cjs`.

개발 검증: 수집/경계/SSRF 단위 테스트 22개, API 모의 연결을 사용하는 브라우저 테스트 3개, 기존 DB에서 BEGIN/ROLLBACK으로 SQL/RLS/원자 저장/중복 실행/스냅샷 검증 통과. 운영 자격정보와 실제 원격 시험 조회는 별도 검증 대상입니다.
SQL/RLS 및 원자 저장 통합 검증은 `tests/db-check.sql`을 **BEGIN/ROLLBACK 안에서** 실행합니다. 프로덕션 운영 전에 신규 사용자/독자/검토자/관리자 실제 세션 및 Storage 업로드·다운로드를 검증하세요. 익명 사용자의 자료 조회 허용·쓰기 거부·계정 데이터 비공개는 tests/public-read-check.sql로 검증했습니다.

일정은 timezone 포함 ISO 8601만 사용합니다. 원문에 날짜만 있으면 마감 시각을 만들지 않습니다. 제목+기관 일치는 연도/차수까지 동일할 때만 안전하므로 번호 없는 공고 중복은 운영 검토가 필요합니다. 법적 적합성은 자동 확정하지 않습니다. HTML 정책별 수집기, 원본 자동 보관, JSON API, 추가 알림 채널은 후속 확장 지점입니다.
