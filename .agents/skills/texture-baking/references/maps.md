# 生成和绑定贴图

## 程序化细节

```js
const heights = proceduralTexture(256,256,(u,v,random) =>
  124 + 72*Math.sin(2*Math.PI*u*8) + random()*8,
  {seed:17,repeat:true})
const normals = heightToNormal(heights,{channel:0,strength:3})
applyNormalMap(part,normals)
```

`sample(u,v,random,x,y)` 按行调用，u、v 为像素中心，x、y 为整数。random 是可调用的固定种子随机函数。返回 0 到 255 的灰度、RGB 或 RGBA。选项默认 `{seed:1,color:false,repeat:false,name:''}`。仅 sRGB 颜色选 color。生成结果是未翻转的 RGBA8 DataTexture。

高度转换从指定 RGBA 分量 0 至 3 读取，默认 R。按纹素做中心差分，强度默认 1，同一图案换分辨率要复查坡度。边缘按 Repeat 或 Clamp 采样。默认输出 OpenGL 正 Y。仅目标约定需要时选 `flipGreen:true`。

## 高低模与遮蔽

```js
const low = unwrapUV(lowSource,{resolution:512})
const normal = bakeNormalMap(low,high,{size:512,distance:.008,padding:2})
const ao = bakeAO(low,{occluder:high,size:512,distance:.06,bias:.00002,samples:32})
part.geometry = low
part.material.aoMap = ao
applyNormalMap(part,normal)
```

- 接收者和高模都是 BufferGeometry。烘焙选项默认边长 256，UV 通道 0，岛边缘向外填充 2 像素。`map.userData.coverage` 记录有效采样像素数，留白和填充不计入。重复覆盖会在检测到时抛错，仍应检查重叠和越界。
- 法线从接收面沿正法线偏移 distance 再反向投射两倍距离，取首个交点。未命中处填中性蓝，查看 `normal.userData.misses`。偏移过大时可能投到相邻部件。按部件分开烘焙，切线由三角形 UV 推导，曲面接缝要在目标引擎检查。
- AO 默认以自身为遮挡几何，最大距离无限，偏移 `1e-5` 米。黑点自遮挡时调高 bias，细缝过亮时检查 bias 和遮挡物。使用固定余弦半球采样，计算量随覆盖像素与 samples 的乘积增加。
- R 为实际 AO 时才绑定 aoMap。基础贴图和法线用不同 UV 时核对材质槽位的 channel。需要独立 AO 岛时使用 `part.geometry = unwrapUV(part.geometry,{channel:1,resolution:256})` 后调用 `bakeAO(part.geometry,{channel:1,size:256})`。
