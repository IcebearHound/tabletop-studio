# 桌面成形 · Tabletop Studio

一个多视角照片到 3D 桌面的课程项目展示页。切换 HILO 06 / HILO 28，旋转或俯视场景、切换灰模，再拖动分界线对照同机位的实拍与重建。网页上的「下载 GLB」导出当前场景。

[在线打开交互展台 · GitHub Pages](https://icebearhound.github.io/tabletop-studio/)

![交互展台截图](preview.png)

## 打开或修改

- 在 GitHub 下载仓库 ZIP，解压后直接用浏览器打开 `index.html`。页面和两个展件可离线使用。
- 样式和文案位于 `style.css`、`index.html`，`app.js` 是展台交互源码。修改 JS 后运行 `npm ci` 和 `npm run build`。构建后的 `assets/exhibit.js` 随仓库提供。
- `npm test` 用 Chrome 检查离线渲染、对照滑块、场景切换和 GLB 下载。若 Chrome 不在系统默认路径，将 `CHROME_PATH` 设为可执行文件路径。
- `prepare_assets.py` 用模型实验的导出文件生成展示素材。需要更新素材时，设置 `EXHIBIT_RESULTS_DIR` 指向已有的实验结果目录，准备 NumPy 和 Pillow，然后运行 `npm run build:assets`。Windows 下可用 `EXHIBIT_PYTHON` 指定 Python 路径。

## 评估与素材

展示成绩来自两个场景的留出视角复测。F@10 mm 衡量模型与参考扫描表面在 10 mm 内的双向匹配；轮廓 IoU 衡量物体投影的像素重叠。

实拍与重建贴图来自 Song、Li、Banerjee 和 Banerjee 的 [HILO 数据集](https://doi.org/10.5281/zenodo.15263380)（CC BY 4.0）。见[完整素材署名](ATTRIBUTION.md)。仓库包含展示页源码、两个可旋转展件及实拍对照；训练数据、参考扫描及权重请从各自的来源获取。

## Kitchen：推土机材质展台

[在线查看彩色推土机](https://icebearhound.github.io/tabletop-studio/kitchen/)：旋转模型、切换 PBR／灰模／线框，或下载彩色和几何 GLB。**仅作课程作业 · 非商业展示。** 原始照片和原版实拍图集不随站点发布，可在「本机彩色预览」打开随作业交付的原版 GLB。见 [Kitchen 数据集来源与许可](ATTRIBUTION.md#kitchen)。

Kitchen 预览需 HTTP（在本目录运行 `python -m http.server`）。有本地带贴图重建模型时，用 NumPy、Pillow 运行 `python kitchen/prepare_course_materials.py <本地Kitchen.glb> kitchen/Kitchen-Course.glb` 重做公开贴图；几何下载由 `kitchen/prepare_geometry.py` 单独生成。修改展台脚本后运行 `node kitchen/build.mjs`，用 `node kitchen/check.mjs` 验证交互和下载。
