export const SETTINGS_STYLES = `.dsh-bgskin-section {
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
