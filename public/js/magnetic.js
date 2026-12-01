/** Buttons that lean toward the cursor. */
import { CONFIG, SELECTORS } from './config.js';
import { $$, hasFinePointer, prefersReducedMotion } from './utils.js';


export const MagneticButtons = {
  init() {
    if (!CONFIG.features.magneticButtons || !hasFinePointer || prefersReducedMotion) return;
    const buttons = $$(SELECTORS.magneticButtons);
    if (!buttons.length) return;
    buttons.forEach((btn) => this.attach(btn));
  },
  attach(button) {
    let hovering = false;
    button.addEventListener('mouseenter', () => { hovering = true; });
    button.addEventListener('mousemove', (e) => {
      if (!hovering) return;
      const rect = button.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const deltaX = (e.clientX - centerX) * CONFIG.animations.magneticStrength;
      const deltaY = (e.clientY - centerY) * CONFIG.animations.magneticStrength;
      button.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
    });
    button.addEventListener('mouseleave', () => {
      hovering = false;
      button.style.transform = 'translate(0, 0)';
    });
  },
};
