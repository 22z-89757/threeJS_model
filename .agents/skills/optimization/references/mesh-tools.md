# 静态网格减面与 LOD

模型入口从 `../../../three/src/index.js` 导入。工具返回新几何，原始数据可以继续生成其他档位。先按单一材质拆分，同一材质的多个组可以合并。输出不保留分组和原始顶点编号。透明排序敏感、蒙皮、形态目标、交错属性及局部 drawRange 不适合直接重排。

## 只清理网格

```js
const cleaned = optimizeTopology(source)
const triangles = cleaned.index.count / 3
```

要求完整三角网格，position 为三分量 Float32。完全相同的属性组焊接，保留法线、顶点色或 UV 不同的接缝。删除零面积面和同绕序重复面，重排索引和顶点以优化缓存访问。反向面和相近顶点保留。此流程不做四边面重拓扑，也不保证自动修补非流形几何。

## 单档硬上限

```js
const reduced = simplifyGeometry(source,500,{strict:true,maxError:0.05,lockBorder:true})
```

- 第二参数为三角面目标数。函数先清理再用 meshoptimizer 按位置误差简化，保留被选顶点的原始属性。纹理和法线变化不计入误差，减面后检查硬边及纹理拉伸。避免先逐面展开 UV 造成大量边界。
- `maxError` 默认为 1，采用相对几何误差。`lockBorder` 默认 false，开启用于保留开放边界。`strict` 默认 false，实际面数可能高于目标。严格模式超额会抛错，空输出始终抛错。约束冲突时先降低源模型细分或重新分配预算。
- 多网格预算先扣除不可简化部件和实例重复开销。单网格达标后仍需核对整份成品的 triangles。

## 多档独立构建

```js
const levels = generateLODs(source,[1200,600,240],{strict:true})
for (const {target,triangles,error} of levels) console.log({target,triangles,error})
const middle = levels[1].geometry
```

目标是严格降序的正整数。每档从同一清理后的基准独立生成，返回 `{geometry,target,triangles,error}`。相邻档实际面数相同应检查限制条件。这里返回几何数组记录，不自动写项目或生成运行时切换逻辑。按每个独立 ID 选择对应 geometry，保持相同参考系，严禁把所有档位重叠放进同一份成品。复杂资产单独复核尺寸、枢轴、轮廓和材质。
