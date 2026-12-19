// Live silk (WebGL) and the product drawings cut from it. Browser only: call from effects.
const FRAG = `precision highp float;uniform vec2 r;uniform float t,z,s,l;uniform vec3 c;uniform vec3 m[8];
float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float H(vec2 p){vec2 o=p;p+=s;
 float w=n(p*vec2(.9,.5)+vec2(0,t*.10)),v=n(p*vec2(1.7,.8)+w*1.6-vec2(t*.07,0));
 float a=sin(p.x*3.2+p.y*1.1+w*6.+t*.22)*.5+sin(p.x*6.1-p.y*.9+v*7.-t*.18)*.26+sin(p.x*11.+p.y*2.+w*9.+v*5.)*.07;
 for(int i=0;i<8;i++){vec2 d=o-m[i].xy;float q=m[i].z,l=sqrt(dot(d,d)+.012);a+=q*q*.2*sin(l*11.-(1.-q)*9.)*exp(-l*l*7.);}
 return a;}
void main(){vec2 p=(gl_FragCoord.xy/r.y)*z;vec2 e=vec2(.006,0);float a=H(p);
 vec3 N=normalize(vec3((a-H(p+e))/e.x,(a-H(p+e.yx))/e.x,3.4));
 vec3 L=normalize(vec3(-.5,.65,.75));float d=max(dot(N,L),0.),k=pow(max(dot(N,normalize(L+vec3(0,0,1))),0.),26.),b=pow(max(dot(N,normalize(vec3(.7,.1,.8))),0.),9.);
 vec3 g=pow(c+.004,vec3(1.+1.1*(1.-d)))*(.5+.62*d)+c*b*.16;g*=.9+.14*a;g+=mix(c,vec3(1),.62)*k*.42;
 vec3 q=pow(c+.004,vec3(1.+.7*(1.-d)))*(.9+.12*d+.03*a)+mix(c,vec3(1),.6)*k*.22;
 gl_FragColor=vec4(mix(g,q,l),1);}`;

export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const shade = (hex: string, k: number) =>
  `rgb(${rgb(hex).map((v) => Math.round(255 * (k < 0 ? v * (1 + k) : v + (1 - v) * k)))})`;

/** soft: 0 = deep, glossy folds, 1 = pale, gentle folds */
export type SilkDraw = (color: number[], time: number, zoom: number, seed: number, soft: number, trail?: Float32Array) => void;

export function createSilk(cv: HTMLCanvasElement): SilkDraw | null {
  const gl = cv.getContext("webgl", { antialias: false, alpha: false });
  const pr = gl?.createProgram();
  if (!gl || !pr) return null;
  for (const [type, src] of [[gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}"], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh);
  }
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(pr, "p");
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(pr, name);
  const r = u("r"), t = u("t"), z = u("z"), s = u("s"), l = u("l"), c = u("c"), m = u("m[0]"), still = new Float32Array(24);
  return (color, time, zoom, seed, soft, trail = still) => {
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(r, cv.width, cv.height); gl.uniform1f(t, time); gl.uniform1f(z, zoom); gl.uniform1f(s, seed); gl.uniform1f(l, soft);
    gl.uniform3fv(c, color); gl.uniform3fv(m, trail); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

// One small off-screen cloth is shared by every garment.
let shared: { cv: HTMLCanvasElement; draw: SilkDraw | null } | undefined;
function sharedCloth() {
  if (!shared) {
    const cv = Object.assign(document.createElement("canvas"), { width: 360, height: 432 });
    shared = { cv, draw: createSilk(cv) };
  }
  return shared;
}

// Right half of a symmetric garment, x measured from the centre line; the left half is mirrored.
function sym(a: number[], ...segs: number[][]) {
  let d = `M${150 + a[0]},${a[1]}`, back = "";
  const pts = [a];
  for (const s of segs) { d += (s.length > 2 ? "C" : "L") + s.map((v, i) => (i % 2 ? v : 150 + v)).join(); pts.push(s.slice(-2)); }
  segs.forEach((s, i) => {
    const q = pts[i], m = s.length > 2 ? [s[2], s[3], s[0], s[1], ...q] : q;
    back = (m.length > 2 ? "C" : "L") + m.map((v, j) => (j % 2 ? v : 150 - v)).join() + back;
  });
  return new Path2D(d + back + "Z");
}
const P = (d: string) => new Path2D(d);
const GOLD = ["#8a5a12", "#ffe29a", "#c48a25", "#7a4d0e"], LACQUER = ["#22040f", "#7c3450", "#3a0c1e", "#180209"];
const circle = (x: number, y: number, r: number) => { const p = new Path2D(); p.arc(x, y, r, 0, 7); return p; };
const oval = (rx: number, ry: number, y: number) => { const p = new Path2D(); p.ellipse(150, y, rx, ry, 0, 0, 7); return p; };
const box = (x: number, y: number, w: number, h: number, r: number) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };

function painter(c: CanvasRenderingContext2D, col: string, t: number, seed: number) {
  const grad = (x0: number, y0: number, x1: number, y1: number, stops: string[]) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    return g;
  };
  const fill = (p: Path2D, f: string | CanvasGradient) => { c.fillStyle = f; c.fill(p); };
  const line = (d: string | Path2D, w = 1.5, s = "#2b061655") => {
    c.lineWidth = w; c.strokeStyle = s; c.lineCap = c.lineJoin = "round"; c.stroke(typeof d === "string" ? P(d) : d);
  };
  const silk = (p: Path2D, o: { zoom?: number; seed?: number } = {}) => {
    const cloth = sharedCloth();
    c.save(); c.clip(p, "evenodd");
    if (cloth.draw) { cloth.draw(rgb(col), t, o.zoom ?? 1.5, seed + (o.seed ?? 0), .65); c.drawImage(cloth.cv, 0, 0, 300, 360); }
    else { c.fillStyle = col; c.fillRect(0, 0, 300, 360); }
    c.fillStyle = grad(40, 0, 260, 0, ["#ffffff1c", "#ffffff00", "#1c021000", "#1c02102e"]); c.fillRect(0, 0, 300, 360);
    c.restore(); line(p, 1.2, "#1c021030");
  };
  const metal = (p: Path2D, x0: number, x1: number) => fill(p, grad(x0, 0, x1, 0, GOLD));
  return { c, col, grad, fill, line, silk, metal };
}
type Pen = ReturnType<typeof painter>;

const ART = {
  dress(k: Pen) {
    k.line("M117,66C115,44 121,26 128,12M183,66C185,44 179,26 172,12", 4, shade(k.col, -.25));
    k.silk(sym([0, 98], [12, 84, 24, 66, 35, 60], [40, 74, 44, 88, 48, 98], [40, 120, 34, 136, 35, 152], [42, 186, 66, 250, 86, 334], [62, 350, 46, 336, 26, 346], [16, 351, 8, 344, 0, 346]));
    k.line("M116,154C138,162 162,162 184,154"); k.line("M150,98C146,112 134,128 120,136M150,98C154,112 166,128 180,136", 1.2);
  },
  trousers(k: Pen) {
    k.silk(sym([0, 28], [44, 28], [50, 72, 66, 130, 72, 180], [80, 230, 86, 290, 90, 340], [66, 348, 40, 340, 20, 346], [18, 270, 12, 190, 0, 134]));
    k.line("M104,48L196,48", 1.6); k.line("M150,48L150,132", 1.4); k.line("M122,52C112,130 96,230 94,338M178,52C188,130 204,230 206,338", 1.2, "#ffffff55");
    k.metal(circle(150, 38, 4.5), 144, 156);
  },
  blouse(k: Pen) {
    k.silk(sym([0, 98], [20, 98, 32, 84, 37, 64], [62, 72], [112, 62, 136, 118, 124, 188], [84, 198], [80, 176, 74, 158, 64, 146], [58, 190, 62, 220, 66, 256], [40, 268, 18, 260, 0, 264]));
    k.line("M113,64C118,86 132,100 150,100C168,100 182,86 187,64", 5, shade(k.col, -.22));
    k.line("M27,187L65,196M273,187L235,196", 6, shade(k.col, -.22));
    k.line("M88,74C80,98 80,124 87,148M212,74C220,98 220,124 213,148");
    for (const y of [124, 152, 180, 208, 236]) k.fill(circle(150, y, 3.4), "#fff");
  },
  skirt(k: Pen) {
    k.silk(sym([0, 56], [42, 56], [46, 76], [66, 140, 90, 220, 108, 306], [92, 322, 84, 308, 70, 320], [56, 328, 48, 312, 34, 324], [22, 330, 12, 316, 0, 326]));
    for (const i of [-3, -2, -1, 0, 1, 2, 3]) k.line(`M${150 + i * 12.5},78C${150 + i * 16},150 ${150 + i * 24},230 ${150 + i * 30},${i % 2 ? 314 : 320}`, 1.6, i % 2 ? "#1c021066" : "#ffffff4d");
    k.silk(box(106, 54, 88, 22, 5), { seed: 5 });
  },
  blazer(k: Pen) {
    k.fill(P("M118,44L182,44L178,150L122,150Z"), shade(k.col, -.55));
    k.silk(sym([0, 178], [14, 130, 24, 86, 26, 42], [74, 62], [102, 92, 112, 190, 114, 276], [84, 284], [82, 220, 76, 170, 68, 140], [68, 190, 74, 250, 78, 312], [50, 324, 20, 324, 0, 316]));
    for (const s of [-1, 1]) {
      const x = (v: number) => 150 + s * v, lap = P(`M${x(26)},42L${x(54)},98L${x(40)},106L${x(50)},116C${x(40)},142 ${x(20)},164 ${x(0)},180C${x(14)},130 ${x(24)},86 ${x(26)},42Z`);
      k.fill(lap, shade(k.col, s > 0 ? -.2 : .14)); k.line(lap, 1.2);
      k.line(`M${x(26)},232L${x(62)},228`, 4, shade(k.col, -.3));
    }
    k.line("M150,180L150,316", 1.8); k.metal(circle(150, 196, 6), 144, 156);
  },
  bag(k: Pen) {
    k.line("M62,196C62,40 238,40 238,196", 13, shade(k.col, -.3)); k.line("M62,190C64,46 234,46 236,190", 3, shade(k.col, .25));
    k.silk(P("M40,192C90,206 210,206 260,192C282,264 232,310 150,310C68,310 18,264 40,192Z"), { zoom: 1.1 });
    k.line("M44,204C92,220 208,220 256,204", 2.5, "#1c021066");
    for (const x of [62, 238]) { k.metal(circle(x, 196, 9), x - 9, x + 9); k.fill(circle(x, 196, 4), shade(k.col, -.4)); }
    k.metal(box(136, 206, 28, 34, 8), 136, 164);
  },
  glasses(k: Pen) {
    for (const s of [-1, 1]) {
      const x = (v: number) => 150 + s * v, f = P(`M${x(14)},158C${x(40)},136 ${x(96)},134 ${x(134)},118C${x(136)},170 ${x(122)},226 ${x(74)},228C${x(32)},230 ${x(14)},200 ${x(14)},158Z`);
      k.fill(f, k.grad(0, 118, 0, 230, ["#3b2430", "#8d6575"]));
      const m = x(74); k.c.save(); k.c.clip(f); k.line(`M${m - 40},236L${m + 12},110`, 12, "#ffffff30"); k.line(`M${m - 14},236L${m + 38},110`, 5, "#ffffff30"); k.c.restore();
      k.line(f, 13, k.col); k.line(`M${x(22)},151C${x(50)},136 ${x(98)},133 ${x(130)},119`, 3, shade(k.col, .5));
    }
    k.line("M136,164C142,154 158,154 164,164", 10, k.col);
  },
  earrings(k: Pen) {
    for (const x of [96, 204]) {
      k.line(`M${x},96C${x - 4},60 ${x + 26},56 ${x + 24},84`, 4, "#c48a25");
      k.metal(circle(x, 108, 11), x - 11, x + 11); k.line(`M${x},120L${x},168`, 4, "#c48a25");
      const g = k.c.createRadialGradient(x - 15, 196, 4, x, 214, 50); g.addColorStop(0, "#fff"); g.addColorStop(.3, k.col); g.addColorStop(1, shade(k.col, -.45));
      k.fill(circle(x, 214, 46), g); k.metal(box(x - 13, 162, 26, 11, 5), x - 13, x + 13);
    }
  },
  scrunchie(k: Pen) {
    const p = new Path2D();
    for (const [R, A] of [[108, 8], [40, 6]]) { for (let i = 0; i <= 240; i++) { const a = i / 240 * Math.PI * 2, q = R + A * Math.sin(a * 15) + 4 * Math.sin(a * 4 + 1); p[i ? "lineTo" : "moveTo"](150 + q * Math.cos(a), 180 + q * Math.sin(a)); } p.closePath(); }
    k.silk(p, { zoom: 2.2 });
    for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2, r = i % 2 ? 78 : 96; k.line(`M${150 + 48 * Math.cos(a)},${180 + 48 * Math.sin(a)}Q${150 + 70 * Math.cos(a + .09)},${180 + 70 * Math.sin(a + .09)} ${150 + r * Math.cos(a)},${180 + r * Math.sin(a)}`, 2, i % 2 ? "#1c021044" : "#ffffff40"); }
  },
  lipstick(k: Pen) {
    k.fill(P("M122,170L122,92C124,64 158,40 178,46L178,170Z"), k.grad(122, 0, 178, 0, [shade(k.col, -.25), shade(k.col, .28), k.col, shade(k.col, -.45)]));
    k.fill(P("M122,92C124,64 158,40 178,46C180,66 150,92 122,92Z"), shade(k.col, .22));
    k.metal(box(116, 164, 68, 62, 4), 116, 184); k.line("M117,178L183,178M117,214L183,214", 1.5, "#7a4d0e88");
    k.fill(box(104, 222, 92, 112, 8), k.grad(104, 0, 196, 0, LACQUER)); k.metal(box(104, 222, 92, 9, 3), 104, 196);
  },
  blush(k: Pen) {
    k.metal(circle(150, 118, 92), 58, 242); k.fill(circle(150, 118, 82), k.grad(90, 50, 210, 190, ["#ffffff", "#d9e4ee", "#f7fbff", "#b4c3d2"]));
    k.line("M104,150L166,66M122,168L196,72", 7, "#ffffffaa"); k.metal(box(128, 204, 44, 14, 5), 128, 172);
    k.metal(oval(104, 60, 278), 46, 254); k.fill(oval(104, 60, 270), "#e9bf62"); k.fill(oval(88, 48, 270), shade(k.col, -.25)); k.fill(oval(87, 46, 273), k.grad(70, 230, 230, 310, [shade(k.col, .25), k.col]));
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.line(`M${150 + 14 * Math.cos(a)},${273 + 7 * Math.sin(a)}L${150 + 66 * Math.cos(a)},${273 + 34 * Math.sin(a)}`, 4, shade(k.col, -.14)); }
  },
  polish(k: Pen) {
    k.fill(box(122, 34, 56, 146, 12), k.grad(122, 0, 178, 0, LACQUER)); k.metal(box(124, 172, 52, 16, 3), 124, 176);
    const b = box(84, 186, 132, 138, 34); k.fill(b, k.grad(84, 0, 216, 0, [shade(k.col, -.35), shade(k.col, .2), k.col, shade(k.col, -.4)]));
    k.line("M104,222L104,288", 10, "#ffffff88"); k.line("M196,230L196,280", 4, "#ffffff44"); k.line(b, 4, "#ffffff66");
  },
};

export type ArtName = keyof typeof ART;

/** plain = no shadow on the ground */
export function drawArt(cv: HTMLCanvasElement, art: ArtName, color: string, time: number, seed: number, plain = false) {
  const c = cv.getContext("2d");
  if (!c) return;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
  const s = cv.width / (plain ? 300 : 360);
  c.setTransform(s, 0, 0, s, plain ? 0 : 30 * s, (cv.height - 360 * s) / 2);
  if (!plain) { c.fillStyle = "#2b06160f"; c.fill(oval(100, 9, 350)); }
  ART[art](painter(c, color, time, seed));
}
