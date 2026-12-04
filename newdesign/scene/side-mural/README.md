# 통로의 해지 벽화

첫 번째 랜딩의 동굴과 카메라 경로에 추가되는 오른쪽 벽 장면이다. Blender에서 오른쪽 암벽 두 구간의 돌출부를 낮추고 작아진 안료 메시를 투영했다. 해지 버튼 앞에는 박쥐를 배치했다. 브라우저에서 횃불이 버튼에 닿으면 박쥐가 달아나고 아래쪽에 환호하는 두 사람이 드러난다. 벽화는 한 번만 반응하며 카메라는 첫 버전의 마지막 LIGHTER 공간으로 계속 이동한다.

[Blender 씬](lighter-side-mural.blend) · [비추기 전](before.jpg) · [비춘 뒤](after.jpg) · [벽화 GLB](../../public/cave/side-mural.glb)

벽화 안료는 `paint.py`에서 제작했다. 박쥐 모델은 [앞선 벽화 시안](../mural/README.md)의 자체 제작 모델이고 암벽과 조명은 [첫 동굴](../README.md)을 사용한다.

```sh
python3 scene/side-mural/paint.py
blender -b scene/lighter-cave.blend --python-exit-code 1 --python scene/side-mural/build.py
npx --yes @gltf-transform/cli@4.5.1 optimize \
  .asset-cache/side-mural/source.glb public/cave/side-mural.glb \
  --flatten false --join false --instance false --palette false --simplify false --prune false \
  --texture-compress webp --texture-size 1440
node -e 'require("sharp")("scene/side-mural/after.jpg").webp({quality:85}).toFile("public/cave/side-mural.webp")'
```

[10초 브라우저 녹화](browser-walkthrough.webm) · [벽화 발견](browser-wall.jpg) · [마지막 LIGHTER 화면](browser-finale.jpg)
