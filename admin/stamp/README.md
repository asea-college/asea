# 인장 사용 대장

- 사용자: https://asea-college.github.io/asea/admin/stamp/
- 관리자: https://asea-college.github.io/asea/admin/stamp/manager/
- A4 출력: https://asea-college.github.io/asea/admin/stamp/print/
- PDF: https://asea-college.github.io/asea/admin/stamp/print/stamp-a4.pdf

사용자명과 소속은 필수 직접 입력이며 학교 계정 인증을 의미하지 않습니다. 소속 16개는 사용자 지정 순서입니다. QR 접속일시는 서버 시작 응답, 등록일시는 DB 시각으로 기록합니다. 관리자 표시는 한국시간이며 날짜 필터는 등록일시 기준입니다.

## 운영 구성

기존 GitHub Pages에 정적 화면을 제공하며 기존 Supabase asea-workspace의 `stamp-register` Edge Function과 별도 `stamp_` 테이블을 사용합니다. 기존 업무 테이블과 인증 계정은 변경하지 않습니다. `schema.sql`은 최초 설치용입니다. 운영 DB에는 적용되어 있습니다. `edge.ts`는 배포된 함수의 소스입니다. 공개 등록을 받으므로 JWT 게이트는 비활성화되어 있고, 관리자 요청은 함수 내부에서 별도 세션을 검증합니다.

비밀번호는 서버 DB에 bcrypt 해시로 저장하고 HTML/JS/Git에는 포함하지 않습니다. 관리자 세션은 4시간 후 만료되며 해시만 DB에 저장합니다. 로그아웃 시 폐기합니다. 테이블과 RPC는 anon/authenticated 접근이 차단되고 RLS가 켜져 있습니다. 서버 service_role만 접근합니다. 로그인은 IP당 10분 10회, 등록은 IP당 10분 60회 제한합니다. 동시 요청 제한은 DB 원자적 증가로 처리합니다. 공유망의 등록 요청도 같은 제한에 포함됩니다.

등록 요청 UUID로 중복 등록을 방지하며 저장 실패 시 입력을 보존합니다. 관리자는 기간/소속/인장/용도/상태/검색 필터, 30건 페이지, 전체 필터 결과 CSV 다운로드, 상세 조회와 사유를 남기는 취소를 사용할 수 있습니다. CSV는 UTF-8 BOM과 수식 입력 방어를 적용합니다. 취소는 원본을 삭제하지 않고 별도 audit에 원자적으로 기록합니다. 인장별 수치는 취소되지 않은 기록 기준입니다.

## 검증

모바일 390px 화면과 실제 Edge Function으로 등록 및 조회, 16개 소속, 내부/대외 전환, 수량, 미인증 목록 차단, 틀린 비밀번호 거부, 관리자 인증, 검색, 취소, CSV 다운로드, 로그아웃을 검증했습니다. 검증용 기록은 운영 DB에서 제거했습니다. A4 PDF는 한 페이지와 한글 렌더링을 확인했습니다.

PDF 인쇄는 A4 세로, 실제 크기(100%)로 설정합니다. HTML 직접 인쇄 시 머리글과 바닥글은 해제합니다. 안내문에는 관리자 비밀번호를 표시하지 않습니다.
