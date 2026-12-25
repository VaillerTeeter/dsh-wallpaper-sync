# WebWallGL 3.4.0 本地补丁说明

来源：npm `webwallgl@3.4.0`（MIT，版权与许可全文见同目录 `webwallgl.LICENSE.txt`）。
本插件只分发并加载 `webwallgl.global.min.js`，不修改上游仓库。

为了把实时壁纸限定为“只在界面后面播放的安静背景”，本插件对该构建做了三处最小文字替换，未改动其他渲染逻辑：

1. `createPointerSource` 的默认事件目标由 `window` 改为 `null`。本插件挂载时不传 `canvas`，因此不会注册窗口级 `mousemove`/`mousedown`/`mouseup` 监听；没有外部 `pushPointer` 调用，指针状态保持中心默认值。鼠标事件全部留给 DSH 界面。
2. 原生相机视差分支 `!_e.perspective&&t.parallax!==!1&&ue` 改为 `!_e.perspective&&!1&&ue`，始终不进入相机视差位移计算。
3. 原生相机晃动分支 `!_e.perspective&&t.shake!==!1` 改为 `!_e.perspective&&!1`，始终跳过 `cameraShakeOffset` 变换。

文件开头另加了 `globalThis.__dshBgskinQuietRenderer="3.4.0-dsh-quiet.1";` 版本标记；客户端只接受带该标记的补丁构建，并通过 `?rev=` 资源地址避免浏览器继续使用旧缓存。升级时必须同步修改客户端里的 `WALLPAPER_ENGINE_RENDERER_REVISION`。

保留的内容：其他图层/模型/粒子/特效/视频等动画、SceneScript、WebWallGL 的沙箱与资源逻辑均未改。若以后升级 WebWallGL，必须重新核对或移植上述行为；不要直接覆盖本补丁，否则镜头晃动与鼠标跟随可能回来。
