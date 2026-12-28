// The picture at the top of the Inbox: a moon over the sea, or a band of silk in people's colours. 393x300 points, a loop of 10
// seconds that starts where the clock is, so the faces floating over it (they're the app's own) move with it. Everything
// that's the page's own colour is left clear. The phone runs it in a page of its own (seaPage.ts, made from this file by
// scripts/sea-page.mjs); a browser runs it as it is.
export function startSea(cv, look, light, onFirst, onColours) {
  const T = 2 * Math.PI, S = cv.width / 393; let draw;
  const HEAD = `precision highp float;uniform float t;uniform vec2 R;uniform float S;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
const float HZ=196.;const vec2 M=vec2(196.5,184.);const float MR=98.;
vec2 sl(vec2 p,float T,float lod){vec2 g=vec2(0);float f=.9;
 p+=.22*vec2(sin(p.y*1.3+T),cos(p.x*1.1-T));p+=.09*vec2(sin(p.y*3.7-T*2.),sin(p.x*3.1+T*2.));
 for(int i=0;i<26;i++){float k=float(i);float an=1.57+(fract(k*.61803+.17)-.5)*2.5;vec2 d=vec2(cos(an),sin(an));
  float w=floor(1.5+sqrt(f)*1.7);float ph=dot(p,d)*f+T*w+fract(k*.7549)*6.283;
  float am=.135*pow(f,-.10)*exp(-f*lod);g+=d*am*cos(ph)*exp(sin(ph)*.85-.45);f*=1.185;}return g;}
vec3 wat(vec2 p,float T){float d=(p.y-HZ)/100.+.003;float z=.5/d;vec2 w=vec2((p.x-196.5)/393.*z*1.5,z)*5.2;
  float lod=.004+z*.0035;vec2 g=sl(w,T,lod)*.95;
  vec3 v=normalize(vec3((p.x-196.5)/393.*1.25,-d*.62,1.));vec3 nn=normalize(vec3(-g.x*.5,1.,-g.y*.55));vec3 r=reflect(v,nn);r.y=abs(r.y);
  vec2 a=vec2(r.x/max(r.z,.05),r.y/max(r.z,.05));float dm=length((a-vec2(0.,.15))/vec2(.27,.30));
  float sp=smoothstep(1.15,.35,dm);float ha=exp(-dm*1.1);float fr=pow(1.-max(dot(-v,nn),0.),4.);
  float path=exp(-pow((p.x-196.5)/(95.+d*70.),2.));
  vec3 c=vec3(.88,.93,1.)*(sp*1.35*(.35+.65*path)+ha*.42)*(.45+.55*fr)+vec3(.045,.056,.078)*(.2+.8*fr);
  return c+vec3(.8,.87,1.)*.30*exp(-d*24.)*exp(-pow((p.x-196.5)/115.,2.));}`;
  const DARK = `void main(){vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/S;float T=6.28318*t;vec3 c=vec3(0);
 if(p.y<HZ){vec2 q=(p-M)/MR;float r=length(q);
  float gl=exp(-max(r-1.,0.)*3.2)*.34;c=vec3(.80,.87,1.)*gl;
  float s=h(floor(p*1.5));if(s>.9985&&r>1.1)c+=.55*(.6+.4*sin(T*3.+s*9000.));
  float z=sqrt(max(0.,1.-r*r));vec2 u=q/(1.+z)*2.;
  float m=fb(u*1.7+vec2(3.1,7.4));float mare=smoothstep(.40,.62,m);float dt=fb(u*8.+2.);
  vec3 mo=mix(vec3(.60,.62,.66),vec3(1.,.99,.965),mare)*(.80+.36*dt)*(.72+.32*z);
  c=mix(c,mo,smoothstep(1.,.985,r));
 }else{for(int j=0;j<4;j++)for(int i=0;i<3;i++)c+=wat(max(p+(vec2(float(i),float(j))+.5-vec2(1.5,2.))/vec2(9.,12.),vec2(-9.,HZ)),T);
  c/=12.;c*=smoothstep(297.,258.,p.y);c+=(h(p*3.)-.5)*.008;}
 c=clamp(pow(c/(1.+c*.12),vec3(.92)),0.,1.);gl_FragColor=vec4(c,max(c.r,max(c.g,c.b)));}`;
  const LIGHT = `void main(){vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/S;float T=6.28318*t;vec3 c=vec3(0);
 if(p.y<HZ){vec2 q=(p-M)/MR;float r=length(q);
  float gl=exp(-max(r-1.,0.)*3.2)*.34;c=vec3(.80,.87,1.)*gl;
  float s=h(floor(p*1.5));if(s>.9985&&r>1.1)c+=.55*(.6+.4*sin(T*3.+s*9000.));
  float z=sqrt(max(0.,1.-r*r));vec2 u=q/(1.+z)*2.;
  float m=fb(u*1.7+vec2(3.1,7.4));float mare=smoothstep(.40,.62,m);float dt=fb(u*8.+2.);
  vec3 mo=mix(vec3(.60,.62,.66),vec3(1.,.99,.965),mare)*(.80+.36*dt)*(.72+.32*z);
  c=vec3(1.)-vec3(.42,.38,.33)*exp(-max(r-1.,0.)*2.6)*.62;c=mix(c,mo*.93,smoothstep(1.,.985,r));
 }else{for(int j=0;j<4;j++)for(int i=0;i<3;i++)c+=wat(max(p+(vec2(float(i),float(j))+.5-vec2(1.5,2.))/vec2(9.,12.),vec2(-9.,HZ)),T);
  c/=12.;c=vec3(1.)-min(c,vec3(1.))*vec3(.80,.76,.70)*smoothstep(297.,250.,p.y);}
 c=clamp(c,0.,1.);float k=min(c.r,min(c.g,c.b));gl_FragColor=vec4(c-k,1.-k);}`;
  const START = ['#1E8DFF', '#5CC8FF', '#FFC36B', '#FF9A3D', '#F4F1EC', '#C9CEDA', '#FFFFFF'];
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const hex = (c) => '#' + c.map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')).join('');
  let col = START.map(rgb), from = col, to = col, turned = 0;
  if (look === 'sea') {
    const g = cv.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!g) return null;
    const sh = (k, s) => { const o = g.createShader(k); g.shaderSource(o, s); g.compileShader(o); return o; }, P = g.createProgram();
    g.attachShader(P, sh(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); g.attachShader(P, sh(g.FRAGMENT_SHADER, HEAD + (light ? LIGHT : DARK))); g.linkProgram(P);
    if (!g.getProgramParameter(P, g.LINK_STATUS)) return null;
    g.useProgram(P); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(g.getAttribLocation(P, 'a'), 2, g.FLOAT, false, 0, 0);
    const u = g.getUniformLocation(P, 't'); g.uniform2f(g.getUniformLocation(P, 'R'), cv.width, cv.height); g.uniform1f(g.getUniformLocation(P, 'S'), S); g.viewport(0, 0, cv.width, cv.height);
    draw = (t) => { g.uniform1f(u, t); g.drawArrays(g.TRIANGLES, 0, 3); };
  } else {
    const c = cv.getContext('2d'); c.scale(S, S); if (light) cv.style.filter = 'invert(1) hue-rotate(180deg)';
    const top = (x, t) => 196 + 11 * Math.sin(T * x / 360 + 0.3 - T * 2 * t) + 4 * Math.sin(T * x / 170 + 1.4 - T * t);
    const bot = (x, t) => 240 + 15 * Math.sin(T * x / 420 + 2.2 - T * t) + 8 * Math.sin(T * x / 205 + 0.4 + T * 2 * t);
    draw = (t) => {
      c.clearRect(0, 0, 393, 300); c.globalCompositeOperation = 'lighter';
      const k = turned ? Math.min(1, (Date.now() - turned) / 900) : 1; if (turned) { col = to.map((a, i) => a.map((n, j) => from[i][j] + (n - from[i][j]) * k)); if (k === 1) turned = 0; }
      const G = c.createLinearGradient(0, 0, 393, 0); [0, 0.16, 0.33, 0.45, 0.63, 0.8, 1].forEach((p, i) => G.addColorStop(p, hex(col[i])));
      c.strokeStyle = G; const N = 84;
      for (let L = 0; L < 2; L++) for (let i = 0; i < N; i++) {
        const u = i / (N - 1); c.beginPath();
        for (let x = -6; x <= 400; x += 5) { const tw = 0.5 - 0.5 * Math.cos(Math.PI * u + (L ? 1 : 0) * 0.9 * Math.sin(T * x / 300 + T * t)); const a = top(x, t), b = bot(x + (L ? 90 : 0), t) + (L ? 6 : 0); const y = a + (b - a) * tw + 7 * Math.sin(u * 4 + T * x / 250 - T * (L ? 1 : 2) * t) * u; if (x < 0) c.moveTo(x, y); else c.lineTo(x, y); }
        const f = Math.pow(Math.abs(Math.cos(u * Math.PI * 1.5 + T * t * (L ? 1 : -1))), 2); c.globalAlpha = (L ? 0.10 : 0.16) + f * (L ? 0.22 : 0.42); /* The one behind is drawn soft: two sets of threads this fine, crossing, made a pattern of their own. */ c.lineWidth = L ? 1.8 : 1.15; c.globalAlpha *= L ? 0.5 : 0.8; c.stroke();
      }
      c.globalAlpha = 1; c.lineWidth = 3; c.beginPath(); for (let x = -6; x <= 400; x += 4) c.lineTo(x, top(x, t)); c.stroke();
    };
  }
  let on = true, last = 0, first = true, over = false;
  const now = () => (Date.now() % 10000) / 10000;
  const frame = (n) => { if (over) return; requestAnimationFrame(frame); if (!on || document.hidden || n - last < 32) return; last = n; draw(now()); if (first) { first = false; if (onFirst) requestAnimationFrame(onFirst); } };
  requestAnimationFrame(frame);
  const colours = (c, soon) => { if (!c || c.length !== 7) return; from = col; to = c.map(rgb); if (soon) { col = to; turned = 0; } else turned = Date.now(); };
  // The strongest colour of a picture, light enough to be seen; a grey one stays grey.
  const colourOf = (url) => new Promise((done) => {
    const i = new Image(); i.crossOrigin = 'anonymous'; i.onerror = () => done(null);
    i.onload = () => { try {
      const q = document.createElement('canvas'); q.width = q.height = 24; const x = q.getContext('2d'); x.drawImage(i, 0, 0, 24, 24); const d = x.getImageData(0, 0, 24, 24).data; let r = 0, g = 0, b = 0, w = 0;
      for (let p = 0; p < d.length; p += 4) { const hi = Math.max(d[p], d[p + 1], d[p + 2]), lo = Math.min(d[p], d[p + 1], d[p + 2]); const v = 0.02 + (hi ? (hi - lo) / hi : 0) * (hi / 255) ** 2; r += d[p] * v; g += d[p + 1] * v; b += d[p + 2] * v; w += v; }
      const c = [r / w, g / w, b / w]; const hi = Math.max(...c, 1); done(c.map((n) => n * 245 / hi).map((n) => 245 - (245 - n) * 1.15));
    } catch (e) { done(null); } }; i.src = url;
  });
  const paler = (c) => c.map((n) => n + (255 - n) * 0.38);
  return {
    draw, colours, play: (yes) => { on = yes; }, stop: () => { over = true; },
    faces: (urls) => { if (look === 'sea' || !urls || !urls.length) return; Promise.all(urls.slice(0, 4).map(colourOf)).then((f) => { if (!f.some(Boolean)) return; const s = START.map(rgb); const [a, b, d, e] = f; const next = [a || s[0], a ? paler(a) : s[1], b ? paler(b) : s[2], b || s[3], d ? paler(d) : s[4], d || s[5], e || s[6]].map(hex); colours(next); if (onColours) onColours(next); }); },
  };
}
