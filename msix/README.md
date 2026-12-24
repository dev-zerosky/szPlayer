# szVideoPlayer Microsoft Store 패키지

Windows x64에서 Node.js 22.16 이상과 npm을 사용합니다. 프로젝트 루트에서
`npm ci`와 `node node_modules/electron/install.js`를 실행해 빌드 환경을 준비합니다.
첫 빌드에서는 Microsoft Windows SDK BuildTools 10.0.26100.9457을 NuGet에서
`.runtime`으로 내려받고 SHA-256을 확인합니다.
ARM64용 Electron은 설치된 x64 버전과 같은 버전을 받아 SHA-256을 검증합니다.
ARM64용 Koffi 등 실행 의존성은 잠금 파일을 기반으로 `.runtime/msix-arm64/`에 별도로 설치합니다.
두 아키텍처의 실행 파일, FFmpeg, Koffi 형식을 확인한 후 하나의 MSIX 번들을 생성합니다.

## 로컬 검증

- `npm run dist:msix:test`로 임시 제품 ID를 사용한 패키지를 생성합니다.
- 출력 위치는 `dist/msix/test/`입니다. 파일명에 `TEST`가 붙습니다.
- 미서명 검증본은 Store에 제출하지 마세요. 일반적인 더블클릭 설치에는 신뢰할 수 있는 서명이 필요합니다.

## 제출용 빌드

1. [Partner Center](https://partner.microsoft.com/dashboard)에서 MSIX 앱 이름을 예약합니다.
2. `msix/identity.example.json`을 `msix/identity.json`으로 복사합니다.
3. 제품 ID 페이지와 예약 정보에서 다음 값을 정확히 옮깁니다.

| JSON 키 | Partner Center 값 |
| --- | --- |
| `name` | Package/Identity/Name |
| `publisher` | Package/Identity/Publisher 전체 값, CN= 포함 |
| `publisherDisplayName` | Package/Properties/PublisherDisplayName |
| `displayName` | 예약한 앱 이름 |

4. `npm run dist:msix` 또는 `npm run dist:win`을 실행합니다.
5. `dist/msix/store/`에서 해당 버전의 `*-x64-arm64.msixbundle` 파일 하나를 선택해 Partner Center에서 검증합니다.

제품 ID 파일은 Git과 앱 패키지에 포함되지 않습니다. 계정 비밀번호나 인증 키는 필요하지 않습니다.
빌드 명령은 자동으로 제출하거나 게시하지 않습니다.

## 버전과 심사

- `package.json` 버전이 `1.0.0`이면 MSIX는 `1.0.0.0`입니다. 다음 제출 전에 앱 버전을 높이세요.
- [패키지 요구 사항](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements)에 따라 마지막 자리는 0으로 유지합니다.
- `runFullTrust`는 Electron 데스크톱 프로세스 실행에 사용합니다. 심사 시 사용자가 선택한 로컬·네트워크 영상 및 자막 열기, 재생목록 생성, 화면 캡처 저장 기능을 설명하세요.
- 지원 확장자는 `associations.js`에서 매니페스트로 가져옵니다. 기본 앱은 Windows 설정에서 사용자가 선택합니다.
- 기존 Velopack 설치본과 MSIX는 별도 제품으로 취급됩니다. 기존 설치본의 자동 이전이나 제거는 수행하지 않습니다.
