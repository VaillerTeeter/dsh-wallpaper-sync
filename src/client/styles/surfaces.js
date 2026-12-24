export const SURFACE_STYLES = `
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
/*
 * DSH fades the bottom 24px of the left navigation into its opaque sidebar
 * fill with a linear gradient. On the plugin's translucent wallpaper surface
 * that gradient shows up as a stray band above the footer. Hide this native
 * fade layer; the scroll viewport still clips rows at the same edge.
 */
html[data-dsh-bgskin-active] [class~="wtg9ga_scrollFade"] {
  display: none !important;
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
`;
