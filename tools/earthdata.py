# src/earthdata.js を作り直すためのスクリプト。遊ぶだけなら不要。
# 使い方: python3 tools/earthdata.py データのフォルダ
# フォルダには次を展開しておく（すべてパブリックドメイン）。
#   Natural Earth: ne_10m_land, ne_10m_minor_islands, ne_10m_lakes, ne_10m_glaciated_areas,
#                  ne_10m_populated_places_simple, NE1_50M_SR
#   NOAA: ETOPO5.DAT
import struct,zlib,base64,math,sys,os
if len(sys.argv)<2:sys.exit('使い方: python3 tools/earthdata.py データのフォルダ')
D=os.path.join(sys.argv[1],'')
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','src','earthdata.js')
def shp(name):
    b=open(D+f'{name}/{name}.shp','rb').read();p=100;o=[]
    while p<len(b):
        n=struct.unpack('>i',b[p+4:p+8])[0]*2;r=b[p+8:p+8+n];p+=8+n;t=struct.unpack('<i',r[:4])[0]
        if t==1:o.append(struct.unpack('<2d',r[4:20]))
        elif t==5:
            np,nt=struct.unpack('<2i',r[36:44]);pi=list(struct.unpack(f'<{np}i',r[44:44+4*np]))+[nt];q=struct.unpack(f'<{nt*2}d',r[44+4*np:44+4*np+16*nt])
            o.append([[(q[2*i],q[2*i+1]) for i in range(pi[k],pi[k+1])] for k in range(np)])
        else:o.append(None)
    return o
def dbf(name,want):
    b=open(D+f'{name}/{name}.dbf','rb').read();n,hl,rl=struct.unpack('<IHH',b[4:12]);F={};p=32;off=1
    while b[p]!=13:
        F[b[p:p+11].split(b'\0')[0].decode().lower()]=(off,b[p+16]);off+=b[p+16];p+=32
    return [[b[hl+i*rl+F[w][0]:hl+i*rl+sum(F[w])].decode('utf8','replace').strip() for w in want] for i in range(n)]
def dp(P,tol):
    n=len(P)
    if n<5:return P
    keep=bytearray(n);keep[0]=keep[-1]=1;m=n//2;keep[m]=1;st=[(0,m),(m,n-1)]
    while st:
        a,b=st.pop()
        if b-a<2:continue
        (x0,y0),(x1,y1)=P[a],P[b];k=max(.15,math.cos(math.radians(y0)));dx=(x1-x0)*k;dy=y1-y0;L=dx*dx+dy*dy;best=-1;bi=0
        for i in range(a+1,b):
            px=(P[i][0]-x0)*k;py=P[i][1]-y0
            t=max(0,min(1,(px*dx+py*dy)/L)) if L else 0
            d=(px-t*dx)**2+(py-t*dy)**2
            if d>best:best=d;bi=i
        if best>tol*tol:keep[bi]=1;st+=[(a,bi),(bi,b)]
    return [P[i] for i in range(n) if keep[i]]
S=200
def enc(rings,tol):
    o=bytearray();cnt=0;pts=0
    def v(x):
        x=(x<<1)^(x>>63)
        while x>127:o.append(x&127|128);x>>=7
        o.append(x)
    R=[]
    for r in rings:
        q=[(round(x*S),round(y*S)) for x,y in dp(r,tol)]
        u=[q[0]]+[q[i] for i in range(1,len(q)) if q[i]!=q[i-1]]
        if u[0]==u[-1] and len(u)>1:u.pop()
        if len(u)>=3:R.append(u)
    v(len(R));x=y=0
    for u in R:
        v(len(u));pts+=len(u)
        for a,b in u:v(a-x);v(b-y);x,y=a,b
    print(len(R),'rings',pts,'pts',len(o),'bytes');return bytes(o)
def rings(g):return [r for s in g if s for r in s]
land=enc(rings(shp('ne_10m_land'))+rings(shp('ne_10m_minor_islands')),.009)
lk=shp('ne_10m_lakes');at=dbf('ne_10m_lakes',['scalerank','featurecla'])
def area(r):return abs(sum(r[i][0]*r[i-1][1]-r[i-1][0]*r[i][1] for i in range(len(r))))/2
lakes=enc([r for s,a in zip(lk,at) if s and float(a[0] or 9)<=6 for r in s if area(r)>.02],.012)
pp=shp('ne_10m_populated_places_simple');pa=dbf('ne_10m_populated_places_simple',['pop_max'])
L=sorted([(round(x*100)+18000,round(y*100)+9000,max(1,min(255,round(math.log10(max(float(a[0] or 0),1000)/1000)*56)))) for (x,y),a in zip(pp,pa)])
places=b''.join(struct.pack('<HHB',*l) for l in L);places=bytes(places[i*5+k] for k in range(5) for i in range(len(L)));print('places',len(L))
# 標高 4320x2160
E=open(D+'ETOPO5.DAT','rb').read();W,H=4320,2160
hs=struct.unpack(f'>{W*H}h',E)
qz=[0]*9000
for i in range(9000):qz[i]=min(255,round(math.sqrt(i/8800)*255))
el=bytearray(W*H)
for y in range(H):
    for x in range(W):
        h=hs[y*W+(x+2160)%W]
        el[y*W+x]=qz[h] if h>0 else 0
# 南極の欠測行を埋める
for y in range(1900,H-1):
    for x in range(W):
        if el[y*W+x]==0 and el[(y-1)*W+x]>60 : el[y*W+x]=el[(y-1)*W+x]
def delta(b,w,h): # 左・上・左上からの予測(Paeth)との差
    o=bytearray(w*h)
    for y in range(h):
        for x in range(w):
            i=y*w+x;a=b[i-1] if x else 0;u=b[i-w] if y else 0;c=b[i-w-1] if x and y else 0
            p=a+u-c;pa,pb,pc=abs(p-a),abs(p-u),abs(p-c);q=a if pa<=pb and pa<=pc else u if pb<=pc else c
            o[i]=(b[i]-q)&255
    return bytes(o)
# 水深 1440x720
bw,bh=1440,720;ba=bytearray(bw*bh)
for y in range(bh):
    for x in range(bw):
        t=0
        for j in range(3):
            for i in range(3):t+=max(0,-hs[(y*3+j)*W+(x*3+i+2160)%W])
        ba[y*bw+x]=min(255,round(math.sqrt(t/9/7000)*255))&~1
# 植生の色味 1440x720 (緑−赤, 赤−青)。海には近くの陸の値を広げる
T=open(D+'NE1_50M_SR/NE1_50M_SR/NE1_50M_SR.tif','rb').read();O=struct.unpack('<5400I',T[174985932:174985932+21600])
gr=[None]*(bw*bh)
for y in range(bh):
    rows=[O[int(y*7.5+k*1.7)] for k in range(5)]
    for x in range(bw):
        s=[0,0,0];n=0
        for r in rows:
            for k in range(5):
                p=r+int(x*7.5+k*1.7)*3;a,b,c=T[p],T[p+1],T[p+2]
                if a>248 and b>248 and c>248:continue
                s[0]+=a;s[1]+=b;s[2]+=c;n+=1
        if n>=3:gr[y*bw+x]=((s[1]-s[0])/n,(s[0]-s[2])/n)
for it in range(14):
    new=gr[:]
    for y in range(bh):
        for x in range(bw):
            i=y*bw+x
            if gr[i] is None:
                q=[gr[yy*bw+(x+dx)%bw] for dx,dy in((1,0),(-1,0),(0,1),(0,-1)) for yy in[y+dy] if 0<=yy<bh];q=[a for a in q if a]
                if q:new[i]=(sum(a[0] for a in q)/len(q),sum(a[1] for a in q)/len(q))
    gr=new
gc=lambda v:max(0,min(255,round((128+v*1.4)/3)*3))
g1=bytes(gc(a[0]) if a else 128 for a in gr);g2=bytes(gc(a[1]) if a else 128 for a in gr)
def z(b):return base64.b64encode(zlib.compress(b,9)).decode()
parts=dict(LAND=z(land),LAKES=z(lakes),PLACES=z(places),ELEV=z(delta(el,W,H)),DEPTH=z(delta(ba,bw,bh)),TINT_A=z(delta(g1,bw,bh)),TINT_B=z(delta(g2,bw,bh)))
for k,v in parts.items():print(k,len(v)//1024,'KB')
open(OUT,'w').write('''// 地球の形のデータ（数値だけ。画像ではない）。zlibで圧縮してbase64にしたもの。作り方は README を参照。
// 海岸線・湖・都市の人口・植生の色味: Natural Earth（パブリックドメイン）  標高と水深: NOAA ETOPO5（パブリックドメイン）
'''+''.join(f'export const {k} = "{v}";\n' for k,v in parts.items()))
