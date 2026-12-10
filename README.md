# 厨房桌上的推土机 · Tabletop Studio

[打开推土机交互展台](https://icebearhound.github.io/tabletop-studio/)：拖动旋转，切换彩色 PBR、灰模或线框，查看履带与铲斗近景，或下载彩色和几何 GLB。

**仅作计算机图形学课程作业 · 非商业展示。** 原始照片、原版实拍图集和训练权重不随站点发布；原贴图可在课程交付的离线预览 `Orbit.html` 中查看。见 [Kitchen 数据集来源与许可](ATTRIBUTION.md#kitchen)。

## 在本地运行

- 在仓库根目录运行 `python -m http.server 8000`，打开 [http://localhost:8000/](http://localhost:8000/)。
- 修改 `kitchen/view.js` 后运行 `npm ci` 和 `npm run build`。构建产物为 `kitchen/viewer.js`。
- 运行 `npm test` 检查首页、模型交互、移动端布局和两种 GLB 下载。若 Chrome 不在默认路径，将 `CHROME_PATH` 设为 Chrome 的可执行文件路径。
- 更新公开模型时，使用 `python kitchen/prepare_course_materials.py <本地Kitchen.glb> kitchen/Kitchen-Course.glb` 生成课程配色版（需要 NumPy、Pillow），再用 `kitchen/prepare_geometry.py` 单独生成无贴图版。
