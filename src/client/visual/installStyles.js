import { SETTINGS_STYLES } from '../styles/settings.js';
import { SURFACE_STYLES } from '../styles/surfaces.js';

/** Mount the plugin's stylesheet once and remove it on plugin unload. */
export function installStyles() {
  const style = document.createElement('style');
  style.setAttribute('data-dsh-background-skin', '');
  style.textContent = `${SURFACE_STYLES}${SETTINGS_STYLES}`;
  document.head.appendChild(style);
  return () => { style.remove(); };
}
