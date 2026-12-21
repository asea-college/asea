# Report Transfer — F2+T 공통 편집기

접속 경로는 기존 `/asea/report-transfer/`를 유지합니다. `textconvert` 페이지는 만들지 않습니다.

## 공통 기능

설치형 F2+T의 HTML/JS/CSS와 문서 변환 Python 코드를 그대로 배포합니다.

- 기안문, 학사정보, 한컴독스용 서식 복사와 HTML/RTF 출력
- DOCX·HWP·HWPX 가져오기·저장 및 생성 파일 재읽기 검증
- 원문의 빈 줄 보존, AI 강조 기호 정리, 굵은 글씨와 링크 유지
- 표·이미지·문단·위계 편집, 표 끝 드래그, 실행 취소/다시 실행
- 용지 설정, 페이지/두 페이지 보기, PDF 인쇄, 문서 발표와 필기
- 브라우저 문서함·양식·버전 이력·임시저장, JSON 백업
- 모바일 원본/편집/속성 전환, 터치 확대·표 끝 드래그, 홈 화면 웹앱 설치

상단의 색상 조합 저장 `+`는 글자색·배경색 선택창 안의 **색상 조합 저장**으로
옮겼습니다. 모바일에서는 메뉴가 줄바꿈되고, 휴대폰 세로/가로와 태블릿 터치
환경에서는 한 번에 하나의 편집 패널을 표시합니다. 문서 모델과 출력 용지 규격은
데스크톱과 같습니다.

## 모바일 웹앱 설치

상단 **앱 설치**를 누릅니다. 설치 API를 제공하는 브라우저에서는 브라우저의
설치 확인창으로 연결합니다. 아이폰·아이패드에서는 Safari의 **공유 → 홈 화면에
추가** 안내를 표시합니다. 설치 후에는 독립된 창으로 열리며 화면 안전 영역을
반영합니다. 설치되지 않은 브라우저에서도 같은 주소로 모든 웹 기능을 사용합니다.

편집 화면은 최초 캐시 완료 후 오프라인에서도 다시 열 수 있고 임시저장도 복원됩니다.
파일 변환 라이브러리는 처음 사용할 때 인터넷에서 내려받으므로, 최초 파일 변환은
온라인 상태에서 진행합니다. 설치 버튼은 임의로 앱을 설치하지 않으며 사용자 확인을
거칩니다. 기기·브라우저마다 설치 UI와 지원 범위가 다를 수 있습니다.

파일 변환은 Web Worker의 고정 버전 Pyodide에서 설치형과 동일한
`document_formats.py`, python-docx 1.2.0, python-hwpx 6.12.0을 실행합니다.
문서 원문은 네트워크로 전송하지 않습니다. 최초 실행과 파일 변환기 초기화에는
공개 라이브러리 다운로드가 필요합니다. 초안과 문서함은 기기·브라우저별로 저장됩니다.
기존 웹판의 localStorage 초안은 삭제하지 않고 새 문서함으로 가져옵니다.

## 브라우저와 설치형의 차이

- 웹의 PDF 저장은 운영체제 인쇄 창에서 **PDF로 저장**을 선택합니다.
- PC 서체 조회에는 브라우저 권한이 필요하며, 없는 서체는 대체 글꼴로 표시됩니다.
- PowerPoint 원본 애니메이션 재생과 PPTX의 PowerPoint 변환은 설치형 전용입니다.
  웹에서는 PDF를 불러와 발표·필기할 수 있습니다. 이는 웹에서 PC 프로그램을
  임의 실행할 수 없기 때문이며, 일반 편집·한컴독스·HWP/HWPX 출력과 무관합니다.
- 브라우저 클립보드는 HTML·텍스트·PNG를 사용합니다. 네이티브 RTF가 필요하면
  RTF 다운로드 또는 설치형 F2+T를 사용합니다.

## 소스 갱신

현재 설치형 AHK 폴더에서 실행합니다. 문서·메모·사용자 설정은 복사하지 않습니다.

```powershell
python scripts/sync-report-transfer.py --source C:/path/to/AHK
python scripts/sync-report-transfer.py --source C:/path/to/AHK --check
python scripts/check-report-transfer.py
npm ci --ignore-scripts
npm run test:report-transfer
```

`--watch`는 공통 소스 변경을 감지해 배포 파일과 `release.json`을 재생성합니다.
공통 파일을 웹에서만 직접 수정하면 다음 동기화 때 되돌아가므로, 설치형의
`shared/` 원본을 수정합니다. 브라우저 어댑터만 `browser/`에서 관리합니다.
Git에 게시된 정상 릴리스만 온라인에 적용하며, 서비스 워커는 파일 무결성을
확인한 뒤 묶음 전체를 캐시합니다. 열린 문서는 자동 새로고침하지 않습니다.
새 버전 버튼을 누르면 현재 초안을 저장하고 최신 코드로 전환합니다.

### 요청한 자동 게시 연결

전용 `main` 체크아웃에서 아래처럼 설정하면 F2+T를 열 때 코드 감시 프로세스를
한 개만 실행할 수 있습니다. AHK의 `_TableEditor_Open()`에서
`shared/py/report_transfer_sync.py`를 실행하는 연결이 필요합니다.

```powershell
python scripts/install-report-transfer-sync.py --source C:/path/to/AHK --checkout C:/path/to/asea-main --enable
```

감시기는 공통 소스 변경을 묶어 코드 검증과 전체 브라우저 검사를 실행한 뒤
`report-transfer/` 코드만 커밋·게시합니다. 문서·메모·설정은 게시하지 않습니다.
Git 충돌·검사 실패·인증 오류가 있으면 기존 온라인 버전을 유지합니다.
실행 로그는 `%LOCALAPPDATA%/AHKWork/report-transfer-sync.log`에 남습니다.
비활성화는 `shared/data/report_transfer_sync.json`의 `enabled`를 `false`로
바꾸고 실행 중인 감시 프로세스를 종료합니다. 온라인 공개에는 GitHub Pages
배포 시간이 추가되며, 열린 웹 편집기는 저장 후 새 버전 버튼으로 전환합니다.

## 검증

`npm run test:report-transfer`는 실제 Chromium에서 전체 출력 목록, 공통 편집,
빈 줄·표 크기 조절·실행 취소, 기존 학사정보/내어쓰기/강조 기호 회귀 검사,
문서함 버전 복원, 브라우저 DOCX·HWPX·HWP 왕복 변환을 검사합니다.
실제 그룹웨어·학사정보 서버에서 저장 후 유지되는 서식은 해당 시스템의
HTML 필터 정책에 따라 별도 확인이 필요합니다.
