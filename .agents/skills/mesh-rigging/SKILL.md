---
name: mesh-rigging
description: 给本仓库 Three.js 模型生成骨链或按关节树自动蒙皮，验证权重与骨骼动画。适用于弯曲软管、尾巴、关节变形和 SkinnedMesh。刚性门轴、轮子等用 modeling 的分组旋转。
---

# 骨骼与权重

在 [建模](../modeling/SKILL.md) 项目中从 `../../../three/src/index.js` 导入 `autoSkin` 和 `THREE`。先完成拓扑、细分和 UV。模型静止姿态已按米居中落地，先烘焙几何变换，绑定后保留骨骼层级。

## 自动生成直链

```js
const geometry = new THREE.CylinderGeometry(.04,.04,1,16,24).translate(0,.5,0)
const body = autoSkin(geometry,surface,undefined,{axis:'y',count:5,falloff:3})
body.name = 'Hose'
root.add(body)
```

`autoSkin(geometry,material,joints,options)` 返回新 `SkinnedMesh`。省略 joints 时沿包围盒指定轴从最小值到最大值生成等距链，轴为 x、y 或 z，默认 Y 轴 4 个关节。自动命名从 `Joint_0` 开始，多链动画改用唯一关节名。

## 手动定位，自动分配权重

```js
const joints = [
  {name:'Base',position:[0,0,0]},
  {name:'Bend',position:[0,.45,0],parent:0},
  {name:'Tip',position:[0,1,0],parent:1}
]
const hose = autoSkin(geometry,surface,joints,{falloff:2})
hose.name = 'Hose'
root.add(hose)
const track = new THREE.QuaternionKeyframeTrack('Bend.quaternion',
  [0,1,2],[0,0,0,1, 0,0,Math.sin(.2),Math.cos(.2), 0,0,0,1])
root.animations = [new THREE.AnimationClip('Flex',2,[track])]
```

- 两段示例二选一。关节位置为几何局部绝对坐标，parent 是前面关节的数组下标，仅首关节无父级。函数自动转换为父级相对坐标。
- 每个顶点取最近的四个关节影响，按到关节或其向子节点延伸的线段的距离衰减，归一化后写入 `skinIndex` 和 `skinWeight`。增大 falloff 会集中权重。复杂人体需指定骨架并检查邻近肢体串绑，必要时手工修权重。
- 把蒙皮网格直接放在根组下，禁止再用 `finishAsset`。测试静止、最大弯曲和恢复姿态，检查端点、塌陷和穿插。若需减面，回到绑定前对每档几何独立处理并复用相同关节树。按 [交付](../delivery/SKILL.md) 核对回读、动画片段与实际播放。
