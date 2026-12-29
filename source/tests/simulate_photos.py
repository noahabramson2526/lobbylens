# Simulated phone photos of a real loading screen: perspective, rotation, moire, glare, blur, noise, colour cast.
import cv2,numpy as np,sys,os,json
src,out,n,seed=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]);rng=np.random.default_rng(seed);os.makedirs(out,exist_ok=True)
im=cv2.imread(src);im=cv2.resize(im,(1920,1080),interpolation=cv2.INTER_CUBIC)
for i in range(n):
    lvl=i%4 # 0 easy .. 3 hard
    W,H=1600,1200;fill=rng.uniform(.95,1.0) if lvl==0 else rng.uniform(.68,.98)
    w=W*fill;h=w*9/16;cx,cy=W/2+rng.uniform(-.02,.02)*W,H/2+rng.uniform(-.05,.05)*H
    a=np.deg2rad(rng.normal(0,[.5,1.5,3,5][lvl]));t=[.01,.03,.06,.1][lvl]
    q=np.array([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]])*(1+rng.uniform(-t,t,(4,2)));R=np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]]);q=(q@R.T+[cx,cy]).astype(np.float32)
    bg=np.full((H,W,3),rng.uniform(5,60,3),np.uint8);bg=cv2.GaussianBlur((bg+rng.normal(0,12,(H//8,W//8,3)).repeat(8,0).repeat(8,1)).clip(0,255).astype(np.uint8),(0,0),9)
    s=im.astype(np.float32)
    f=[0,.04,.08,.12][lvl];yy,xx=np.mgrid[:1080,:1920] # moire
    if f: 
        k=rng.uniform(.12,.5);th=rng.uniform(0,3.14);s*=1+f*np.sin(k*(xx*np.cos(th)+yy*np.sin(th))+3*np.sin(xx/300))[...,None]*rng.uniform(.5,1,3)
    M=cv2.getPerspectiveTransform(np.float32([[0,0],[1920,0],[1920,1080],[0,1080]]),q)
    p=cv2.warpPerspective(s.clip(0,255).astype(np.uint8),M,(W,H),dst=bg.copy(),borderMode=cv2.BORDER_TRANSPARENT,flags=cv2.INTER_AREA).astype(np.float32)
    if lvl>=2: # glare
        gx,gy,r=rng.uniform(0,W),rng.uniform(0,H),rng.uniform(80,260);yy,xx=np.mgrid[:H,:W];p+=rng.uniform(60,170)*np.exp(-((xx-gx)**2+(yy-gy)**2)/(2*r*r))[...,None]
    p=p*rng.uniform([.9,.75,.6,.5][lvl],[1.1,1.25,1.4,1.5][lvl])*(1+rng.uniform(-1,1,3)*[.02,.06,.1,.14][lvl])+rng.uniform(0,[3,10,18,28][lvl])
    p=cv2.GaussianBlur(p,(0,0),rng.uniform(.3,[.8,1.3,2.0,2.8][lvl]));p+=rng.normal(0,[2,4,7,11][lvl],p.shape)
    p=p.clip(0,255).astype(np.uint8);_,e=cv2.imencode('.jpg',p,[1,int(rng.uniform(70,92))]);cv2.imwrite(f'{out}/s{i:03d}_L{lvl}.png',cv2.imdecode(e,1))
