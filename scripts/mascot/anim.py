# Usage: python scripts/mascot/anim.py <workdir> <outdir>  (after cut.py; writes GIF + animated WebP)
"""Renders the mascot animations (same motion as the CSS in src/components/Mascot)."""
import cv2, numpy as np, sys, math, os
from PIL import Image
d=sys.argv[1]; outdir=sys.argv[2]
os.makedirs(outdir,exist_ok=True)
S=640; OUT=320; FRAMES=40; MS=45          # 40 x 45 ms = 1.8 s loop
BG=(0x1e,0x1d,0x1b)
def ease(x): return 0.5-0.5*math.cos(2*math.pi*x)          # 0..1..0 over a loop
def hop(x, a=0.0, b=0.5):                                    # one smooth jump between a and b
    if x<a or x>b: return 0.0
    return math.sin(math.pi*(x-a)/(b-a))
def load(p):
    L=cv2.imread(p,-1).astype(np.float32)
    L[:,:,:3]*=L[:,:,3:4]/255                                # premultiply
    return L
def centroid(L):
    ys,xs=np.nonzero(L[:,:,3]>10)
    return (xs.mean(),ys.mean()) if len(xs) else (S/2,S/2)
def place(L,piv,dx=0,dy=0,rot=0,sx=1,sy=1,alpha=1):
    px,py=piv
    M=cv2.getRotationMatrix2D((px,py),rot,1.0)
    M[:,0]*=sx; M[:,1]*=sy                                    # scale around pivot
    M[0,2]=px-(M[0,0]*px+M[0,1]*py)+dx
    M[1,2]=py-(M[1,0]*px+M[1,1]*py)+dy
    W=cv2.warpAffine(L,M,(S,S),flags=cv2.INTER_LINEAR,borderValue=(0,0,0,0))
    return W*alpha
def motion(pose,x):
    """bird (dx,dy,rot,sx,sy), deco (dx,dy,rot,scale,alpha)"""
    if pose=='talk':
        e=ease(x*2%1)
        return (0,-5*e,1.5*math.sin(2*math.pi*x),1,1),(0,0,0,0.9+0.18*e,0.55+0.45*e)
    if pose=='think':
        s=math.sin(2*math.pi*x)
        return (0,0,-2.5*s,1,1),(0,-9*ease(x),6*s,1,1)
    if pose=='happy':
        h=hop(x,0.15,0.55); land=hop(x,0.55,0.7)
        return (0,-22*h,0,1+0.04*land,1-0.06*land),(0,-6*h,0,0.85+0.3*hop(x,0.2,0.6),1)
    if pose=='shock':
        sh=6*math.sin(2*math.pi*x*8)*max(0,1-x*3)             # shake at the start, then still
        j=hop(x,0.0,0.25)
        return (sh,-14*j,0,1,1+0.05*j),(sh*0.5,-10*j,0,0.8+0.35*hop(x,0.0,0.35),1)
    if pose=='celebrate':
        h=hop(x,0.1,0.6); land=hop(x,0.6,0.75)
        return (0,-30*h,0,1+0.05*land,1-0.07*land),(0,-8*h,8*math.sin(2*math.pi*x),0.82+0.28*hop(x,0.05,0.7),0.4+0.6*hop(x,0.0,0.85))
for pose in ['talk','think','happy','shock','celebrate']:
    bird=load(f'{d}/out/{pose}-bird.png'); deco=load(f'{d}/out/{pose}-deco.png')
    bpiv=(S/2,S-14); dpiv=centroid(deco)
    gif=[]; webp=[]
    for f in range(FRAMES):
        x=f/FRAMES
        (bdx,bdy,br,bsx,bsy),(ddx,ddy,dr,ds,da)=motion(pose,x)
        Lb=place(bird,bpiv,bdx,bdy,br,bsx,bsy)
        Ld=place(deco,dpiv,ddx,ddy,dr,ds,ds,da)
        # deco under bird for celebrate (confetti behind), over for the rest
        lo,hi=(Ld,Lb) if pose=='celebrate' else (Lb,Ld)
        a_hi=hi[:,:,3:4]/255
        comp=hi+lo*(1-a_hi)                                     # premultiplied over
        a=comp[:,:,3:4]/255
        rgb=np.where(a>0,comp[:,:,:3]/np.maximum(a,1e-6),0)
        rgba=np.dstack([rgb,comp[:,:,3]]).clip(0,255).astype(np.uint8)
        rgba=cv2.resize(rgba,(OUT,OUT),interpolation=cv2.INTER_AREA)
        pil=Image.fromarray(cv2.cvtColor(rgba,cv2.COLOR_BGRA2RGBA))
        webp.append(pil)
        bg=Image.new('RGBA',pil.size,BG+(255,)); bg.alpha_composite(pil)
        gif.append(bg.convert('RGB'))
    gif[0].save(f'{outdir}/{pose}.gif',save_all=True,append_images=gif[1:],duration=MS,loop=0,optimize=True)
    webp[0].save(f'{outdir}/{pose}.webp',save_all=True,append_images=webp[1:],duration=MS,loop=0,quality=85,method=1)
    print(pose,'ok')
