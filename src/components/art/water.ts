import { clamp, small, soft, type Frame } from './engine';

type Item = { tex: WebGLTexture | null; r: number; id: string; title: string };

const quad = `#version 300 es
in vec2 a; uniform vec4 box; uniform vec2 res; out vec2 uv;
void main(){ uv = a; vec2 q = (box.xy + a * box.zw) / res * 2. - 1.; gl_Position = vec4(q.x, -q.y, 0., 1.); }`;

const full = `#version 300 es
in vec2 a; out vec2 uv;
void main(){ uv = a; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;

const photo = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o; uniform sampler2D img; uniform sampler2D sim; uniform vec4 box; uniform vec2 res; uniform vec2 px; uniform float rad; uniform float dpr;
void main(){
  vec2 p = abs((uv - .5) * box.zw) - box.zw * .5 + rad;
  float d = length(max(p, 0.)) - rad;
  float al = clamp(.5 - d * dpr, 0., 1.);
  vec2 q = box.xy + uv * box.zw;
  vec2 at = vec2(q.x / res.x, 1. - q.y / res.y);
  vec2 e = px * 1.5;
  vec2 g = vec2(texture(sim, at + vec2(e.x, 0.)).x - texture(sim, at - vec2(e.x, 0.)).x,
                texture(sim, at - vec2(0., e.y)).x - texture(sim, at + vec2(0., e.y)).x);
  g /= 1. + length(g) * 1.2;
  vec2 off = g * 52.;
  vec2 at2 = uv - off / box.zw;
  float glint = clamp(-dot(g, vec2(.6, .8)) * .9, 0., .22);
  o = vec4((texture(img, at2).rgb + glint) * al, al);
}`;

const wave = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o; uniform sampler2D sim; uniform vec2 px; uniform float aspect; uniform vec4 seg; uniform float push;
void main(){
  vec2 s = texture(sim, uv).xy;
  float n = texture(sim, uv + vec2(px.x, 0.)).x + texture(sim, uv - vec2(px.x, 0.)).x
          + texture(sim, uv + vec2(0., px.y)).x + texture(sim, uv - vec2(0., px.y)).x;
  float h = (n * .5 - s.y) * .984;
  vec2 k = vec2(aspect, 1.);
  vec2 p = (uv - seg.xy) * k, l = (seg.zw - seg.xy) * k;
  float t = clamp(dot(p, l) / max(dot(l, l), 1e-6), 0., 1.);
  float d = length(p - l * t);
  h += push * exp(-d * d / .0011);
  o = vec4(clamp(h, -2., 2.), s.x, 0., 1.);
}`;

export const water = (s: HTMLElement) => {
  const canvas = s.querySelector('canvas')!;
  const stage = s.querySelector<HTMLElement>('.stage')!;
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return () => false;

  const program = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    ([[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const).forEach(([type, src]) => {
      const o = gl.createShader(type)!;
      gl.shaderSource(o, src);
      gl.compileShader(o);
      gl.attachShader(p, o);
    });
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const seen: Record<string, WebGLUniformLocation | null> = {};
    return { p, u: (n: string) => (n in seen ? seen[n] : (seen[n] = gl.getUniformLocation(p, n))) };
  };
  const pPhoto = program(quad, photo);
  const pWave = program(full, wave);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const target = (w: number, h: number) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h };
  };
  type Target = ReturnType<typeof target>;
  const drop = (t: Target) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); };

  const upload = async (img: HTMLImageElement) => {
    img.loading = 'eager';
    await img.decode();
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    return tex;
  };

  const lib = new Map<string, WebGLTexture | null>();
  let ready = false;
  let lost = false;
  Promise.all([...s.querySelectorAll<HTMLImageElement>('.cols img')].map(async (el) => { lib.set(el.getAttribute('src')!, await upload(el)); }))
    .then(() => { ready = true; }, () => { lost = true; });
  const plain = () => { s.classList.remove('gpu'); s.style.height = ''; tiles.forEach((el) => el.remove()); tiles.clear(); };
  canvas.addEventListener('webglcontextlost', () => { lost = true; plain(); });

  const touches: number[][] = [];
  stage.addEventListener('touchmove', (e) => {
    const b = stage.getBoundingClientRect();
    touches.push([e.touches[0].clientX - b.left, e.touches[0].clientY - b.top]);
  }, { passive: true });

  const rate = [1, 0.8, 1.18];
  const pace = [14, 7, 10];
  const pos = [0, 0, 0];
  let sims: Target[] = [];
  let size = '';
  let owed = 0;
  let still = 9;
  const tiles = new Map<string, HTMLButtonElement>();
  let old: number[] | null = null;

  return (f: Frame) => {
    if (lost) return false;
    if (small.matches) {
      if (s.classList.contains('gpu')) plain();
      return false;
    }
    if (!ready) return true;
    if (!s.classList.contains('gpu')) {
      s.classList.add('gpu');
      s.style.height = `${innerHeight * 8}px`;
    }
    const vh = stage.clientHeight;
    const vw = stage.clientWidth;
    const top = s.getBoundingClientRect().top;
    const travel = Math.max(0, -top);
    if (s.offsetHeight - travel < vh * 4) s.style.height = `${s.offsetHeight + vh * 8}px`;

    const dpr = Math.min(devicePixelRatio || 1, 2, 2880 / vw);
    const key = `${vw}x${vh}@${dpr}`;
    if (key !== size) {
      size = key;
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      sims.forEach(drop);
      const sh = 260;
      const sw = Math.round((sh * vw) / vh);
      sims = [target(sw, sh), target(sw, sh)];
    }

    const grid = s.querySelector<HTMLElement>('.cols')!;
    const cs = getComputedStyle(grid);
    const gap = parseFloat(cs.columnGap);
    const left = parseFloat(cs.paddingLeft);
    const cols = [...grid.children].map((c) => [...c.querySelectorAll('img')].map((el): Item => ({ tex: lib.get(el.getAttribute('src')!) ?? null, r: +el.dataset.r!, id: el.dataset.id!, title: el.dataset.title! })));
    const w = (vw - left - parseFloat(cs.paddingRight) - gap * (cols.length - 1)) / cols.length;

    const spots: number[][] = [];
    const here = f.touch ? touches.splice(0).pop() : f.over > 0.2 ? [f.x, f.y] : undefined;
    if (here) {
      const from = old ?? here;
      const far = Math.hypot(here[0] - from[0], here[1] - from[1]);
      if (far > 0.6) spots.push([...from, ...here, clamp(far / 40, 0.04, 0.34)]);
    }
    old = here ?? null;
    still = spots.length ? 0 : still + f.dt;

    const [sw, sh] = [sims[0].w, sims[0].h];
    gl.useProgram(pWave.p);
    gl.viewport(0, 0, sw, sh);
    gl.uniform1i(pWave.u('sim'), 0);
    gl.uniform2f(pWave.u('px'), 1 / sw, 1 / sh);
    gl.uniform1f(pWave.u('aspect'), vw / vh);
    owed = Math.min(owed + f.dt * 110, 6);
    for (; owed >= 1; owed--) {
      const d = spots.shift();
      gl.uniform1f(pWave.u('push'), d ? d[4] : 0);
      if (d) gl.uniform4f(pWave.u('seg'), d[0] / vw, 1 - d[1] / vh, d[2] / vw, 1 - d[3] / vh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sims[1].fbo);
      gl.bindTexture(gl.TEXTURE_2D, sims[0].tex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      sims.reverse();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pPhoto.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, sims[0].tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(pPhoto.u('img'), 0);
    gl.uniform1i(pPhoto.u('sim'), 1);
    gl.uniform2f(pPhoto.u('px'), 1 / sw, 1 / sh);
    gl.uniform2f(pPhoto.u('res'), vw, vh);
    gl.uniform1f(pPhoto.u('rad'), 14);
    gl.uniform1f(pPhoto.u('dpr'), dpr);
    let moving = false;
    const kept = new Set<string>();
    cols.forEach((list, i) => {
      const loop = list.reduce((n, it) => n + w / it.r + gap, 0);
      const lag = travel * rate[i] - pos[i];
      pos[i] = Math.abs(lag) > vh * 12 ? travel * rate[i] : pos[i] + lag * soft(f, pace[i]);
      if (Math.abs(travel * rate[i] - pos[i]) > 0.2) moving = true;
      const at = pos[i];
      let y = -(((at % loop) + loop) % loop);
      const turn = Math.floor(at / loop);
      for (let n = 0; y < vh; n++) {
        const it = list[n % list.length];
        const h = w / it.r;
        if (y + h > 0 && it.tex) {
          const x = left + i * (w + gap);
          const name = `${i}:${turn * list.length + n}:${it.id}`;
          kept.add(name);
          let tile = tiles.get(name);
          if (!tile) {
            tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'tile';
            tile.dataset.id = it.id;
            tile.setAttribute('aria-label', it.title);
            tiles.set(name, tile);
            stage.append(tile);
          }
          tile.style.cssText = `width:${w}px;height:${h}px;transform:translate3d(${x}px,${y}px,0)`;
          if (tile.classList.contains('gone')) { y += h + gap; continue; }
          gl.bindTexture(gl.TEXTURE_2D, it.tex);
          gl.uniform4f(pPhoto.u('box'), x, y, w, h);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        y += h + gap;
      }
    });
    tiles.forEach((tile, name) => {
      if (kept.has(name)) return;
      tile.remove();
      tiles.delete(name);
    });
    return moving || still < 4;
  };
};
