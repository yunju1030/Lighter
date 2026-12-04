# 횃불로 읽는 해지의 벽화

열린 문으로 들어온 인물이 자신을 붙잡는 손, 혜택을 건네는 인물, 연달아 닫힌 문을 거쳐 작은 출구에 이르는 우화다. 하나의 굽은 선이 다섯 장면을 잇는다. 첨부된 고대 벽화 두 장을 인물의 비례와 안료 표현에 참고해 각 장면을 새로 그렸다. [Active Theory](https://activetheory.net/)는 어둠 속 프레이밍, 입력에 따른 빛의 반응과 카메라 움직임을 참고한 사이트다.

- [Blender 씬](lighter-mural.blend) · [입구 렌더](renders/01-entrance.jpg) · [붙잡는 손](renders/02-journey.jpg) · [발견 직전](renders/03-before-discovery.jpg) · [출구 렌더](renders/04-discovery.jpg)
- [브라우저 입구](browser-entrance.webp) · [브라우저 출구](browser-discovery.webp) · [브라우저 시연](browser-walkthrough.webm) · [웹용 GLB](../../public/mural/lighter-mural.glb)

## 에셋 출처

| 에셋 | 작업 내 적용 | 라이선스 |
| --- | --- | --- |
| [Rock Face](https://polyhaven.com/a/rock_face) · Greg Zaal, Dario Barresi | 암벽의 색과 결, 노멀. 직접 그린 안료를 돌 표면 색에 합성했다. | CC0 |
| [Rock Face 02](https://polyhaven.com/a/rock_face_02) · Dario Barresi, Rico Cilliers | 암벽 스캔을 디시메이트해 전경과 천장 턱에 배치했다. | CC0 |
| [Moonless Golf](https://polyhaven.com/a/moonless_golf) · Greg Zaal | Blender 씬의 어두운 환경광 HDRI. | CC0 |

[Poly Haven의 CC0 정책](https://polyhaven.com/license)은 수정과 재배포를 허용한다. 벽화, 벽을 따르는 동선, 출구, 박쥐의 몸과 날개는 이 작업에서 제작했다.

## 씬 다시 만들기

프로젝트 루트에서 Blender 5.3 및 Pillow와 NumPy가 설치된 Python을 사용한다. macOS 기본 설치의 Blender 실행 파일은 `/Applications/Blender.app/Contents/MacOS/Blender`에 있다.

```sh
node scene/prepare-assets.mjs
python3 scene/mural/paint.py
blender -b --python-exit-code 1 --python scene/mural/build.py
node scene/mural/posters.mjs
npx --yes @gltf-transform/cli@4.5.1 optimize \
  .asset-cache/mural/mural-source.glb public/mural/lighter-mural.glb \
  --flatten false --join false --instance false --palette false --simplify false \
  --texture-compress webp --texture-size 1600
```

Blender 카메라와 브라우저 카메라는 `path.json`을 공유한다. Three.js의 레이가 암벽에서 실제로 맞힌 지점을 향해 스폿 조명을 움직인다. 조명에 비대칭 감쇠와 미세한 시간 변화를 적용하고, 암벽과 박쥐가 그림자를 주고받는다. 박쥐와 암벽 틈은 GLB 메시다. 마지막 구간을 비추거나 스크롤로 가까워지면 같은 발견이 한 번 재생된다. 시작 버튼을 누르면 틈 안쪽의 바위가 벌어지고 기존 `/start`로 이동한다.

## 확인한 흐름

Chrome 데스크톱에서 포인터 조명과 정지 상태의 일렁임, 정방향·역방향 스크롤, 박쥐의 한 번뿐인 비행, 출구의 빛이 넓어진 뒤 시작 화면으로 이동하는 흐름을 확인했다. 시연 영상의 작은 원은 녹화용 포인터 표시다. iPhone 14 크기의 터치 에뮬레이션과 모션 감소·WebGL 비활성화·JavaScript 비활성화 경로에서도 시작 화면으로 들어갔다. 샘플 프로젝트를 열어 캔버스까지 이동하는 동안 벽화 에셋 요청은 없었다.
