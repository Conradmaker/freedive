# TASK-103: README의 라이선스 문단에서 다른 프로젝트 이름 빼기

**상태:** 완료 · **날짜:** 2026-12-28 · **앞선 기록:** [TASK-32](TASK-32.md)

## 의도와 요구

- "리드미랑 라이센스 부분에 왜 다른 오픈소스가 있는거야?? 라이센스 부분에서 affect나 다른 oss같은거 다 빼."

## 결정

- 다섯 언어 README의 라이선스 문단은 `MIT © 2026 Conradmaker`만. 아이디어를 얻은 곳은 밝힐 의무가 없고, 코드의 고지는 README가 아니어도 된다.
- `docs/providers.md`의 라이선스 문단에서도 이름을 뺐다. `LICENSE`에는 처음부터 우리 이름만 있었다.
- **남긴 것:** `THIRD_PARTY_NOTICES.md`와 `affectui/NOTICE.affectui.md`. 옮겨 온 코드가 실제로 들어 있다(affectUI 컴포넌트 19개 파일, 다른 프로젝트에서 고쳐 쓴 파일 약 20개, Lobe Icons의 로고). MIT와 Apache-2.0은 그 코드를 배포하는 동안 저작권 고지를 함께 두라고 한다. 지우면 라이선스 위반이다.
- 고지까지 없애려면 그 코드를 우리 코드로 새로 써야 한다. 가장 큰 덩어리는 affectUI 컴포넌트(약 6,200줄)다.

## 검증

- README 다섯 개에 다른 프로젝트 이름 0. README와 릴리스 테스트 16개 통과. GitHub의 라이선스 표시는 MIT(`LICENSE`).
