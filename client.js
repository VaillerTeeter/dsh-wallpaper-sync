window.__ModuleLoader__.load({
  id: '@local/background-skin',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useSyncExternalStore } = React;

    const NS = 'backgroundSkin';
    const STATE_PATH = '/api/background-skin/state';
    const IMAGE_PATH = '/api/background-skin/image';
    const DESKTOP_PATH = '/api/background-skin/desktop';
    const WALLPAPER_ENGINE_PATH = '/api/background-skin/wallpaper-engine';
    const WALLPAPER_ENGINE_RENDERER_PATH = '/api/background-skin/wallpaper-engine/webwallgl.js';
    const WALLPAPER_ENGINE_RENDERER_REVISION = '3.4.0-dsh-quiet.1';
    const DESKTOP_IMAGE_PATH = '/api/background-skin/desktop-image';
    const EVENTS_PATH = '/api/background-skin/events';
    const APPEARANCE_PATH = '/api/background-skin/appearance';
    const DESKTOP_POLL_MS = 1000;
    const MIN_OPACITY = 10;
    const MAX_OPACITY = 100;
    const DEFAULT_OPACITY = 70;
    const MIN_FADE = 0;
    const MAX_FADE = 100;
    const DEFAULT_FADE = 40;
    const DEFAULT_ACRYLIC = true;
    /** The in-scope surrounding bars and right sidebar are this many points more solid. */
    const REGION_OPACITY_OFFSET = 10;
    const ACRYLIC_FILTER = 'blur(24px) saturate(1.25)';
    // Sticky table headers need a nearly solid tint so scrolling rows do not
    // show through their small labels.
    const DATA_VIEW_HEAD_ALPHA = 0.94;
    // Each assistant reply gets its own translucent reading card so its text
    // palette stays readable while the wallpaper still shows between messages.
    const CHAT_MESSAGE_ALPHA = 0.62;
    const DEFAULT_APPEARANCE = Object.freeze({
      opacity: DEFAULT_OPACITY,
      fade: DEFAULT_FADE,
      acrylic: DEFAULT_ACRYLIC,
    });
    const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
    const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
    const THEME_SOURCE = '@local/background-skin';

    /*
     * A wallpaper is shown on body and plugin-controlled surfaces receive one
     * flat tint plus optional acrylic blur. Only bg-base stays translucent for
     * controls that legitimately use it (menus, inputs, code blocks). Only the
     * window titlebar keeps DSH's native opaque surface tokens; both sidebars
     * use the plugin-controlled tinted wallpaper surfaces.
     */
    const TOKEN_OVERRIDES = {
      '--dsw-alias-bg-base': {
        light: 'rgba(249, 250, 251, 0.49)',
        dark: 'rgba(21, 21, 23, 0.49)',
      },
    };

    const SURFACES = {
      light: {
        color: 'rgb(249, 250, 251)',
        tintRgb: '249, 250, 251',
      },
      dark: {
        color: 'rgb(15, 17, 21)',
        tintRgb: '21, 21, 23',
      },
    };

    const BODY_PROPERTIES = [
      'background-color',
      'background-image',
      'background-size',
      'background-position',
      'background-repeat',
      'background-attachment',
    ];

    const ZH = {
      nav: '背景图片',
      title: '背景图片',
      intro: '给中间内容区、左右侧边栏等换背景。窗口顶部标题栏保持 DSH 默认，不应用背景。可以用自己的图片、跟随 Windows 桌面壁纸，或同步 Wallpaper Engine。',
      followDesktop: '跟随桌面壁纸',
      followHint: '自动同步 Windows 提供的静态壁纸画面。壁纸引擎的实时动画不会显示，可能与桌面所见不同。',
      followWallpaperEngine: '同步 Wallpaper Engine',
      wpeHint: '指定同步 Wallpaper Engine 的当前活动壁纸。自动识别实时场景、视频、网页与预设图片；场景依赖 WebGL2，个别工程可能不兼容。',
      wpeName: 'Wallpaper Engine 壁纸',
      wpeSyncHint: '正在读取 Wallpaper Engine 当前活动壁纸。',
      wpeLiveHint: '正在同步 Wallpaper Engine 当前壁纸。',
      wpeLoadingHint: '正在加载 Wallpaper Engine 实时渲染器…',
      wpeRenderFailed: 'Wallpaper Engine 渲染未成功，已回退静态图：',
      wpePictureHint: '当前预设包含静态图片，按图片模式显示。',
      wpeFallbackHint: '此类型暂不支持实时渲染，当前暂用 Windows 静态桌面快照。',
      wpeUnavailableTitle: '暂时读不到 Wallpaper Engine 壁纸',
      wpeUnavailableHint: '请确认 Wallpaper Engine 已安装并选中了壁纸；当前暂用 Windows 静态桌面快照。',
      wpeTypeScene: '场景',
      wpeTypeVideo: '视频',
      wpeTypeWeb: '网页',
      wpeTypeImage: '图片',
      wpeTypePreset: '预设',
      wpeTypeApplication: '应用',
      wpeTypeUnknown: '未知类型',
      acrylicTitle: '亚克力效果',
      acrylicHint: '开启后只模糊面板背后透出的壁纸；表面上的清晰壁纸不受影响，接近 Windows Terminal 的亚克力叠层。',
      acrylicLiveHint: '实时 Wallpaper Engine 壁纸保持清晰播放，亚克力目前只用于静态图片背景；这里的开关会保留，切回图片后继续生效。',
      opacityTitle: '面板底色不透明度',
      opacityHint: '数值越高，面板底色越实、背后透出的壁纸越少：10% 最透，100% 底色完全不透明（表面清晰壁纸仍按淡化显示）。左右侧边栏、中间标题栏和底部状态栏自动比这里高 10 个百分点。',
      fadeTitle: '壁纸淡化',
      fadeHint: '数值越高，表面上的清晰壁纸越淡：0% 保留原图，100% 完全淡出为底色。淡化会减少清晰图占比，让背后的模糊更容易显现；到 100% 时背后壁纸也完全淡出，亚克力不再可见。',
      fadeLiveHint: '数值越高，实时壁纸越淡：0% 保留动态画面，100% 完全淡出为主题底色。实时模式保持画面清晰，不启用亚克力。',
      excludedHint: '窗口顶部标题栏保持 DSH 默认，不应用壁纸，也不受以上设置影响；左侧边栏与右侧边栏使用同一档外观设置。',
      desktopName: '当前桌面壁纸',
      desktopSyncHint: '自动同步 Windows 桌面，无需选择图片。',
      desktopUnavailableTitle: '暂时读不到桌面壁纸',
      desktopUnavailableHint: 'Windows 提供壁纸后会自动显示，无需重新选择。',
      choose: '选择图片',
      replace: '更换图片',
      reset: '恢复默认',
      loading: '正在读取背景设置…',
      loadFailed: '无法读取背景设置，请重试。',
      retry: '重试',
      emptyTitle: '还没有背景图片',
      hint: '支持静态 JPG、PNG、WebP，最大 20 MB。',
      current: '当前背景',
      saving: '正在保存…',
      clearing: '正在恢复…',
      switching: '正在切换…',
      invalidType: '请选择静态 JPG、PNG 或 WebP 图片。',
      tooLarge: '图片超过 20 MB，请换一张小一些的图片。',
      saveFailed: '保存失败，请重试。',
      clearFailed: '恢复默认失败，请重试。',
      unsupported: '无法识别这张图片，请换一张静态 JPG、PNG 或 WebP 图片。',
      animated: '不支持动态图，请选择静态 JPG、PNG 或 WebP 图片。',
      saved: '已应用为界面背景。',
      cleared: '已恢复默认背景。',
      following: '已开始跟随桌面壁纸。',
      followFailed: '开启跟随桌面失败，请重试。',
      unfollowFailed: '关闭跟随桌面失败，请重试。',
      wpeFollowing: '已开启 Wallpaper Engine 同步。',
      wpeFollowFailed: '切换 Wallpaper Engine 同步失败，请重试。',
      wpeUnfollowFailed: '关闭 Wallpaper Engine 同步失败，请重试。',
      appearanceSaveFailed: '外观设置保存失败，请重试。',
      previewAlt: '当前背景图片预览',
    };

    const EN = {
      nav: 'Background image',
      title: 'Background image',
      intro: 'Put a background behind the center content area and both sidebars. The window titlebar keeps the default DSH look with no background. Use your own image, follow the Windows desktop wallpaper, or sync Wallpaper Engine.',
      followDesktop: 'Follow desktop wallpaper',
      followHint: 'Syncs the static wallpaper image provided by Windows. Live Wallpaper Engine animations are not shown and may differ from what you see on the desktop.',
      followWallpaperEngine: 'Sync Wallpaper Engine',
      wpeHint: 'Syncs the active wallpaper from Wallpaper Engine specifically. Detects live scenes, videos, web pages, and preset pictures; scenes need WebGL2 and a few projects may be incompatible.',
      wpeName: 'Wallpaper Engine wallpaper',
      wpeSyncHint: 'Reading the active wallpaper from Wallpaper Engine.',
      wpeLiveHint: 'Syncing the active Wallpaper Engine wallpaper.',
      wpeLoadingHint: 'Loading the live Wallpaper Engine renderer…',
      wpeRenderFailed: 'Wallpaper Engine rendering failed; showing the static fallback: ',
      wpePictureHint: 'This preset contains a static picture; showing it as an image wallpaper.',
      wpeFallbackHint: 'This type is not rendered live yet; temporarily using Windows\' static desktop snapshot.',
      wpeUnavailableTitle: 'Wallpaper Engine wallpaper is not available',
      wpeUnavailableHint: 'Make sure Wallpaper Engine is installed with an active wallpaper; temporarily using Windows\' static desktop snapshot.',
      wpeTypeScene: 'Scene',
      wpeTypeVideo: 'Video',
      wpeTypeWeb: 'Web',
      wpeTypeImage: 'Picture',
      wpeTypePreset: 'Preset',
      wpeTypeApplication: 'Application',
      wpeTypeUnknown: 'Unknown',
      acrylicTitle: 'Acrylic effect',
      acrylicHint: 'Blurs only the wallpaper showing through behind the surface. The sharp picture on the surface stays clear, like the Windows Terminal acrylic stack.',
      acrylicLiveHint: 'Live Wallpaper Engine wallpaper stays clear; acrylic currently applies to static picture backgrounds only. This switch is kept and takes effect again when you return to a picture.',
      opacityTitle: 'Panel base opacity',
      opacityHint: 'Higher makes the panel base more solid and lets less wallpaper show through: 10% is most transparent, 100% makes the base fully opaque (the sharp surface wallpaper still follows Fade). Both sidebars, the center title bar, and the bottom status bar automatically stay 10 percentage points higher.',
      fadeTitle: 'Wallpaper fade',
      fadeHint: 'Higher fades the sharp wallpaper on the surface more: 0% keeps the original image, 100% fades it completely into the base color. Fading reduces the sharp image share and makes the blur behind it easier to see; at 100% the backing wallpaper has also faded out, so acrylic is no longer visible.',
      fadeLiveHint: 'Higher fades the live wallpaper more: 0% keeps the moving picture, 100% fades it completely into the theme base color. Live mode stays sharp and does not apply acrylic.',
      excludedHint: 'The window titlebar keeps its default DSH appearance, with no wallpaper and no effect from these controls. The left sidebar uses the same appearance tier as the right sidebar.',
      desktopName: 'Current desktop wallpaper',
      desktopSyncHint: 'Synced from Windows automatically; no image to choose.',
      desktopUnavailableTitle: 'Desktop wallpaper unavailable',
      desktopUnavailableHint: 'It will appear here automatically once Windows provides a wallpaper.',
      choose: 'Choose image',
      replace: 'Replace image',
      reset: 'Restore default',
      loading: 'Reading background settings…',
      loadFailed: 'Could not read the background settings. Try again.',
      retry: 'Retry',
      emptyTitle: 'No background image yet',
      hint: 'Static JPG, PNG, or WebP, up to 20 MB.',
      current: 'Current background',
      saving: 'Saving…',
      clearing: 'Restoring…',
      switching: 'Switching…',
      invalidType: 'Choose a static JPG, PNG, or WebP image.',
      tooLarge: 'This image is larger than 20 MB. Choose a smaller one.',
      saveFailed: 'Could not save the image. Try again.',
      clearFailed: 'Could not restore the default background. Try again.',
      unsupported: 'This image is not supported. Choose a static JPG, PNG, or WebP image.',
      animated: 'Animated images are not supported. Choose a static JPG, PNG, or WebP image.',
      saved: 'Applied as the interface background.',
      cleared: 'Default background restored.',
      following: 'Following the desktop wallpaper.',
      followFailed: 'Could not follow the desktop wallpaper. Try again.',
      unfollowFailed: 'Could not stop following the desktop wallpaper. Try again.',
      wpeFollowing: 'Wallpaper Engine sync is switched on.',
      wpeFollowFailed: 'Could not switch Wallpaper Engine sync. Try again.',
      wpeUnfollowFailed: 'Could not switch off Wallpaper Engine sync. Try again.',
      appearanceSaveFailed: 'Could not save the appearance settings. Try again.',
      previewAlt: 'Current background image preview',
    };

    const ENGINE_TYPE_KEYS = {
      scene: 'wpeTypeScene',
      video: 'wpeTypeVideo',
      web: 'wpeTypeWeb',
      image: 'wpeTypeImage',
      preset: 'wpeTypePreset',
      application: 'wpeTypeApplication',
      unknown: 'wpeTypeUnknown',
    };

    const STYLES = `
/* With a wallpaper active, keep the Windows titlebar/sidebar/content seams flat. */
html[data-dsh-bgskin-active],
html[data-dsh-bgskin-active] * {
  --dsh-windows-content-radius: 0px !important;
}
/*
 * Current DSH layout hashes: frame, center column, conversation root, its
 * header and the composer dock. Plugin scope is the center column, its title
 * bar and status bar, and both sidebars. Only the window titlebar is
 * deliberately untouched: its native opaque fill stays in place, so no
 * wallpaper, tint or blur is applied there. Within scope the center is
 * adjustable, while both sidebars and fixed overlays of the center bars share
 * one value 10 points more opaque than the center.
 * The frame itself is transparent so those native fills and plugin tints meet.
 * Borders and every control stay intact.
 * If a future DSH build renames a hash, that pane falls back to its normal
 * tint without breaking the plugin.
 */
html[data-dsh-bgskin-active] [class~="mP3x-q_frame"] {
  background: transparent !important;
}
html[data-dsh-bgskin-active] [data-dockkit-pane] {
  background-color: var(--dsh-bgskin-other-tint) !important;
}
html[data-dsh-bgskin-active] [class~="wtg9ga_root"] {
  background: transparent !important;
}
html[data-dsh-bgskin-active] [class~="mP3x-q_centerCol"] {
  background-color: var(--dsh-bgskin-center-tint) !important;
}
/*
 * Left sidebar: same tint and sharp wallpaper as the right sidebar. Its
 * backdrop-filter lives on ::before instead of the column itself because the
 * column contains viewport-fixed Windows sidebar controls; putting a filter
 * on the column would make it their containing block and shift those
 * controls. ::before is the blurred, tinted backing; ::after is the crisp
 * wallpaper layer above it, both below the sidebar content.
 */
html[data-dsh-bgskin-active] [class~="mP3x-q_sidebarCol"] {
  background: transparent !important;
  isolation: isolate !important;
}
html[data-dsh-bgskin-active] [class~="mP3x-q_frame"]:not([data-sidebar-drawer]) [class~="mP3x-q_sidebarCol"] {
  position: relative !important;
}
html[data-dsh-bgskin-active] [class~="mP3x-q_sidebarCol"]::before,
html[data-dsh-bgskin-active] [class~="mP3x-q_sidebarCol"]::after {
  content: "" !important;
  position: absolute !important;
  inset: 0 !important;
  pointer-events: none !important;
}
html[data-dsh-bgskin-active] [class~="mP3x-q_sidebarCol"]::before {
  z-index: -2 !important;
  background-color: var(--dsh-bgskin-other-tint) !important;
  -webkit-backdrop-filter: var(--dsh-bgskin-acrylic-filter) !important;
  backdrop-filter: var(--dsh-bgskin-acrylic-filter) !important;
}
html[data-dsh-bgskin-active] [class~="mP3x-q_sidebarCol"]::after {
  z-index: -1 !important;
  background-image: var(--dsh-bgskin-panel-wallpaper) !important;
  background-size: cover !important;
  background-position: center center !important;
  background-repeat: no-repeat !important;
  background-attachment: fixed !important;
  opacity: var(--dsh-bgskin-panel-image-alpha) !important;
}
html[data-dsh-bgskin-active] [class~="mP3x-q_centerCol"],
html[data-dsh-bgskin-active] [data-dockkit-pane] {
  position: relative !important;
  isolation: isolate !important;
  -webkit-backdrop-filter: var(--dsh-bgskin-acrylic-filter) !important;
  backdrop-filter: var(--dsh-bgskin-acrylic-filter) !important;
}
/*
 * The sharp picture is painted by a pseudo-element on the surface itself,
 * above the tinted backdrop and below the content. Acrylic therefore blurs
 * only what shows through behind this surface, as Windows Terminal does,
 * instead of blurring the picture. Fade controls this sharp layer's opacity.
 */
html[data-dsh-bgskin-active] [class~="mP3x-q_centerCol"]::before,
html[data-dsh-bgskin-active] [data-dockkit-pane]::before {
  content: "" !important;
  position: absolute !important;
  inset: 0 !important;
  z-index: -1 !important;
  pointer-events: none !important;
  background-image: var(--dsh-bgskin-panel-wallpaper) !important;
  background-size: cover !important;
  background-position: center center !important;
  background-repeat: no-repeat !important;
  background-attachment: fixed !important;
  opacity: var(--dsh-bgskin-panel-image-alpha) !important;
}
html[data-dsh-bgskin-active] [class~="an3WzG_root"],
html[data-dsh-bgskin-active] [class~="an3WzG_composerSeat"] {
  background: transparent !important;
}
html[data-dsh-bgskin-active] [class~="an3WzG_header"] {
  background-color: var(--dsh-bgskin-header-layer) !important;
}
html[data-dsh-bgskin-active] [data-composer-dock] {
  background-color: var(--dsh-bgskin-status-layer) !important;
}
/*
 * Live Wallpaper Engine modes (scene, video, web) use one shared WebGL /
 * media underlay behind the UI. Keep that layer visible through the same
 * in-scope surfaces without painting the still-image copy on top: the center
 * takes its configured base tint, while the left and right sidebars and both
 * center bars share the higher tint directly above the live layer.
 */
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] {
  background-color: var(--dsh-bgskin-surface-color) !important;
  background-image: none !important;
}
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] body {
  background: transparent !important;
}
/*
 * Every live layer is hidden while WebWallGL boots (the incoming one also has
 * an inline opacity:0 during a background swap, because the old active layer
 * keeps the live marker on <html>). Promotion removes that inline guard and
 * applies the final faded opacity in the same style pass, so the first visible
 * frame is never full-bright and the previous wallpaper stays visible until
 * then instead of exposing the brighter static fallback.
 */
html[data-dsh-bgskin-active] [data-dsh-bgskin-engine-layer] {
  opacity: 0 !important;
}
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [data-dsh-bgskin-engine-layer] {
  opacity: calc(1 - var(--dsh-bgskin-live-fade, 0)) !important;
}
/*
 * This is a background, not an interactive wallpaper surface: keep every
 * descendant out of hit testing so neither native camera parallax nor
 * pointer-driven web/scene scripts receive mouse input.
 */
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [data-dsh-bgskin-engine-layer],
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [data-dsh-bgskin-engine-layer] * {
  pointer-events: none !important;
}
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [class~="mP3x-q_centerCol"]::before,
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [data-dockkit-pane]::before,
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [class~="mP3x-q_sidebarCol"]::before,
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [class~="mP3x-q_sidebarCol"]::after {
  display: none !important;
}
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [class~="mP3x-q_sidebarCol"] {
  background-color: var(--dsh-bgskin-other-tint) !important;
}
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [class~="mP3x-q_centerCol"],
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [data-dockkit-pane] {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [class~="an3WzG_header"],
html[data-dsh-bgskin-active][data-dsh-bgskin-engine="live"] [data-composer-dock] {
  background-color: var(--dsh-bgskin-other-tint) !important;
}
/*
 * Trajectory and statistics are alternate center views. Trajectory's opaque
 * white roots would hide the wallpaper, while letting dense tables sit
 * directly on the photo hurts their small labels. Give both tables the same
 * flat translucent surface as cards (it still follows the center slider),
 * clear trajectory's opaque roots, and keep sticky table headers nearly solid
 * with the same hue so scrolled rows cannot show through.
 */
html[data-dsh-bgskin-active] [class~="eciBTa_root"],
html[data-dsh-bgskin-active] [class~="xeixwq_split"] {
  background: transparent !important;
}
html[data-dsh-bgskin-active] [class~="xeixwq_table"],
html[data-dsh-bgskin-active] [class~="O9N_wq_table"] {
  background-color: var(--dsw-alias-bg-base) !important;
}
html[data-dsh-bgskin-active] [class~="xeixwq_table"] th,
html[data-dsh-bgskin-active] [class~="O9N_wq_th"],
html[data-dsh-bgskin-active] [class~="O9N_wq_thLeft"] {
  background-color: var(--dsh-bgskin-table-head) !important;
}
/*
 * One flat translucent reading card per assistant reply. The outer chat
 * column owns data-chat-flow; expanded process groups have an inner
 * data-chat-flow too, so only non-reasoning assistant rows in the outer flow
 * get a card. User messages keep their existing bubbles. The tint follows DSH
 * light/dark appearance, keeping the theme's text palette readable without
 * per-element color changes or a single slab behind every message.
 */
html[data-dsh-bgskin-active] [data-chat-flow]:not([data-step-process-content]) [data-chat-flow-kind="assistant-step"]:not([data-chat-group-part="reasoning"]) {
  box-sizing: border-box !important;
  padding: 16px 20px !important;
  border: 0.5px solid var(--dsw-alias-border-l2) !important;
  border-radius: var(--dsw-radius-lg, 12px) !important;
  background-color: var(--dsh-bgskin-chat-message) !important;
}
.dsh-bgskin-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  max-width: 720px;
  min-width: 0;
  padding: 8px 0;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
}
.dsh-bgskin-title {
  margin: 0;
  font-size: 18px;
  line-height: 28px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.dsh-bgskin-intro {
  margin: -4px 0 8px;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-bgskin-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding: 16px;
  box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-settings-card-fill);
}
.dsh-bgskin-followRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-width: 0;
  padding: 0 0 16px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-bgskin-followText {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.dsh-bgskin-followTitle {
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.dsh-bgskin-followHint {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-bgskin-sliderRow {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 0 0 16px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-bgskin-sliderHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.dsh-bgskin-sliderTitle {
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.dsh-bgskin-sliderValue {
  flex: none;
  min-width: 42px;
  text-align: right;
  font-size: 13px;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.dsh-bgskin-slider {
  width: 100%;
  height: 20px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
  cursor: pointer;
}
.dsh-bgskin-slider:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
  border-radius: var(--dsw-radius-xs);
}
.dsh-bgskin-sliderHint {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-bgskin-appearanceNote {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-bgskin-switch {
  position: relative;
  flex: none;
  box-sizing: border-box;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-border-l3);
  cursor: pointer;
}
.dsh-bgskin-switch[aria-checked="true"] {
  background: var(--dsw-alias-brand-primary);
}
.dsh-bgskin-switch:disabled {
  cursor: default;
  opacity: 0.5;
}
.dsh-bgskin-switch:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-bgskin-switchThumb {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-label-primary-foreground);
  transition: transform 0.12s;
}
.dsh-bgskin-switch[aria-checked="true"] .dsh-bgskin-switchThumb {
  transform: translateX(16px);
}
.dsh-bgskin-switch[aria-checked="false"] .dsh-bgskin-switchThumb {
  background: var(--dsw-alias-switch-thumb);
}
@media (prefers-reduced-motion: reduce) {
  .dsh-bgskin-switchThumb {
    transition: none;
  }
}
.dsh-bgskin-preview {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 7;
  min-height: 176px;
  max-height: 280px;
  overflow: hidden;
  box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-module-platform);
}
.dsh-bgskin-preview img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  user-select: none;
}
.dsh-bgskin-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  min-height: 176px;
  padding: 20px;
  box-sizing: border-box;
  text-align: center;
}
.dsh-bgskin-emptyIcon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-bgskin-emptyTitle {
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.dsh-bgskin-hint {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-bgskin-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 16px;
  min-width: 0;
}
.dsh-bgskin-info {
  display: flex;
  flex: 1 1 160px;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-bgskin-name {
  overflow: hidden;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dsh-bgskin-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}
.dsh-bgskin-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 36px;
  padding: 0 14px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-bgskin-button:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
.dsh-bgskin-button:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-bgskin-primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
  font-weight: 500;
}
.dsh-bgskin-outline {
  border-color: transparent;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsw-alias-border-l3);
}
@media (hover: hover) {
  .dsh-bgskin-primary:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
  .dsh-bgskin-outline:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-bgskin-primary:active:not(:disabled) {
  opacity: 0.9;
}
.dsh-bgskin-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 200px;
  padding: 16px;
  box-sizing: border-box;
  text-align: center;
}
.dsh-bgskin-stateText {
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-bgskin-error,
.dsh-bgskin-status {
  margin: -4px 0 0;
  font-size: 12px;
  line-height: 18px;
}
.dsh-bgskin-error {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-bgskin-status {
  color: var(--dsw-alias-state-success-primary);
}
@media (max-width: 480px) {
  .dsh-bgskin-preview {
    aspect-ratio: 16 / 9;
    min-height: 150px;
  }
  .dsh-bgskin-empty {
    min-height: 150px;
  }
  .dsh-bgskin-actions {
    width: 100%;
  }
  .dsh-bgskin-button {
    flex: 1;
  }
}
`;

    function normalizeImage(raw) {
      if (raw === null || typeof raw !== 'object') return null;
      if (typeof raw.version !== 'string' || !/^[a-z0-9-]{8,80}$/.test(raw.version)) return null;
      const route = raw.kind === 'desktop' ? DESKTOP_IMAGE_PATH : IMAGE_PATH;
      const direct = raw.kind === 'wallpaper-engine' && typeof raw.url === 'string'
        && raw.url.startsWith('/api/background-skin/wallpaper-engine/assets/');
      return {
        version: raw.version,
        url: direct ? raw.url : `${route}?v=${encodeURIComponent(raw.version)}`,
        mime: typeof raw.mime === 'string' ? raw.mime : '',
        name: typeof raw.name === 'string' ? raw.name : '',
        bytes: typeof raw.bytes === 'number' && Number.isFinite(raw.bytes) ? raw.bytes : 0,
      };
    }

    function normalizeAppearance(source) {
      const payload = source !== null && typeof source === 'object' ? source : {};
      return {
        opacity: Number.isInteger(payload.opacity) && payload.opacity >= MIN_OPACITY && payload.opacity <= MAX_OPACITY
          ? payload.opacity : DEFAULT_OPACITY,
        fade: Number.isInteger(payload.fade) && payload.fade >= MIN_FADE && payload.fade <= MAX_FADE
          ? payload.fade : DEFAULT_FADE,
        acrylic: typeof payload.acrylic === 'boolean' ? payload.acrylic : DEFAULT_ACRYLIC,
      };
    }

    function normalizeEngine(raw) {
      if (raw === null || raw === undefined) return null;
      if (typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.title !== 'string'
        || typeof raw.baseUrl !== 'string' || !raw.baseUrl.startsWith('/api/background-skin/wallpaper-engine/assets/')) {
        return null;
      }
      const url = (value) => typeof value === 'string' && value.startsWith(raw.baseUrl) ? value : null;
      return {
        id: raw.id,
        title: raw.title,
        type: typeof raw.type === 'string' ? raw.type : 'unknown',
        category: typeof raw.category === 'string' ? raw.category : 'wallpaper',
        renderType: typeof raw.renderType === 'string' ? raw.renderType : 'unknown',
        live: raw.live === true,
        file: typeof raw.file === 'string' ? raw.file : null,
        dependency: typeof raw.dependency === 'string' ? raw.dependency : null,
        baseUrl: raw.baseUrl,
        previewUrl: url(raw.previewUrl),
        staticImageUrl: url(raw.staticImageUrl),
      };
    }

    function pickAppearance(source) {
      return { opacity: source.opacity, fade: source.fade, acrylic: source.acrylic };
    }

    function appearanceEquals(a, b) {
      return a.opacity === b.opacity && a.fade === b.fade && a.acrylic === b.acrylic;
    }

    function parsePayload(payload) {
      let image = null;
      if (payload.image !== null && payload.image !== undefined) {
        image = normalizeImage(payload.image);
        if (image === null) {
          const error = new Error('Background image payload was malformed');
          error.code = 'bad-response';
          throw error;
        }
      }
      let mode = payload.mode;
      if (mode !== 'desktop' && mode !== 'wallpaper-engine' && mode !== 'custom' && mode !== 'none') {
        mode = image === null ? 'none' : 'custom';
      }
      if (mode === 'none' && image !== null) mode = 'custom';
      return {
        mode,
        image,
        engine: normalizeEngine(payload.engine),
        ...normalizeAppearance(payload),
      };
    }

    function isBusyPhase(phase) {
      return phase === 'saving' || phase === 'clearing' || phase === 'following' || phase === 'unfollowing';
    }

    function errorKey(error, fallback) {
      const code = error && typeof error === 'object' ? error.code : undefined;
      if (code === 'too-large') return 'tooLarge';
      if (code === 'animated-image') return 'animated';
      if (code === 'unsupported-format' || code === 'empty-image' || code === 'invalid-image') return 'unsupported';
      return fallback;
    }

    function createStore() {
      let snapshot = {
        loaded: false,
        mode: 'none',
        image: null,
        engine: null,
        engineStatus: null,
        ...DEFAULT_APPEARANCE,
        phase: 'loading',
        error: null,
        notice: null,
      };
      const listeners = new Set();
      let disposed = false;
      let activeController = null;
      let lastSavedAppearance = { ...DEFAULT_APPEARANCE };
      let desiredAppearance = null;
      let appearanceTimer = null;
      let appearanceSaving = false;

      function emit(patch) {
        snapshot = { ...snapshot, ...patch };
        for (const listener of [...listeners]) {
          try {
            listener();
          } catch (error) {
            console.error('[background-skin] store listener failed', error);
          }
        }
      }

      function adoptAppearance(next) {
        if (desiredAppearance === null) {
          lastSavedAppearance = pickAppearance(next);
          return { ...lastSavedAppearance };
        }
        return { ...desiredAppearance };
      }

      async function requestJson(url, init) {
        const response = await fetch(url, {
          credentials: 'same-origin',
          cache: 'no-store',
          ...init,
        });
        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
        if (!response.ok) {
          const error = new Error(`Background request failed (${response.status})`);
          error.code = payload && typeof payload.code === 'string' ? payload.code : `http-${response.status}`;
          throw error;
        }
        if (payload === null || typeof payload !== 'object') {
          const error = new Error('Background response was not JSON');
          error.code = 'bad-response';
          throw error;
        }
        return payload;
      }

      async function load() {
        if (disposed) return;
        if (activeController !== null) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        emit({ phase: 'loading', error: null, notice: null });
        try {
          const payload = await requestJson(STATE_PATH, { signal: controller.signal });
          if (disposed || activeController !== controller) return;
          const next = parsePayload(payload);
          activeController = null;
          const appearance = adoptAppearance(next);
          emit({
            loaded: true,
            mode: next.mode,
            image: next.image,
            engine: next.engine,
            ...appearance,
            phase: 'idle',
            error: null,
            notice: null,
          });
        } catch (error) {
          if (disposed || activeController !== controller || error.name === 'AbortError') return;
          activeController = null;
        emit({ loaded: false, mode: 'none', image: null, engine: null, phase: 'loadError', error: null, notice: null });
        }
      }

      async function save(file) {
        if (disposed || isBusyPhase(snapshot.phase)) return;
        if (!file || !ACCEPTED_TYPES.has(file.type)) {
          emit({ error: 'invalidType', notice: null });
          return;
        }
        if (file.size <= 0) {
          emit({ error: 'unsupported', notice: null });
          return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
          emit({ error: 'tooLarge', notice: null });
          return;
        }
        if (!snapshot.loaded) return;
        if (activeController !== null) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        emit({ phase: 'saving', error: null, notice: null });
        try {
          const query = encodeURIComponent(file.name || 'background');
          const payload = await requestJson(`${IMAGE_PATH}?name=${query}`, {
            method: 'PUT',
            headers: { 'content-type': file.type },
            body: file,
            signal: controller.signal,
          });
          const next = parsePayload(payload);
          if (next.mode !== 'custom' || next.image === null) {
            const error = new Error('Saved image response was malformed');
            error.code = 'bad-response';
            throw error;
          }
          if (disposed || activeController !== controller) return;
          activeController = null;
          const appearance = adoptAppearance(next);
          emit({
            loaded: true,
            mode: next.mode,
            image: next.image,
            engine: next.engine,
            ...appearance,
            phase: 'idle',
            error: null,
            notice: 'saved',
          });
        } catch (error) {
          if (disposed || activeController !== controller || error.name === 'AbortError') return;
          activeController = null;
          emit({ phase: 'idle', error: errorKey(error, 'saveFailed'), notice: null });
        }
      }

      async function clear() {
        if (disposed || isBusyPhase(snapshot.phase)) return;
        if (!snapshot.loaded) return;
        if (activeController !== null) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        emit({ phase: 'clearing', error: null, notice: null });
        try {
          const payload = await requestJson(IMAGE_PATH, { method: 'DELETE', signal: controller.signal });
          const next = parsePayload(payload);
          if (next.image !== null) {
            const error = new Error('Reset response still contained an image');
            error.code = 'bad-response';
            throw error;
          }
          if (disposed || activeController !== controller) return;
          activeController = null;
          const appearance = adoptAppearance(next);
          emit({
            loaded: true,
            mode: next.mode,
            image: null,
            engine: null,
            ...appearance,
            phase: 'idle',
            error: null,
            notice: 'cleared',
          });
        } catch (error) {
          if (disposed || activeController !== controller || error.name === 'AbortError') return;
          activeController = null;
          emit({ phase: 'idle', error: errorKey(error, 'clearFailed'), notice: null });
        }
      }

      async function followDesktop() {
        if (disposed || isBusyPhase(snapshot.phase) || !snapshot.loaded) return;
        if (activeController !== null) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        emit({ phase: 'following', error: null, notice: null });
        try {
          const payload = await requestJson(DESKTOP_PATH, { method: 'PUT', signal: controller.signal });
          const next = parsePayload(payload);
          if (next.mode !== 'desktop') {
            const error = new Error('Desktop follow response was malformed');
            error.code = 'bad-response';
            throw error;
          }
          if (disposed || activeController !== controller) return;
          activeController = null;
          const appearance = adoptAppearance(next);
          emit({
            loaded: true,
            mode: next.mode,
            image: next.image,
            engine: next.engine,
            ...appearance,
            phase: 'idle',
            error: null,
            notice: next.image === null ? null : 'following',
          });
        } catch (error) {
          if (disposed || activeController !== controller || error.name === 'AbortError') return;
          activeController = null;
          emit({ phase: 'idle', error: errorKey(error, 'followFailed'), notice: null });
        }
      }

      async function unfollowDesktop() {
        if (disposed || isBusyPhase(snapshot.phase) || !snapshot.loaded || snapshot.mode !== 'desktop') return;
        if (activeController !== null) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        emit({ phase: 'unfollowing', error: null, notice: null });
        try {
          const payload = await requestJson(DESKTOP_PATH, { method: 'DELETE', signal: controller.signal });
          const next = parsePayload(payload);
          if (next.mode === 'desktop') {
            const error = new Error('Desktop stop response was malformed');
            error.code = 'bad-response';
            throw error;
          }
          if (disposed || activeController !== controller) return;
          activeController = null;
          const appearance = adoptAppearance(next);
          emit({
            loaded: true,
            mode: next.mode,
            image: next.image,
            engine: next.engine,
            ...appearance,
            phase: 'idle',
            error: null,
            notice: null,
          });
        } catch (error) {
          if (disposed || activeController !== controller || error.name === 'AbortError') return;
          activeController = null;
          emit({ phase: 'idle', error: errorKey(error, 'unfollowFailed'), notice: null });
        }
      }

      async function followWallpaperEngine() {
        if (disposed || isBusyPhase(snapshot.phase) || !snapshot.loaded) return;
        if (activeController !== null) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        emit({ phase: 'following', error: null, notice: null });
        try {
          const payload = await requestJson(WALLPAPER_ENGINE_PATH, { method: 'PUT', signal: controller.signal });
          const next = parsePayload(payload);
          if (next.mode !== 'wallpaper-engine') {
            const error = new Error('Wallpaper Engine follow response was malformed');
            error.code = 'bad-response';
            throw error;
          }
          if (disposed || activeController !== controller) return;
          activeController = null;
          const appearance = adoptAppearance(next);
          emit({
            loaded: true,
            mode: next.mode,
            image: next.image,
            engine: next.engine,
            ...appearance,
            phase: 'idle',
            error: null,
            notice: next.image === null ? null : 'wpeFollowing',
          });
        } catch (error) {
          if (disposed || activeController !== controller || error.name === 'AbortError') return;
          activeController = null;
          emit({ phase: 'idle', error: errorKey(error, 'wpeFollowFailed'), notice: null });
        }
      }

      async function unfollowWallpaperEngine() {
        if (disposed || isBusyPhase(snapshot.phase) || !snapshot.loaded || snapshot.mode !== 'wallpaper-engine') return;
        if (activeController !== null) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        emit({ phase: 'unfollowing', error: null, notice: null });
        try {
          const payload = await requestJson(WALLPAPER_ENGINE_PATH, { method: 'DELETE', signal: controller.signal });
          const next = parsePayload(payload);
          if (next.mode === 'wallpaper-engine') {
            const error = new Error('Wallpaper Engine stop response was malformed');
            error.code = 'bad-response';
            throw error;
          }
          if (disposed || activeController !== controller) return;
          activeController = null;
          const appearance = adoptAppearance(next);
          emit({
            loaded: true,
            mode: next.mode,
            image: next.image,
            engine: next.engine,
            ...appearance,
            phase: 'idle',
            error: null,
            notice: null,
          });
        } catch (error) {
          if (disposed || activeController !== controller || error.name === 'AbortError') return;
          activeController = null;
          emit({ phase: 'idle', error: errorKey(error, 'wpeUnfollowFailed'), notice: null });
        }
      }

      async function refreshDesktop() {
        const followingSnapshot = snapshot.mode === 'desktop' || snapshot.mode === 'wallpaper-engine';
        if (disposed || !followingSnapshot || snapshot.phase !== 'idle' || activeController !== null) return;
        const controller = new AbortController();
        activeController = controller;
        try {
          const payload = await requestJson(STATE_PATH, { signal: controller.signal });
          if (disposed || activeController !== controller) return;
          const next = parsePayload(payload);
          activeController = null;
          const appearance = adoptAppearance(next);
          if (next.mode !== snapshot.mode
            || (next.image && next.image.version) !== (snapshot.image && snapshot.image.version)
            || JSON.stringify(next.engine) !== JSON.stringify(snapshot.engine)
            || !appearanceEquals(appearance, snapshot)) {
            emit({
              loaded: true,
              mode: next.mode,
              image: next.image,
              engine: next.engine,
              ...appearance,
            });
          }
        } catch {
          if (activeController === controller) activeController = null;
        }
      }

      async function flushAppearance() {
        if (disposed || desiredAppearance === null || appearanceSaving) return;
        const value = { ...desiredAppearance };
        appearanceSaving = true;
        try {
          const payload = await requestJson(APPEARANCE_PATH, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(value),
          });
          if (disposed) return;
          const saved = normalizeAppearance(payload);
          lastSavedAppearance = saved;
          if (desiredAppearance !== null && appearanceEquals(desiredAppearance, value)) {
            desiredAppearance = null;
            if (!appearanceEquals(saved, snapshot)) emit({ ...saved });
          }
        } catch {
          if (disposed) return;
          if (desiredAppearance !== null && appearanceEquals(desiredAppearance, value)) {
            desiredAppearance = null;
            emit({ ...lastSavedAppearance, error: 'appearanceSaveFailed', notice: null });
          }
        } finally {
          appearanceSaving = false;
          if (!disposed && desiredAppearance !== null && appearanceTimer === null) {
            appearanceTimer = setTimeout(() => {
              appearanceTimer = null;
              void flushAppearance();
            }, 120);
          }
        }
      }

      function adjustAppearance(field, value) {
        if (disposed) return;
        const next = { ...(desiredAppearance === null ? pickAppearance(snapshot) : desiredAppearance) };
        if (field === 'opacity') {
          if (!Number.isInteger(value)) return;
          next.opacity = Math.max(MIN_OPACITY, Math.min(MAX_OPACITY, value));
        } else if (field === 'fade') {
          if (!Number.isInteger(value)) return;
          next.fade = Math.max(MIN_FADE, Math.min(MAX_FADE, value));
        } else if (field === 'acrylic') {
          if (typeof value !== 'boolean') return;
          next.acrylic = value;
        } else {
          return;
        }
        if (desiredAppearance === null && appearanceEquals(next, snapshot)) return;
        desiredAppearance = next;
        if (appearanceTimer !== null) clearTimeout(appearanceTimer);
        appearanceTimer = setTimeout(() => {
          appearanceTimer = null;
          void flushAppearance();
        }, 180);
        emit({ ...next, error: null, notice: null });
      }

      function subscribe(listener) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      }

      function getSnapshot() {
        return snapshot;
      }

      function dismissTransient() {
        if (snapshot.error === null && snapshot.notice === null) return;
        emit({ error: null, notice: null });
      }

      function reportEngineStatus(status) {
        if (disposed) return;
        const next = status && typeof status === 'object'
          ? { state: String(status.state || 'idle'), message: typeof status.message === 'string' ? status.message.slice(0, 400) : '' }
          : null;
        if (JSON.stringify(next) === JSON.stringify(snapshot.engineStatus)) return;
        emit({ engineStatus: next });
      }

      function dispose() {
        disposed = true;
        if (activeController !== null) activeController.abort();
        activeController = null;
        if (appearanceTimer !== null) clearTimeout(appearanceTimer);
        appearanceTimer = null;
        desiredAppearance = null;
        listeners.clear();
      }

      return {
        load,
        save,
        clear,
        followDesktop,
        unfollowDesktop,
        followWallpaperEngine,
        unfollowWallpaperEngine,
        refreshDesktop,
        adjustAppearance,
        subscribe,
        getSnapshot,
        dismissTransient,
        reportEngineStatus,
        dispose,
      };
    }

    function createVisual(ctx) {
      let currentUrl = null;
      let currentAppearance = { ...DEFAULT_APPEARANCE };
      let layerDispose = null;
      let savedBodyStyle = null;
      let painting = false;

      function captureBody() {
        if (savedBodyStyle !== null) return;
        const style = document.body.style;
        savedBodyStyle = {};
        for (const property of BODY_PROPERTIES) {
          savedBodyStyle[property] = style.getPropertyValue(property);
        }
      }

      function restoreBody() {
        if (savedBodyStyle === null) return;
        const style = document.body.style;
        for (const property of BODY_PROPERTIES) {
          const previous = savedBodyStyle[property];
          if (previous) style.setProperty(property, previous);
          else style.removeProperty(property);
        }
        savedBodyStyle = null;
      }

      function paint() {
        if (painting) return;
        painting = true;
        try {
          if (currentUrl === null) {
            if (layerDispose !== null) {
              const dispose = layerDispose;
              layerDispose = null;
              dispose();
            }
            if (typeof document !== 'undefined') {
              document.documentElement.removeAttribute('data-dsh-bgskin-active');
              document.documentElement.style.removeProperty('--dsh-bgskin-center-tint');
              document.documentElement.style.removeProperty('--dsh-bgskin-other-tint');
              document.documentElement.style.removeProperty('--dsh-bgskin-header-layer');
              document.documentElement.style.removeProperty('--dsh-bgskin-status-layer');
              document.documentElement.style.removeProperty('--dsh-bgskin-table-head');
              document.documentElement.style.removeProperty('--dsh-bgskin-acrylic-filter');
              document.documentElement.style.removeProperty('--dsh-bgskin-panel-wallpaper');
              document.documentElement.style.removeProperty('--dsh-bgskin-panel-image-alpha');
              document.documentElement.style.removeProperty('--dsh-bgskin-chat-message');
              document.documentElement.style.removeProperty('--dsh-bgskin-surface-color');
              document.documentElement.style.removeProperty('--dsh-bgskin-live-fade');
            }
            restoreBody();
            return;
          }
          if (typeof document === 'undefined' || document.body === null) return;
          document.documentElement.setAttribute('data-dsh-bgskin-active', '');
          if (layerDispose === null) {
            layerDispose = ctx.theme.overrideTokens(THEME_SOURCE, TOKEN_OVERRIDES);
          }
          captureBody();
          const dark = ctx.theme.getTheme().active.colorScheme === 'dark';
          const surface = dark ? SURFACES.dark : SURFACES.light;
          const centerOpacity = currentAppearance.opacity / 100;
          const otherOpacity = Math.min(1, centerOpacity + REGION_OPACITY_OFFSET / 100);
          const fadeAlpha = currentAppearance.fade / 100;
          const sharpImage = Math.max(0, Math.min(1, 1 - fadeAlpha));
          // The center title bar and bottom status bar sit above the content
          // surface, including its sharp wallpaper layer. Recalculate their
          // flat overlay from the actual wallpaper visibility of the right
          // sidebar target: visible = sharp surface image + the faded backdrop
          // showing through the base tint. This keeps all three at the same
          // final level instead of dimming the sharp image a second time.
          const wallpaperVisibility = (baseOpacity) => sharpImage
            + (1 - sharpImage) * (1 - baseOpacity) * sharpImage;
          const centerVisibility = wallpaperVisibility(centerOpacity);
          const otherVisibility = wallpaperVisibility(otherOpacity);
          const barLayer = centerVisibility > 0
            ? Math.max(0, Math.min(1, 1 - otherVisibility / centerVisibility))
            : 0;
          const rootStyle = document.documentElement.style;
          rootStyle.setProperty('--dsh-bgskin-center-tint', `rgba(${surface.tintRgb}, ${centerOpacity})`);
          rootStyle.setProperty('--dsh-bgskin-other-tint', `rgba(${surface.tintRgb}, ${otherOpacity})`);
          rootStyle.setProperty('--dsh-bgskin-header-layer', `rgba(${surface.tintRgb}, ${barLayer})`);
          rootStyle.setProperty('--dsh-bgskin-status-layer', `rgba(${surface.tintRgb}, ${barLayer})`);
          rootStyle.setProperty('--dsh-bgskin-table-head', `rgba(${surface.tintRgb}, ${DATA_VIEW_HEAD_ALPHA})`);
          rootStyle.setProperty('--dsh-bgskin-chat-message', `rgba(${surface.tintRgb}, ${CHAT_MESSAGE_ALPHA})`);
          rootStyle.setProperty('--dsh-bgskin-acrylic-filter', currentAppearance.acrylic ? ACRYLIC_FILTER : 'none');
          // The sharp picture sits on each surface at (100 - fade)% opacity,
          // above the tinted, optionally blurred backdrop. Fade also applies a
          // uniform theme-color veil to the body copy behind the surface. Both
          // are flat constant-color layers, never a visible gradient.
          rootStyle.setProperty('--dsh-bgskin-panel-wallpaper', `url("${currentUrl}")`);
          rootStyle.setProperty('--dsh-bgskin-panel-image-alpha', Math.max(0, Math.min(1, 1 - fadeAlpha)));
          rootStyle.setProperty('--dsh-bgskin-surface-color', surface.color);
          rootStyle.setProperty('--dsh-bgskin-live-fade', String(fadeAlpha));
          const style = document.body.style;
          style.setProperty('background-color', surface.color);
          style.setProperty('background-image', fadeAlpha > 0
            ? `linear-gradient(rgba(${surface.tintRgb}, ${fadeAlpha}), rgba(${surface.tintRgb}, ${fadeAlpha})), url("${currentUrl}")`
            : `url("${currentUrl}")`);
          style.setProperty('background-size', 'cover');
          style.setProperty('background-position', 'center center');
          style.setProperty('background-repeat', 'no-repeat');
          style.setProperty('background-attachment', 'fixed');
        } finally {
          painting = false;
        }
      }

      function setAppearance(image, appearance) {
        const nextUrl = image !== null && typeof image === 'object' && typeof image.url === 'string'
          ? image.url
          : null;
        const nextAppearance = normalizeAppearance(appearance);
        if (nextUrl === currentUrl && appearanceEquals(nextAppearance, currentAppearance)) return;
        currentUrl = nextUrl;
        currentAppearance = nextAppearance;
        paint();
      }

      function refresh() {
        paint();
      }

      function dispose() {
        currentUrl = null;
        currentAppearance = { ...DEFAULT_APPEARANCE };
        paint();
      }

      return { setAppearance, refresh, dispose };
    }

    function createLiveVisual(onStatus = () => {}) {
      // `active` is the live wallpaper the user can currently see. `pending`
      // is the next target booting invisibly. Keeping active alive while the
      // new target loads avoids exposing the brighter static-snapshot fallback
      // on every switch; the swap happens synchronously once the first frame is
      // ready, so the new wallpaper appears directly at its faded opacity.
      let active = null;
      let pending = null;
      let failedKey = null;
      let disposed = false;
      let rendererPromise = null;
      const destroyed = new WeakSet();

      function destroyProduct(value) {
        if (value === null || typeof value !== 'object' || typeof value.destroy !== 'function') return;
        if (destroyed.has(value)) return;
        destroyed.add(value);
        try { value.destroy(); } catch { /* already torn down */ }
      }

      function loadRenderer() {
        const ready = () => window.WebWallGL && typeof window.WebWallGL.mount === 'function'
          && window.__dshBgskinQuietRenderer === WALLPAPER_ENGINE_RENDERER_REVISION;
        if (ready()) {
          return Promise.resolve(window.WebWallGL);
        }
        if (rendererPromise !== null) return rendererPromise;
        rendererPromise = new Promise((resolve, reject) => {
          // An earlier plugin revision may have left a loaded or stalled
          // script tag (same module URL without the revision). Reusing such a
          // tag means its load event never fires again; always replace it.
          for (const stale of document.querySelectorAll('script[data-dsh-bgskin-webwallgl]')) stale.remove();
          const script = document.createElement('script');
          const finish = () => {
            if (ready()) resolve(window.WebWallGL);
            else reject(new Error('Patched WebWallGL did not initialize'));
          };
          script.addEventListener('load', finish, { once: true });
          script.addEventListener('error', () => {
            script.remove();
            rendererPromise = null;
            reject(new Error('WebWallGL script failed to load'));
          }, { once: true });
          script.src = `${WALLPAPER_ENGINE_RENDERER_PATH}?rev=${encodeURIComponent(WALLPAPER_ENGINE_RENDERER_REVISION)}`;
          script.async = true;
          script.setAttribute('data-dsh-bgskin-webwallgl', WALLPAPER_ENGINE_RENDERER_REVISION);
          document.head.appendChild(script);
        });
        rendererPromise.catch(() => { rendererPromise = null; });
        return rendererPromise;
      }

      function release(candidate) {
        if (candidate === null || candidate.released) return;
        candidate.released = true;
        if (candidate.instance !== null) {
          destroyProduct(candidate.instance);
          candidate.instance = null;
        }
        if (candidate.layer !== null) {
          candidate.layer.remove();
          candidate.layer = null;
        }
      }

      function cancelPending() {
        if (pending === null) return;
        const candidate = pending;
        pending = null;
        release(candidate);
      }

      function releaseActive() {
        if (active === null) return;
        const candidate = active;
        active = null;
        release(candidate);
      }

      function stopAll() {
        cancelPending();
        releaseActive();
        if (typeof document !== 'undefined') {
          document.documentElement.removeAttribute('data-dsh-bgskin-engine');
        }
      }

      async function mountEngine(engine, candidate) {
        const stale = () => disposed || candidate.released || pending !== candidate;
        try {
          const renderer = await loadRenderer();
          if (stale()) return;
          const result = await renderer.mount(candidate.layer, {
            source: renderer.httpSource(engine.baseUrl),
            fit: 'cover',
            fps: 30,
            volume: 0,
            autoplay: true,
            scripts: true,
            webSandbox: 'strict',
            // Vendor build is patched to hard-disable native camera parallax,
            // camera shake and window-level pointer tracking (see vendor notes).
            localAssets: 'off',
            mountTimeoutMs: 120000,
            onError: (error) => {
              if (disposed || candidate.released) {
                destroyProduct(error && error.instance);
                return;
              }
              const wasActive = active === candidate;
              const wasPending = pending === candidate;
              if (!wasActive && !wasPending) {
                destroyProduct(error && error.instance);
                return;
              }
              failedKey = engine.baseUrl;
              console.warn('[background-skin] Wallpaper Engine renderer stopped:', error);
              if (wasPending) pending = null;
              release(candidate);
              if (wasActive) active = null;
              // A failed next target must not leave the previous wallpaper
              // masquerading as the requested one: return to the static fallback.
              if (wasPending) releaseActive();
              destroyProduct(error && error.instance);
              document.documentElement.removeAttribute('data-dsh-bgskin-engine');
              onStatus({ state: 'error', message: String(error && error.message ? error.message : error) });
            },
          });
          if (stale()) {
            destroyProduct(result);
            return;
          }
          candidate.instance = result;
          const previous = active;
          active = candidate;
          pending = null;
          candidate.layer.style.removeProperty('opacity');
          document.documentElement.setAttribute('data-dsh-bgskin-engine', 'live');
          if (previous !== null) release(previous);
          onStatus({ state: 'ready' });
        } catch (error) {
          destroyProduct(error && error.instance);
          if (stale()) return;
          failedKey = engine.baseUrl;
          console.warn('[background-skin] Wallpaper Engine render failed:', error);
          pending = null;
          release(candidate);
          releaseActive();
          document.documentElement.removeAttribute('data-dsh-bgskin-engine');
          onStatus({ state: 'error', message: String(error && error.message ? error.message : error) });
        }
      }

      function show(engine) {
        if (disposed || typeof document === 'undefined' || document.body === null) return;
        if (engine === null || engine.live !== true || engine.type === 'image') {
          failedKey = null;
          if (active !== null || pending !== null) stopAll();
          onStatus({ state: 'idle' });
          return;
        }
        const key = engine.baseUrl;
        if (key === failedKey) return;
        if (active !== null && active.key === key) {
          // The target changed back (or a stale pending load was superseded).
          cancelPending();
          onStatus({ state: 'ready' });
          return;
        }
        if (pending !== null && pending.key === key) return;
        failedKey = null;
        cancelPending();
        const layer = document.createElement('div');
        layer.setAttribute('aria-hidden', 'true');
        layer.setAttribute('data-dsh-bgskin-engine-layer', '');
        layer.style.cssText = [
          'position:fixed', 'inset:0', 'z-index:-1', 'pointer-events:none',
          'overflow:hidden', 'background:transparent',
        ].join(';');
        // Inline !important keeps the new layer invisible even while the old
        // active layer keeps data-dsh-bgskin-engine="live" on <html>.
        layer.style.setProperty('opacity', '0', 'important');
        document.body.prepend(layer);
        const candidate = { key, layer, instance: null, released: false };
        pending = candidate;
        onStatus({ state: 'loading' });
        void mountEngine(engine, candidate);
      }

      function refresh() {
        // The live renderer owns its own animation loop; theme/scope changes
        // are CSS-only and need no remount.
      }

      function dispose() {
        disposed = true;
        stopAll();
      }

      return { show, refresh, dispose };
    }

    function installStyles() {
      const style = document.createElement('style');
      style.setAttribute('data-dsh-background-skin', '');
      style.textContent = STYLES;
      document.head.appendChild(style);
      return () => { style.remove(); };
    }

    function BackgroundIcon({ size = 16 }) {
      return h('svg', {
        xmlns: 'http://www.w3.org/2000/svg',
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
        focusable: false,
        style: { display: 'block' },
      },
      h('rect', {
        x: 3.25,
        y: 5.25,
        width: 17.5,
        height: 13.5,
        rx: 3,
        stroke: 'currentColor',
        strokeWidth: 1.6,
      }),
      h('circle', { cx: 8.25, cy: 9.5, r: 1.35, fill: 'currentColor' }),
      h('path', {
        d: 'M5.8 15.8 9.7 12.2c.45-.42 1.15-.42 1.6 0l3.05 2.85 1.35-1.2c.48-.43 1.2-.4 1.65.06l1.55 1.55',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }));
    }

    function BackgroundSection({ store, t }) {
      const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
      const inputRef = useRef(null);
      const followDesktop = state.mode === 'desktop';
      const followWallpaperEngine = state.mode === 'wallpaper-engine';
      const following = followDesktop || followWallpaperEngine;
      const busy = isBusyPhase(state.phase);
      const switching = state.phase === 'following' || state.phase === 'unfollowing';
      const image = state.image;
      const engine = state.engine || null;
      const engineStatus = state.engineStatus || { state: 'idle', message: '' };
      const liveWallpaper = followWallpaperEngine && engine !== null && engine.live === true
        && engineStatus.state === 'ready';

      useEffect(() => {
        store.dismissTransient();
      }, [store]);

      const choose = () => {
        if (!busy && !following && inputRef.current !== null) inputRef.current.click();
      };

      const onFile = (event) => {
        const input = event.currentTarget;
        const file = input.files && input.files[0];
        input.value = '';
        if (file) void store.save(file);
      };

      const toggleFollow = () => {
        if (busy) return;
        void (followDesktop ? store.unfollowDesktop() : store.followDesktop());
      };

      const toggleFollowWallpaperEngine = () => {
        if (busy) return;
        void (followWallpaperEngine ? store.unfollowWallpaperEngine() : store.followWallpaperEngine());
      };

      const onAppearance = (field) => (event) => {
        store.adjustAppearance(field, Number(event.currentTarget.value));
      };

      const toggleAcrylic = () => {
        if (busy) return;
        store.adjustAppearance('acrylic', !state.acrylic);
      };

      let content;
      if (state.phase === 'loading' && !state.loaded) {
        content = h('div', { className: 'dsh-bgskin-state', role: 'status' },
          h('span', { className: 'dsh-bgskin-stateText' }, t('loading')),
        );
      } else if (state.phase === 'loadError') {
        content = h('div', { className: 'dsh-bgskin-state' },
          h('p', { className: 'dsh-bgskin-error', role: 'alert' }, t('loadFailed')),
          h('button', {
            type: 'button',
            className: 'dsh-bgskin-button dsh-bgskin-outline',
            onClick: () => { void store.load(); },
          }, t('retry')),
        );
      } else {
        const primaryLabel = state.phase === 'saving'
          ? t('saving')
          : switching ? t('switching') : image ? t('replace') : t('choose');
        const resetLabel = state.phase === 'clearing' ? t('clearing') : t('reset');
        const emptyTitle = followDesktop
          ? t('desktopUnavailableTitle')
          : followWallpaperEngine ? t('wpeUnavailableTitle') : t('emptyTitle');
        const emptyHint = followDesktop
          ? t('desktopUnavailableHint')
          : followWallpaperEngine ? t('wpeUnavailableHint') : t('hint');
        const engineTypeKey = engine ? ENGINE_TYPE_KEYS[engine.type] : null;
        const engineLabel = engineTypeKey ? t(engineTypeKey) : null;
        const sourceName = followDesktop
          ? t('desktopName')
          : followWallpaperEngine
            ? (engine && engineLabel ? `${engineLabel} · ${engine.title}` : t('wpeName'))
            : image ? image.name || t('current') : t('current');
        const sourceHint = followDesktop
          ? t('desktopSyncHint')
          : followWallpaperEngine
            ? (!engine ? t('wpeSyncHint')
              : engine.live
                ? engineStatus.state === 'error'
                  ? `${t('wpeRenderFailed')}${engineStatus.message}`
                  : engineStatus.state === 'loading' ? t('wpeLoadingHint') : t('wpeLiveHint')
                : (engine.renderType === 'image' || engine.type === 'preset' || engine.type === 'image')
                  ? t('wpePictureHint') : t('wpeFallbackHint'))
            : t('hint');
        const info = image
          ? h('div', { className: 'dsh-bgskin-info' },
            h('span', {
              className: 'dsh-bgskin-name',
              title: sourceName,
            }, sourceName),
            h('span', { className: 'dsh-bgskin-hint' }, sourceHint),
          )
          : null;
        content = h(React.Fragment, null,
          h('div', { className: 'dsh-bgskin-followRow' },
            h('div', { className: 'dsh-bgskin-followText' },
              h('span', { className: 'dsh-bgskin-followTitle' }, t('followDesktop')),
              h('span', { className: 'dsh-bgskin-followHint' }, t('followHint')),
            ),
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': followDesktop,
              'aria-label': t('followDesktop'),
              className: 'dsh-bgskin-switch',
              disabled: busy,
              onClick: toggleFollow,
            }, h('span', { className: 'dsh-bgskin-switchThumb' })),
          ),
          h('div', { className: 'dsh-bgskin-followRow' },
            h('div', { className: 'dsh-bgskin-followText' },
              h('span', { className: 'dsh-bgskin-followTitle' }, t('followWallpaperEngine')),
              h('span', { className: 'dsh-bgskin-followHint' }, t('wpeHint')),
            ),
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': followWallpaperEngine,
              'aria-label': t('followWallpaperEngine'),
              className: 'dsh-bgskin-switch',
              disabled: busy,
              onClick: toggleFollowWallpaperEngine,
            }, h('span', { className: 'dsh-bgskin-switchThumb' })),
          ),
          image
            ? h(React.Fragment, null,
              h('div', { className: 'dsh-bgskin-followRow' },
                h('div', { className: 'dsh-bgskin-followText' },
                  h('span', { className: 'dsh-bgskin-followTitle' }, t('acrylicTitle')),
                  h('span', { className: 'dsh-bgskin-followHint' }, liveWallpaper ? t('acrylicLiveHint') : t('acrylicHint')),
                ),
                h('button', {
                  type: 'button',
                  role: 'switch',
                  'aria-checked': state.acrylic,
                  'aria-label': t('acrylicTitle'),
                  className: 'dsh-bgskin-switch',
                  disabled: busy || liveWallpaper,
                  onClick: toggleAcrylic,
                }, h('span', { className: 'dsh-bgskin-switchThumb' })),
              ),
              h('div', { className: 'dsh-bgskin-sliderRow' },
                h('div', { className: 'dsh-bgskin-sliderHead' },
                  h('span', { className: 'dsh-bgskin-sliderTitle' }, t('opacityTitle')),
                  h('span', { className: 'dsh-bgskin-sliderValue' }, `${state.opacity}%`),
                ),
                h('input', {
                  type: 'range',
                  className: 'dsh-bgskin-slider',
                  min: MIN_OPACITY,
                  max: MAX_OPACITY,
                  step: 1,
                  value: state.opacity,
                  disabled: busy,
                  'aria-label': t('opacityTitle'),
                  'aria-valuetext': `${state.opacity}%`,
                  onChange: onAppearance('opacity'),
                }),
                h('span', { className: 'dsh-bgskin-sliderHint' }, t('opacityHint')),
              ),
              h('div', { className: 'dsh-bgskin-sliderRow' },
                h('div', { className: 'dsh-bgskin-sliderHead' },
                  h('span', { className: 'dsh-bgskin-sliderTitle' }, t('fadeTitle')),
                  h('span', { className: 'dsh-bgskin-sliderValue' }, `${state.fade}%`),
                ),
                h('input', {
                  type: 'range',
                  className: 'dsh-bgskin-slider',
                  min: MIN_FADE,
                  max: MAX_FADE,
                  step: 1,
                  value: state.fade,
                  disabled: busy,
                  'aria-label': t('fadeTitle'),
                  'aria-valuetext': `${state.fade}%`,
                  onChange: onAppearance('fade'),
                }),
                h('span', { className: 'dsh-bgskin-sliderHint' }, liveWallpaper ? t('fadeLiveHint') : t('fadeHint')),
              ),
              h('p', { className: 'dsh-bgskin-appearanceNote' }, t('excludedHint')),
            )
            : null,
          h('div', { className: 'dsh-bgskin-preview' },
            image
              ? h('img', {
                src: followWallpaperEngine && engine && engine.previewUrl ? engine.previewUrl : image.url,
                alt: t('previewAlt'),
                draggable: false,
              })
              : h('div', { className: 'dsh-bgskin-empty' },
                h('span', { className: 'dsh-bgskin-emptyIcon' }, h(BackgroundIcon, { size: 30 })),
                h('div', { className: 'dsh-bgskin-emptyTitle' }, emptyTitle),
                h('div', { className: 'dsh-bgskin-hint' }, emptyHint),
              ),
          ),
          h('div', { className: 'dsh-bgskin-controls' },
            info,
            h('div', { className: 'dsh-bgskin-actions' },
              image || following
                ? h('button', {
                  type: 'button',
                  className: 'dsh-bgskin-button dsh-bgskin-outline',
                  disabled: busy,
                  onClick: () => { void store.clear(); },
                }, resetLabel)
                : null,
              following
                ? null
                : h('button', {
                  type: 'button',
                  className: 'dsh-bgskin-button dsh-bgskin-primary',
                  disabled: busy,
                  onClick: choose,
                }, primaryLabel),
            ),
          ),
          state.error
            ? h('p', { className: 'dsh-bgskin-error', role: 'alert' }, t(state.error))
            : null,
          state.notice && !state.error
            ? h('p', { className: 'dsh-bgskin-status', role: 'status' }, t(state.notice))
            : null,
        );
      }

      return h('div', { className: 'dsh-bgskin-section' },
        h('h2', { className: 'dsh-bgskin-title' }, t('title')),
        h('p', { className: 'dsh-bgskin-intro' }, t('intro')),
        h('section', { className: 'dsh-bgskin-card', 'aria-label': t('title') }, content),
        h('input', {
          ref: inputRef,
          type: 'file',
          accept: 'image/png,image/jpeg,image/webp',
          hidden: true,
          tabIndex: -1,
          disabled: busy,
          onChange: onFile,
        }),
      );
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'background-skin: copy');
      ctx.effect(() => installStyles(), 'background-skin: styles');

      const t = ctx.locale.bind(NS);
      const store = createStore();
      const visual = createVisual(ctx);
      const liveVisual = createLiveVisual((status) => { store.reportEngineStatus(status); });

      ctx.effect(() => {
        const offStore = store.subscribe(() => {
          const current = store.getSnapshot();
          if (!current.loaded) return;
          const live = current.mode === 'wallpaper-engine' && current.engine !== null && current.engine.live === true;
          const fallback = current.image || (live && current.engine.previewUrl
            ? { url: current.engine.previewUrl }
            : null);
          visual.setAppearance(fallback || (live ? { url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==' } : null), current);
          liveVisual.show(current.mode === 'wallpaper-engine' ? current.engine : null);
        });
        const offTheme = ctx.on('theme/change', () => { visual.refresh(); liveVisual.refresh(); });
        return () => {
          offTheme();
          offStore();
          liveVisual.dispose();
          visual.dispose();
          store.dispose();
        };
      }, 'background-skin: wallpaper');

      ctx.effect(() => {
        let source = null;
        let closed = false;
        const closeSource = () => {
          if (source !== null) {
            source.close();
            source = null;
          }
        };
        const syncSource = () => {
          if (closed) return;
          const current = store.getSnapshot();
          const shouldListen = current.loaded
            && (current.mode === 'desktop' || current.mode === 'wallpaper-engine');
          if (shouldListen && source === null && typeof EventSource !== 'undefined') {
            try {
              source = new EventSource(EVENTS_PATH);
              source.addEventListener('update', () => { void store.refreshDesktop(); });
            } catch {
              source = null;
            }
          } else if (!shouldListen) {
            closeSource();
          }
        };
        const offStore = store.subscribe(syncSource);
        const timer = setInterval(() => { void store.refreshDesktop(); }, DESKTOP_POLL_MS);
        syncSource();
        return () => {
          closed = true;
          offStore();
          clearInterval(timer);
          closeSource();
        };
      }, 'background-skin: desktop wallpaper sync');

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'background-skin',
        order: 5,
        label: () => t('nav'),
        locale: NS,
        inject: () => ({ store }),
      }, BackgroundSection));

      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon',
        id: 'background-skin',
        order: 5,
      }, BackgroundIcon));

      void store.load();
    }

    return { inject: ['slots', 'locale', 'theme'], apply };
  },
});
