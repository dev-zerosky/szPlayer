# szPlayer
Electron 기반 로컬 동영상 플레이어입니다.

## 개발 환경에서 실행

Node.js와 npm이 설치된 환경에서 프로젝트 루트에서 실행합니다.

```sh
npm install
npm start
```

동영상을 창에 끌어 놓거나 **Ctrl+O**로 선택하면 재생이 시작됩니다.
**← / →**로 5초씩, **Ctrl + ← / →**로 30초씩 앞뒤로 이동합니다.
지원하는 파일 형식과 코덱은 Electron의 기본 미디어 지원 범위에 따릅니다.

## 자동 반영

`npm run dev`로 실행하면 HTML, CSS, 렌더러 변경 시 창이 새로고침되고
메인 프로세스 코드나 package.json 변경 시 앱이 재시작됩니다.
이때 재생 중인 영상은 닫힙니다. 앱을 종료하면 파일 감시도 끝납니다.

## Windows 설치 파일

Windows x64에서 Electron을 처음 설치한 뒤 `npm start`로 한 번 실행해
Electron 바이너리를 준비합니다. 이후 `npm run dist:win`을 실행하면
`dist/squirrel/<버전>/szPlayerSetup.exe`에 Squirrel.Windows 설치 파일이 생성됩니다.
일반 설치에는 이 파일 하나만 필요합니다.

## 자동 업데이트

[최신 설치 파일](https://github.com/dev-zerosky/szPlayer/releases/latest/download/szPlayerSetup.exe)을 실행합니다.
0.1.0 사용자는 한 번 직접 설치해야 합니다. 0.1.1부터 Windows 설치본은
시작 시와 이후 4시간마다 GitHub Releases를 확인합니다.
새 버전은 백그라운드에서 다운로드하고 다음 실행 시 적용합니다.

## Windows 기본 앱 연결

0.1.2부터 설치본은 현재 사용자의 기본 앱 목록에 szPlayer를 등록합니다.
설치 및 업데이트 시 동영상 확장자를 한꺼번에 등록합니다.
설치본에서 **Ctrl+Shift+D**를 누르면 Windows 기본 앱 설정이 열립니다.
기본 앱 변경은 Windows에서 직접 선택해야 합니다. 재생 여부는 파일 내부의 코덱에 따라 달라집니다.
동영상 재생을 시작할 때 해당 확장자가 연결되지 않았다면 설정을 열지 묻습니다.
Windows 설정에서 확장자를 선택한 뒤 szPlayer를 지정하세요.
‘나중에’를 선택하면 같은 실행 세션에서는 해당 확장자에 대해 다시 묻지 않습니다.
탐색기에서 연결된 로컬 파일을 열면 기존 창에서 재생합니다.
