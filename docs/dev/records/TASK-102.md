# TASK-102: 랜딩페이지를 Cloudflare에

**상태:** 진행 중(로컬 브랜치 `feat/site-cloudflare`, 올리기 전) · **날짜:** 2026-12-27 · **앞선 기록:** [TASK-79](TASK-79.md), [TASK-81](TASK-81.md)

## 의도와 요구

- "웹페이지도 cloudflare 배포 가능람???"
- TASK-81에서는 Vercel을 권했다. 언어 이동, 응답 헤더, 한 시간마다 릴리스를 읽는 일, 그림 변환에 서버가 필요했기 때문이다.

## 결정

- **페이지는 파일로 뽑고(`output: 'export'`), 파일이 아닌 주소만 작은 Worker가 답한다** (`site/worker/index.ts`): `/`의 언어 이동, `/en`, `/download/<시스템>`. 파일 요청은 무료이고 횟수 제한이 없으며, Worker는 무료 요금제에서 하루 10만 번이다. 넘으면 `/`만 429가 된다.
- **다운로드 버튼은 고정 주소.** 누를 때 Worker가 최신 릴리스의 `latest*.yml`에서 버전과 파일 이름을 읽어 보낸다(5분 기억). 새 버전이 나와도 페이지를 다시 올릴 필요가 없고, GitHub이 답하지 않으면 릴리스 페이지로 간다.
- **그림은 빌드할 때 한 벌 더**(폭 1240, `scripts/pictures.mjs`). 휴대폰이 받는 양이 절반이다(네 장 181KB → 90KB). 처음 고른 1080은 iPhone 15가 5px 차이로 큰 그림을 받아 버렸다.
- 보안 헤더는 `public/_headers`에. Worker의 답에는 적용되지 않아 `/`에는 Worker가 같은 값을 붙이고, 테스트가 둘이 같은지 본다.
- 버린 것: **vinext**(Cloudflare가 지금 권하는 Next.js 도구, 아직 베타), **OpenNext**(페이지를 볼 때마다 Next 서버가 돌고 `proxy.ts` 지원이 실험 단계), GitHub API로 릴리스 읽기(로그인 없이는 IP마다 시간당 60번인데 Worker들은 IP를 나눠 쓴다).

## 함께 고친 것

- 설치 구역이 설치 파일이 없던 때의 글("네 줄이면 켜집니다", Node.js 필요)이었다. 받는 것을 앞에, 시스템마다 처음 여는 방법을 README의 문장으로, 소스 실행은 옆으로.
- 320px 폭에서 일본어 Windows 다운로드 버튼이 화면 밖으로 7px 나가던 것.

## 검증

- 단위 18개, 타입, 린트, 빌드(파일 181개, 8.6MB) 통과.
- Cloudflare 문서의 규칙(주소와 파일, `_headers`, 404)을 흉내 낸 서버에 실제 Worker를 물려 `pnpm check` 53개 통과. 다섯 언어의 링크 중 깨진 것 0, 다운로드 셋이 0.10.0 설치 파일로 간다.
- **아직:** 실제 Cloudflare 실행 환경(`wrangler dev`)에서는 돌려 보지 않았다. 도구를 받는 데 허락이 필요하다.

## 남은 일

- `wrangler`를 개발 의존성으로 넣고 `pnpm start`로 다시 검사, CI에 `wrangler deploy --dry-run`.
- **`src/lib/site.ts`의 `SITE_URL`을 실제 주소로**(지금은 localhost. 대표 주소, 사이트맵, 공유 이미지에 쓰인다).
- 사람이 할 일: Cloudflare 로그인, 주소 정하기. 그다음 저장소 홈페이지와 README에 링크.
- main에 푸시하면 저절로 올라가게 하려면 Cloudflare 화면에서 저장소를 연결한다(Root directory `site`).
