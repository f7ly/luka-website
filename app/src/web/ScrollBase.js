// The browser's scrolling list. Beside the scrolling itself it tells of the finger, as on the iPhone: taken, let go
// (with how fast it was going), and come to rest.
import * as React from 'react';
import { StyleSheet, View } from 'react-native';

const say = (el, velocity) => ({
  nativeEvent: {
    contentOffset: { x: el.scrollLeft, y: el.scrollTop },
    contentSize: { width: el.scrollWidth, height: el.scrollHeight },
    layoutMeasurement: { width: el.offsetWidth, height: el.offsetHeight },
    ...(velocity ? { velocity } : {}),
  },
  target: el,
  timeStamp: Date.now(),
});

const ScrollBase = React.forwardRef(function ScrollBase(props, outside) {
  const { onScroll, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd, onTouchMove, onWheel, scrollEnabled = true, scrollEventThrottle = 0, showsHorizontalScrollIndicator, showsVerticalScrollIndicator, style, ...rest } = props;
  const el = React.useRef(null);
  const now = React.useRef({}); now.current = { onScroll, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd };
  const s = React.useRef({ moving: false, tick: 0, touching: false, dragged: false, byHand: false, x: 0, y: 0, at: 0, vx: 0, vy: 0, rest: null }).current;
  const hold = React.useCallback((node) => {
    el.current = node;
    if (typeof outside === 'function') outside(node); else if (outside) outside.current = node;
  }, [outside]);

  const settle = () => {
    s.moving = false; s.vx = 0; s.vy = 0;
    if (!el.current) return;
    now.current.onScroll?.(say(el.current));
    if (s.byHand && !s.touching) { s.byHand = false; now.current.onMomentumScrollEnd?.(say(el.current)); }
  };
  const scrolled = (e) => {
    e.stopPropagation();
    const node = el.current;
    if (!node || e.target !== node) return;
    const t = Date.now(), since = Math.max(1, t - s.at);
    if (since < 200) { s.vx = (node.scrollLeft - s.x) / since; s.vy = (node.scrollTop - s.y) / since; }
    s.x = node.scrollLeft; s.y = node.scrollTop; s.at = t;
    if (s.touching && !s.dragged) { s.dragged = true; s.byHand = true; now.current.onScrollBeginDrag?.(say(node)); }
    clearTimeout(s.rest); s.rest = setTimeout(settle, 100);
    if (!s.moving || (scrollEventThrottle > 0 && t - s.tick >= scrollEventThrottle)) { s.moving = true; s.tick = t; now.current.onScroll?.(say(node)); }
  };
  React.useEffect(() => {
    const node = el.current; if (!node) return undefined;
    const down = () => { s.touching = true; s.dragged = false; };
    const up = (e) => {
      if (e.touches.length) return;
      s.touching = false;
      if (!s.dragged) return;
      s.dragged = false;
      const still = Date.now() - s.at > 80;
      now.current.onScrollEndDrag?.(say(node, { x: still ? 0 : s.vx, y: still ? 0 : s.vy }));
      if (!s.moving) { clearTimeout(s.rest); s.rest = setTimeout(settle, 100); }
    };
    // A mouse or a trackpad has no finger to lift: where it stops still counts.
    const hand = () => { s.byHand = true; };
    const quiet = { passive: true };
    node.addEventListener('touchstart', down, quiet); node.addEventListener('touchend', up, quiet); node.addEventListener('touchcancel', up, quiet);
    node.addEventListener('wheel', hand, quiet); node.addEventListener('mousedown', hand, quiet);
    return () => {
      clearTimeout(s.rest);
      node.removeEventListener('touchstart', down); node.removeEventListener('touchend', up); node.removeEventListener('touchcancel', up);
      node.removeEventListener('wheel', hand); node.removeEventListener('mousedown', hand);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return React.createElement(View, {
    ...rest,
    onScroll: scrolled,
    onTouchMove: (e) => { if (scrollEnabled) onTouchMove?.(e); },
    onWheel: (e) => { if (scrollEnabled) onWheel?.(e); },
    ref: hold,
    style: [style, !scrollEnabled && styles.held, (showsHorizontalScrollIndicator === false || showsVerticalScrollIndicator === false) && styles.bare],
  });
});

const styles = StyleSheet.create({ held: { overflowX: 'hidden', overflowY: 'hidden', touchAction: 'none' }, bare: { scrollbarWidth: 'none' } });
export default ScrollBase;
