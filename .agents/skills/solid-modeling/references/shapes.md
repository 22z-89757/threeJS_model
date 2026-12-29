# 几何配方

以下代码用 `import { THREE, roundedBox, booleanGeometry, sweep, loft } from '../../../three/src/index.js'`。

## 带通孔的壳体

```js
const block = roundedBox(0.24,0.06,0.16,0.008,2)
const cutter = new THREE.CylinderGeometry(0.025,0.025,0.10,32)
cutter.translate(0.05,0,0)
const shell = booleanGeometry(block,cutter,'subtract')
```

切具沿 Y 贯穿上下表面，在厚度两侧均预留余量。切具不要刚好终止在壳体表面。单独命名、绑定或运动的零件仍应分开。

## 扫掠方形把手

```js
const profile = [[-.01,-.01],[.01,-.01],[.01,.01],[-.01,.01]]
const path = [[-.1,0,0],[-.08,.07,0],[.08,.07,0],[.1,0,0]]
const handle = sweep(profile,path,{segments:32,smooth:false})
```

路径是开口 Catmull-Rom 曲线，截面按曲线标架放置。首尾不重复。急弯时缩小截面或放宽路径曲率。`smooth:false` 同时使相邻路径段出现折线，圆润管件优先使用平滑模式。

## 放样渐缩套筒

```js
const ring = (z,r) => Array.from({length:24},(_,i) => {
  const a = i*Math.PI/12
  return [r*Math.cos(a),r*Math.sin(a),z]
})
const sleeve = loft([ring(0,.06),ring(.08,.04),ring(.12,.04)],{caps:false})
```

每环至少三个点，数量一致、起点对应、绕序相同。截面之间线性连接，增加中间环可细化轮廓。端盖要求简单共面多边形，不支持孔。上例只有外壁，制作有厚度的套筒时还需内壁和端部环面。
