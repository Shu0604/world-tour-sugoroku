// 実測の数値データ（海岸線・標高・水深・植生）から、地球のテクスチャをその場で描く。
// 海岸線は座標を塗りつぶして陸の形に、標高は陰影に、植生の色味は森・草原・砂漠の色に変える。
import * as THREE from 'three';
import { CITIES } from './cities.js';
import { LAND, LAKES, PLACES, ELEV, DEPTH, TINT_A, TINT_B } from './earthdata.js';

// 海岸線のデータでは点にもならない小さな島。見えるように小さく足す（半径・度）
const ISLES = { male: .09, seychelles: .10, easter: .10, palau: .10, santorini: .07, longyearbyen: 0, okinawa: 0, guam: .10, sal: .09, tahiti: .10 };

async function unzip(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i);
  return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}
// 左・上・左上からの予測との差で保存した格子を元に戻す
function grid(d, w) {
  for (let i = 0, n = d.length; i < n; i++) {
    const x = i % w, a = x ? d[i - 1] : 0, u = i >= w ? d[i - w] : 0, c = x && i >= w ? d[i - w - 1] : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
    d[i] += pa <= pb && pa <= pc ? a : pb <= pc ? u : c;
  }
  return d;
}
// 輪郭の並び。座標は1/200度きざみの差分
function outlines(d) {
  let p = 0, x = 0, y = 0; const v = () => { let r = 0, m = 1, b; do { b = d[p++]; r += (b & 127) * m; m *= 128; } while (b > 127); return r % 2 ? -(r + 1) / 2 : r / 2; };
  return Array.from({ length: v() }, () => {
    const n = v(), a = new Float32Array(n * 2); let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
    for (let i = 0; i < n; i++) { x += v(); y += v(); const X = a[i * 2] = x / 200, Y = a[i * 2 + 1] = y / 200; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    return { a, x0, x1, y0, y1 };
  });
}
function dataTex(d, w, h) {
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
  return t;
}
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
/** 街明かり。実在の約7,300都市を、人口に応じた大きさで置く */
function lightsTexture(p) {
  const W = 4096, H = 2048, c = canvas(W, H), g = c.getContext('2d'), n = p.length / 5, dot = canvas(64, 64), k = dot.getContext('2d'), r = k.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.45)'); r.addColorStop(.55, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); k.fillStyle = r; k.fillRect(0, 0, 64, 64);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const lon = (p[i] + p[n + i] * 256) / 100 - 180, lat = (p[2 * n + i] + p[3 * n + i] * 256) / 100 - 90, q = p[4 * n + i] / 255, R = (.10 + q * q * 1.25) / 180 * H, rx = R / Math.max(.2, Math.cos(lat * Math.PI / 180));
    g.globalAlpha = Math.min(1, .10 + q * q * 1.2); g.drawImage(dot, (lon + 180) / 360 * W - rx, (90 - lat) / 180 * H - R, rx * 2, R * 2);
  }
  return new THREE.CanvasTexture(c);
}

const NOISE = /* glsl */`
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*noise(p); p=p*2.03+11.7; a*=.5; } return s; }
float ridge(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ float n=1.-abs(2.*noise(p)-1.); s+=a*n*n; p=p*2.1+3.1; a*=.5; } return s; }
const float PI=3.14159265;
vec3 dirOf(vec2 uv){ float l=(uv.x*2.-1.)*PI, f=(uv.y-.5)*PI; return vec3(cos(f)*cos(l), sin(f), -cos(f)*sin(l)); }
`;
const QUAD = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';


const LOOK = /* glsl */`
uniform sampler2D elevT,tintA,tintB,depthT,lightT;
float hgt(vec2 u){ float e=texture2D(elevT,vec2(u.x,1.-u.y)).r; return e*e*8800.; }      // 標高(m)
float hgtL(vec2 u,float l){ float e=textureLod(elevT,vec2(u.x,1.-u.y),l).r; return e*e*8800.; }
float deep(vec2 u){ float e=texture2D(depthT,vec2(u.x,1.-u.y)).r; return e*e*7000.; }    // 水深(m)
// 周囲30kmほどの起伏(m)
float rough(vec2 u){ float a=hgtL(u,1.); vec2 e=vec2(.0012,0.); return abs(a-hgtL(u+e.xy,1.))+abs(a-hgtL(u-e.xy,1.))+abs(a-hgtL(u+e.yx*2.,1.))+abs(a-hgtL(u-e.yx*2.,1.)); }`;
// 陸の色。海の上にも近くの陸の色を広げておき、海岸線は描画時に切り抜く。色は平方根で保存する（暗部の階調のため）
const BAKE_COLOR = /* glsl */`
varying vec2 vUv; ${NOISE} ${LOOK}
void main(){
  vec3 d=dirOf(vUv); float lat=abs(d.y), c0=max(sqrt(1.-d.y*d.y),.2);
  float n=fbm(d*30.), n2=fbm(d*90.+3.), n3=fbm(d*320.);
  vec2 u=vUv+vec2((fbm(d*160.)-.48)*.0030/c0,(fbm(d*160.+5.)-.48)*.0060); u.y=1.-u.y;
  float gr=(texture2D(tintA,u).r*255.-128.)/1.4, rb=(texture2D(tintB,u).r*255.-128.)/1.4; // 緑−赤, 赤−青
  float h=hgt(vUv), ro=rough(vUv)*(.6+.8*n2);
  float forest=smoothstep(-3.,20.,gr+(n2-.48)*18.), sandy=smoothstep(3.,-14.,gr+(n2-.48)*8.)*smoothstep(8.,24.,rb), red=smoothstep(46.,72.,rb)*sandy;
  float cold=(1.-forest)*(1.-smoothstep(10.,30.,rb))*max(smoothstep(.60,.75,lat),smoothstep(1800.,3200.,h)), ice=smoothstep(-6.,-13.,rb)*(1.-smoothstep(12.,20.,gr))*smoothstep(.80,.87,lat);
  vec3 jungle=vec3(.020,.050,.013), taiga=vec3(.026,.044,.020), steppe=vec3(.108,.100,.040), farm=vec3(.060,.080,.026), tundra=vec3(.118,.100,.070);
  vec3 pale=mix(vec3(.40,.285,.165),vec3(.30,.185,.095),smoothstep(.35,.62,fbm(d*13.+3.))), ochre=vec3(.27,.112,.046), rock=vec3(.130,.104,.080), snow=vec3(.80,.85,.92);
  vec3 c=mix(steppe,farm,smoothstep(-4.,12.,gr+(n-.48)*22.));
  c=mix(c,mix(jungle,taiga,smoothstep(.45,.75,lat)),forest);
  c=mix(c,tundra,cold);
  c=mix(c,mix(pale,ochre,red),sandy);
  c=mix(c,rock,clamp(smoothstep(900.,2800.,ro)*(.62-.42*forest)+smoothstep(2500.,4200.,h)*(.6-.2*forest),0.,.9)*(1.-sandy*.35));
  c*=.68+.42*n2+.30*n3;
  c*=1.-.18*smoothstep(250.,1500.,ro);
  // 雪線は、赤道の約5,000mから高緯度の海面近くまで下がる。乾いた土地では高い
  float line=5900.*(1.-pow(lat/.985,2.5))+sandy*500.+(1.-smoothstep(.60,.68,lat))*smoothstep(3600.,4200.,h)*950.+(n2-.48)*1500.;
  float cap=smoothstep(line-250.,line+650.,h+ro*.12);
  c=mix(c,snow*(.84+.22*n2),max(cap*.95,ice));
  gl_FragColor=vec4(sqrt(clamp(c,0.,1.)),1.);
}`;
// 海の色（水深と緯度から）と、極地の流氷
const BAKE_SEA = /* glsl */`
varying vec2 vUv; ${NOISE} ${LOOK}
void main(){
  vec3 d=dirOf(vUv); float lat=abs(d.y), z=deep(vUv), warm=1.-smoothstep(.38,.62,lat), n2=fbm(d*60.);
  vec3 sea=mix(vec3(.0060,.030,.072),vec3(.0030,.012,.040),smoothstep(800.,5200.,z));
  sea=mix(sea,mix(vec3(.014,.048,.072),vec3(.018,.095,.125),warm),(1.-smoothstep(40.,700.,z))*.75);
  sea=mix(sea,mix(vec3(.020,.060,.075),vec3(.036,.200,.205),warm),(1.-smoothstep(4.,45.,z))*smoothstep(.0,5.,z)*(.25+.8*n2));
  float pack=smoothstep(.955,.985,lat+(fbm(d*16.)-.5)*.08)*step(0.,d.y)+smoothstep(.885,.915,lat+(fbm(d*18.)-.5)*.09)*step(d.y,0.)*.85;
  sea=mix(sea,vec3(.80,.85,.92)*(.75+.3*smoothstep(.35,.6,fbm(d*90.))),clamp(pack,0.,1.));
  gl_FragColor=vec4(sqrt(clamp(sea,0.,1.)),1.);
}`;
// 斜面の向き。実測の標高に、起伏の大きい所ほど細かな尾根を足す
const BAKE_NORMAL = /* glsl */`
varying vec2 vUv; uniform float px; ${NOISE} ${LOOK}
float H(vec2 u, float r){ vec3 d=dirOf(u); return hgt(u)+(ridge(d*95.)-.35)*r*.62+(ridge(d*260.+4.)-.35)*(r*.34+18.); }
void main(){ float c=max(cos((vUv.y-.5)*PI),.12), r=min(rough(vUv),1600.); vec2 e=vec2(px,0.);
  float run=px*40030000.; // テクセル1個ぶんの距離(m)
  vec2 g=vec2(H(vUv+e.xy/c,r)-H(vUv-e.xy/c,r),H(vUv+e.yx,r)-H(vUv-e.yx,r))/(2.*run)*11.;
  g/=1.+length(g)*.55;
  gl_FragColor=vec4(clamp(g,-1.,1.)*.5+.5,0.,1.); }`;
// R 街明かり, G 雲
const BAKE_AUX = /* glsl */`
varying vec2 vUv; ${NOISE} ${LOOK}
float cloud(vec3 d){
  float lat=d.y; vec3 q=d;
  float band=.62+.30*exp(-lat*lat*40.)+.34*exp(-pow((abs(lat)-.78)*4.2,2.))-.30*exp(-pow((abs(lat)-.42)*5.,2.));
  // 渦：低気圧をいくつか置く
  for(int i=0;i<9;i++){ float f=float(i); float a=f*2.4+.7, y=(mod(f,2.)<.5?1.:-1.)*(.45+.35*fract(f*.618)); vec3 k=normalize(vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y)));
    float r=length(q-k), s=exp(-r*r*34.); float t=s*1.9*sign(y); q=normalize(mix(q,q*cos(t)+cross(k,q)*sin(t)+k*dot(k,q)*(1.-cos(t)),step(.002,s))); }
  vec3 p=q*vec3(1.,1.7,1.); float w=fbm(p*3.1); float big=fbm(p*3.4+vec3(w*1.9,w*.8,-w)); float fine=fbm(q*26.+w*3.);
  float v=big*.80+fine*.30; return smoothstep(1.06-band*.75,1.36-band*.62,v)*(.55+.6*fine);
}
void main(){
  vec3 d=dirOf(vUv); float a=texture2D(lightT,vUv).r;
  float grain=smoothstep(.55,.95,noise(d*300.))*.8+smoothstep(.66,.98,noise(d*620.+3.))*.7;
  gl_FragColor=vec4(clamp(a*a*.55+a*(.10+grain*.75),0.,1.),clamp(cloud(d),0.,1.),0.,1.);
}`;

const TONE = /* glsl */`vec3 tone(vec3 c){ c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }`;
export async function createEarth(renderer) {
  const max = renderer.capabilities.maxTextureSize, hi = max >= 8192 && innerWidth > 700 && !/iPhone|iPad|Android/.test(navigator.userAgent), MW = max >= 8192 ? 8192 : 4096;
  const [land, lakes, places, elev, depth, ta, tb] = await Promise.all([LAND, LAKES, PLACES, ELEV, DEPTH, TINT_A, TINT_B].map(unzip));
  const data = { elevT: dataTex(grid(elev, 4320), 4320, 2160), depthT: dataTex(grid(depth, 1440), 1440, 720), tintA: dataTex(grid(ta, 1440), 1440, 720), tintB: dataTex(grid(tb, 1440), 1440, 720), lightT: lightsTexture(places) };
  const scene = new THREE.Scene(), cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false; scene.add(quad);
  const target = (w, format) => { const rt = new THREE.WebGLRenderTarget(w, w / 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false, wrapS: THREE.RepeatWrapping, format }); rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return rt; };
  const part = (rt, x, y, w, h) => { rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.autoClear = false; renderer.render(scene, cam); renderer.autoClear = true; renderer.setRenderTarget(null); };

  // 陸の形：2048角の板に分けて塗り、1枚の大きな図にまとめる
  const maskRT = target(MW, THREE.RedFormat), T = 2048, cv = canvas(T, T), g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const ringsL = outlines(land), ringsW = outlines(lakes), K = MW / 360;
  const copy = quad.material = new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,vUv).r); }', uniforms: { t: { value: tex } }, blending: THREE.NoBlending, depthTest: false });
  for (let ty = 0; ty < MW / 2 / T; ty++) for (let tx = 0; tx < MW / T; tx++) {
    const ox = tx * T, oy = ty * T, X = l => (l + 180) * K - ox, Y = l => (90 - l) * K - oy;
    g.fillStyle = '#000'; g.fillRect(0, 0, T, T);
    for (const [rings, col] of [[ringsL, '#fff'], [ringsW, '#000']]) {
      g.fillStyle = col; g.beginPath();
      for (const r of rings) {
        if (X(r.x1) < -2 || X(r.x0) > T + 2 || Y(r.y0) < -2 || Y(r.y1) > T + 2) continue;
        for (let i = 0; i < r.a.length; i += 2) i ? g.lineTo(X(r.a[i]), Y(r.a[i + 1])) : g.moveTo(X(r.a[0]), Y(r.a[1]));
        g.closePath();
      }
      g.fill('evenodd');
    }
    g.fillStyle = '#fff';
    for (const c of CITIES) if (ISLES[c.id]) { g.beginPath(); g.ellipse(X(c.lon), Y(c.lat), ISLES[c.id] * K / Math.cos(c.lat * Math.PI / 180), ISLES[c.id] * K, 0, 0, 7); g.fill(); }
    tex.needsUpdate = true; part(maskRT, ox, MW / 2 - oy - T, T, T);
    await new Promise(r => setTimeout(r));
  }
  copy.dispose(); tex.dispose(); cv.width = cv.height = 1;

  const bake = async (fragmentShader, w) => {
    const rt = target(w);
    quad.material = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; uniform vec2 band; void main(){ vUv=vec2(uv.x,band.x+uv.y*band.y); gl_Position=vec4(position.xy,0.,1.); }', fragmentShader, uniforms: { ...Object.fromEntries(Object.entries(data).map(([k, value]) => [k, { value }])), px: { value: 1 / w }, band: { value: new THREE.Vector2() } }, blending: THREE.NoBlending, depthTest: false });
    // 帯に分けて描き、GPUを長く占有しない
    const bands = 8, h = w / 2 / bands;
    for (let i = 0; i < bands; i++) { quad.material.uniforms.band.value.set(i / bands, 1 / bands); part(rt, 0, i * h, w, h); await new Promise(r => setTimeout(r)); }
    quad.material.dispose();
    return rt.texture;
  };
  const W = hi ? 8192 : 4096;
  const color = await bake(BAKE_COLOR, W), sea = await bake(BAKE_SEA, 2048), normal = await bake(BAKE_NORMAL, hi ? 8192 : 4096), aux = await bake(BAKE_AUX, 4096), mask = maskRT.texture;
  for (const t of Object.values(data)) t.dispose();

  const sun = { value: new THREE.Vector3(1, .3, 0) }, drift = { value: 0 }, time = { value: 0 };
  const VERT = 'varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), new THREE.ShaderMaterial({
    uniforms: { map: { value: color }, seaT: { value: sea }, mask: { value: mask }, size: { value: MW }, nrm: { value: normal }, aux: { value: aux }, sun, drift, time }, vertexShader: VERT,
    fragmentShader: /* glsl */`varying vec2 vUv; varying vec3 vP; uniform sampler2D map,nrm,aux,seaT,mask; uniform vec3 sun; uniform float drift,time,size; ${NOISE} ${TONE}
      // 陸の形をなめらかに拡大する（双三次補間）
      float shape(vec2 uv){ vec2 res=vec2(size,size*.5), x=uv*res-.5, f=fract(x); x-=f;
        vec2 w0=(1.-f)*(1.-f)*(1.-f)/6., w1=(4.-6.*f*f+3.*f*f*f)/6., w3=f*f*f/6., w2=1.-w0-w1-w3, s0=w0+w1, s1=w2+w3, o0=x-.5+w1/s0, o1=x+1.5+w3/s1;
        return s0.y*(s0.x*textureLod(mask,vec2(o0.x,o0.y)/res,0.).r+s1.x*textureLod(mask,vec2(o1.x,o0.y)/res,0.).r)+s1.y*(s0.x*textureLod(mask,vec2(o0.x,o1.y)/res,0.).r+s1.x*textureLod(mask,vec2(o1.x,o1.y)/res,0.).r); }
      void main(){
        vec3 n=normalize(vP), v=normalize(cameraPosition-n); 
        float foot=length(fwidth(vP))*size*.16, m0=texture2D(mask,vUv).r, m1=shape(vUv), aa=clamp(foot*.5,.06,.5);
        float land=mix(smoothstep(.46-aa,.46+aa,m1),m0,smoothstep(.8,1.6,foot));
        vec3 ct=texture2D(map,vUv).rgb, st=texture2D(seaT,vUv).rgb, alb=mix(st*st,ct*ct,land);
        vec3 east=normalize(vec3(-n.z,0.,n.x)+1e-5)*-1., north=normalize(cross(n,east)); if(north.y<0.) north=-north; east=cross(north,n);
        float near=smoothstep(3.2,1.5,length(cameraPosition));
        vec2 b=texture2D(nrm,vUv).xy*2.-1.;
        vec3 q=n*420.+time*.25; vec2 wave=vec2(noise(q)-.5,noise(q+7.)-.5)*.035*near+vec2(noise(n*60.+time*.05)-.5,noise(n*60.+4.)-.5)*.03;
        vec3 N=normalize(n-(east*b.x+north*b.y)*land*1.15+(east*wave.x+north*wave.y)*(1.-land));
        float g=dot(n,sun), l=max(dot(N,sun),0.)*smoothstep(-.12,.10,g), day=smoothstep(-.16,.12,g);
        vec3 sunCol=mix(vec3(1.,.42,.16),vec3(1.,.96,.90),smoothstep(-.02,.24,g));
        vec3 toSun=sun-n*g; vec2 so=vec2(dot(toSun,east),dot(toSun,north))*.0035;
        float cover=texture2D(aux,vUv+vec2(drift,0.)+so).g;
        vec3 c=alb*(sunCol*l*3.3*(1.-cover*.62)+vec3(.16,.24,.40)*day*.55);
        // 海のきらめき
        vec3 hv=normalize(sun+v); float nh=max(dot(N,hv),0.), fr=.02+.98*pow(1.-max(dot(hv,v),0.),5.);
        float spec=(pow(nh,60.)*.14+pow(nh,420.)*.7)*(.35+fr*3.)*(1.-land)*day*(1.-cover*.9);
        c+=sunCol*spec;
        c+=vec3(.05,.13,.26)*pow(1.-max(dot(n,v),0.),3.)*(1.-land)*day*.5; // 空の映りこみ
        // 夜：月明かりと街の灯
        float night=1.-smoothstep(-.14,.05,g), lit=texture2D(aux,vUv).r;
        c+=(alb*vec3(.22,.30,.50)*.62+vec3(.0012,.0028,.0070))*night;
        c+=(vec3(1.,.56,.20)*lit*1.5+vec3(1.,.86,.62)*lit*lit*2.6)*night*(1.-cover*.55);
        // 大気のかすみ
        float mu=max(dot(n,v),0.), air=pow(1.-mu,2.6);
        vec3 sky=mix(vec3(.42,.19,.10),vec3(.16,.40,.95),smoothstep(-.10,.30,g))*smoothstep(-.24,.22,g);
        c=c*(1.-air*.55*day)+sky*(air*.95+.012);
        gl_FragColor=vec4(tone(c),1.);
      }`,
  })));
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.0085, 128, 64), new THREE.ShaderMaterial({
    uniforms: { aux: { value: aux }, sun, drift }, vertexShader: VERT, transparent: true, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; varying vec3 vP; uniform sampler2D aux; uniform vec3 sun; uniform float drift; ${TONE}
      void main(){ vec3 n=normalize(vP), v=normalize(cameraPosition-n); vec2 u=vUv+vec2(drift,0.); float a=texture2D(aux,u).g, g=dot(n,sun);
        vec3 east=normalize(vec3(n.z,0.,-n.x)+1e-5), north=cross(n,east); if(north.y<0.) north=-north;
        vec3 ts=sun-n*g; vec2 so=vec2(dot(ts,-vec3(n.z,0.,-n.x)),dot(ts,north))*.0030;
        float self=clamp((a-texture2D(aux,u+so).g)*1.6,-.45,.5);   // 雲の厚みの陰影
        vec3 col=mix(vec3(1.,.50,.24),vec3(1.,.98,.95),smoothstep(-.02,.30,g));
        vec3 c=col*max(g+.10,0.)*(1.25+self*1.6)*1.05+vec3(.14,.20,.34)*smoothstep(-.15,.2,g)*.5+vec3(.010,.015,.028);
        float near=smoothstep(1.25,2.3,length(cameraPosition));
        gl_FragColor=vec4(tone(c),a*mix(.34,.84,near)*mix(.45,1.,smoothstep(-.2,.15,g))*(1.-.5*pow(1.-max(dot(n,v),0.),6.))); }`,
  }));
  clouds.renderOrder = 1; group.add(clouds);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.14, 128, 64), new THREE.ShaderMaterial({
    uniforms: { sun }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`varying vec3 vW; uniform vec3 sun;
      void main(){ vec3 d=normalize(vW-cameraPosition); float b=length(cross(cameraPosition,d)), h=max(b-1.,0.); // 視線と地表の高さ
        vec3 p=normalize(cameraPosition+d*dot(-cameraPosition,d)); float g=dot(p,sun), day=smoothstep(-.28,.25,g);
        float thick=exp(-h/.016), thin=exp(-h/.042), edge=smoothstep(.138,.10,h);
        vec3 blue=mix(vec3(.22,.52,1.),vec3(.45,.72,1.),thick);
        vec3 dusk=vec3(1.,.42,.14)*exp(-pow((g+.02)*6.,2.))*thick;
        float fwd=pow(max(dot(d,sun),0.),10.);
        gl_FragColor=vec4((blue*(thin*.42+thick*.5)*day+dusk*(.9+fwd*2.))*edge,1.); }`,
  }));
  group.add(halo);
  // 夜の高緯度にだけ現れるオーロラ
  const aur = new THREE.ShaderMaterial({
    uniforms: { sun, time }, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vP; uniform float time;
      void main(){ vUv=uv; float a=uv.x*6.28318, w=sin(a*5.+time*.15)*.018+sin(a*11.-time*.22)*.008; vec3 p=position; float s=sign(p.y);
        float lat=1.172+w; float r=1.012+uv.y*.045; vP=vec3(cos(lat)*cos(a),s*sin(lat),cos(lat)*sin(a)); gl_Position=projectionMatrix*modelViewMatrix*vec4(vP*r,1.); }`,
    fragmentShader: /* glsl */`varying vec2 vUv; varying vec3 vP; uniform vec3 sun; uniform float time; ${NOISE}
      void main(){ float a=vUv.x*6.28318; vec3 q=vec3(cos(a),sin(a),0.); float n=fbm(q*9.+time*.06), ray=noise(q*95.+vec3(0.,0.,time*.5));
        float i=smoothstep(.42,.70,n)*(.35+.9*ray)*pow(1.-vUv.y,1.5)*smoothstep(0.,.08,vUv.y)*smoothstep(.02,-.22,dot(vP,sun));
        gl_FragColor=vec4(mix(vec3(.12,1.,.48),vec3(.65,.2,.75),smoothstep(.25,.8,vUv.y))*i*.75,1.); }`,
  });
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 360, 1, true), aur); m.geometry.translate(0, s * 3, 0); m.frustumCulled = false; m.renderOrder = 2; group.add(m); }
  return { group, sun: sun.value, drift, time };
}

/** 太陽とその光芒 */
export function createSun() {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), g = c.getContext('2d');
  const r = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  r.addColorStop(0, '#fff'); r.addColorStop(.035, '#fff'); r.addColorStop(.06, 'rgba(255,240,205,.55)'); r.addColorStop(.2, 'rgba(255,205,140,.14)'); r.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = r; g.fillRect(0, 0, 512, 512);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(26); return s;
}

export function createStars() {
  const N = 7000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  const c = new THREE.Color(), v = new THREE.Vector3(), tilt = new THREE.Euler(.9, 0, .5);
  for (let i = 0; i < N; i++) {
    v.randomDirection();
    if (i % 2) { v.y *= .12 + Math.random() * .12; v.normalize().applyEuler(tilt); } // 天の川
    v.multiplyScalar(60).toArray(pos, i * 3);
    c.setHSL(Math.random() < .3 ? .08 : .6, .5, .8 + Math.random() * .2).toArray(col, i * 3);
    size[i] = .75 + Math.pow(Math.random(), 12) * 4.5;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, dpr: { value: 1 } },
    vertexShader: `attribute vec3 color; attribute float size; varying vec3 vC; uniform float time,dpr;
      void main(){ vC=color*(.55+.3*sin(time*1.3+position.x*9.+position.y*5.)); gl_PointSize=size*dpr*1.3; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*pow(max(0.,1.-d),1.6),1.); }',
  }));
}
