/** Custom cursor on devices with a mouse. */
import { CONFIG, SELECTORS } from './config.js';
import { $, hasFinePointer, prefersReducedMotion } from './utils.js';


export const Cursor = {
  dot: null,
  follower: null,
  mouseX: 0,
  mouseY: 0,
  dotX: 0,
  dotY: 0,
  followerX: 0,
  followerY: 0,
  isAnimating: false,

  init() {
    if (!CONFIG.features.customCursor || !hasFinePointer || prefersReducedMotion) return;
    this.dot = $(SELECTORS.cursor);
    this.follower = $(SELECTORS.cursorFollower);
    if (!this.dot || !this.follower) return;
    this.bindEvents();
  },

  bindEvents() {
    document.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      if (!this.isAnimating) {
        this.isAnimating = true;
        requestAnimationFrame(() => this.animate());
      }
    }, { passive: true });

    const hoverSelector = 'a, button, input, textarea, select, .yt-card, .play-btn, .gallery-item, .streaming-card, .icon-btn';
    
    document.addEventListener('mouseover', (e) => {
      if (e.target.closest && e.target.closest(hoverSelector)) {
        document.body.classList.add('cursor-hover');
      }
    });
    
    document.addEventListener('mouseout', (e) => {
      if (e.target.closest && e.target.closest(hoverSelector)) {
        document.body.classList.remove('cursor-hover');
      }
    });
  },

  animate() {
    this.dotX += (this.mouseX - this.dotX) * CONFIG.animations.cursorDotSpeed;
    this.dotY += (this.mouseY - this.dotY) * CONFIG.animations.cursorDotSpeed;
    this.dot.style.transform = `translate(${this.dotX}px, ${this.dotY}px)`;

    this.followerX += (this.mouseX - this.followerX) * CONFIG.animations.cursorFollowerSpeed;
    this.followerY += (this.mouseY - this.followerY) * CONFIG.animations.cursorFollowerSpeed;
    this.follower.style.transform = `translate(${this.followerX}px, ${this.followerY}px)`;

    const diff = Math.abs(this.mouseX - this.dotX) + Math.abs(this.mouseY - this.dotY);
    if (diff > 0.1) {
      requestAnimationFrame(() => this.animate());
    } else {
      this.isAnimating = false;
    }
  },
};
