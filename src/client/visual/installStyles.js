import { SETTINGS_STYLES } from '../styles/settings.js';
import { SURFACE_STYLES } from '../styles/surfaces.js';

/**
 * Mount the plugin's stylesheet once and remove it on plugin unload.
 * @returns {() => void} Cleanup callback that removes the stylesheet.
 */
export function installStyles() {
  const style = document.createElement('style');
  style.dataset.dshBackgroundSkin = '';
  style.textContent = `${SURFACE_STYLES}${SETTINGS_STYLES}`;
  document.head.append(style);
  return () => {
    style.remove();
  };
}
