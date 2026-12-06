# Lighter 동굴

입구부터 마지막 방까지 하나의 Blender 씬이다. 8개 구간으로 나눈 암반은 경계에서 같은 정점과 UV를 사용한다. 웹에서도 같은 메시와 카메라 기준점을 사용한다. 스크롤 위치는 연속 카메라 경로에 매핑되며, 포인터 또는 터치용 경로 조준점에서 쏜 레이가 암반에 닿는 위치로 횃불을 이동한다.

[Blender 원본](lighter-cave.blend) · [입구 렌더](renders/01-entrance.jpg) · [통로 렌더](renders/02-passage.jpg) · [로고 공개 렌더](renders/03-reveal.jpg) · [웹용 GLB](../public/cave/lighter-cave.glb)

## 에셋 출처

| 에셋 | 작업 내 적용 | 라이선스 |
| --- | --- | --- |
| [Rock Face](https://polyhaven.com/a/rock_face), Greg Zaal · Dario Barresi | 암반의 1K 알베도, 노멀, ARM. 알베도는 색과 명도를 조정했다. | CC0 |
| [Rock Face 02](https://polyhaven.com/a/rock_face_02), Dario Barresi · Rico Cilliers | 사암 스캔을 디시메이트하고 알베도를 조정한 뒤 벽·바닥에 매입했다. | CC0 |
| [Moonless Golf](https://polyhaven.com/a/moonless_golf), Greg Zaal | Blender 씬의 1K HDRI. 낮은 강도로 반사광에 사용했다. | CC0 |

세 에셋은 [Poly Haven CC0 정책](https://polyhaven.com/license)에 따라 수정·재배포할 수 있다. 동굴의 전체 지형·동선과 안내등·로고 표식은 이 씬에서 제작했다. 글자는 Blender 기본 폰트를 메시로 내보냈다. [Active Theory](https://activetheory.net/)는 프레이밍, 반사광, 입력에 따른 공간의 반응을 참고한 사이트다.

## 다시 빌드하기

프로젝트 루트에서 의존성을 설치한 후 실행한다. macOS에서 Blender를 기본 위치에 설치했다면 아래의 `blender`를 `/Applications/Blender.app/Contents/MacOS/Blender`로 바꾼다.

```sh
node scene/prepare-assets.mjs
blender -b --python-exit-code 1 --python scene/build_cave.py
node scene/prepare-assets.mjs posters
npx --yes @gltf-transform/cli@4.5.1 optimize \
  .asset-cache/cave-source.glb public/cave/lighter-cave.glb \
  --join false --instance false --palette false --simplify false \
  --texture-compress webp --texture-size 1024
```

`scene/camera.json`은 Blender 렌더와 웹 카메라가 공유하는 위치·시선·수직 화각 기준점이다. GLB 정점 색에 정적 조도와 가시성을 굽는다. 웹은 이를 PBR 간접광으로 사용하고, 횃불 한 개의 조명과 가까운 그림자를 갱신한다. `/start`에는 기존 개인·팀 선택 UI가 연결되어 있다.

## 브라우저 확인

[13초 시연 녹화](browser-walkthrough.webm)는 Chrome에서 포인터를 옮겨 암벽을 비추고, 휠로 끝까지 진행한 뒤 입구로 돌아와 ‘시작하기’를 누르는 흐름이다. 원형 표시는 녹화에서 마우스 위치를 보여 준다.

Chrome 데스크톱과 iPhone 14 크기의 터치 에뮬레이션에서 검증했다. 모션 감소, WebGL 비활성화, JavaScript 비활성화에서도 정지 화면에서 ‘시작하기’로 진입했다. 개인 흐름에서는 번들 ZIP을 열어 프로젝트 캔버스까지 확인했고, 팀 흐름에서는 팀 프로젝트 만들기 화면까지 확인했다.

## 3D 기록실 파일철

`archive/record-binder.blend`에서 플라스틱 표지, 링, 종이와 조명을 각각 편집할 수 있다. 1프레임은 닫힌 자세이고 52프레임은 펼친 자세다. 웹은 `CoverHinge`와 `PaperHinge`를 조작하고, `FrontLabel`과 `SpineLabel`에 라이브러리의 유형명을 인쇄한다.

프로젝트의 `newdesign` 디렉터리에서 다음 명령을 실행하면 편집 원본을 보존하면서 `public/archive/binder.glb`를 다시 만든다.

```sh
blender -b scene/archive/record-binder.blend -P scene/archive/export_binder.py
```
