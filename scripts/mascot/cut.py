# Usage: python scripts/mascot/cut.py <workdir> <poses-sheet.png>
# Splits the 5-pose sheet into bird + marks layers (640px canvas, light outline for dark UI) in <workdir>/out.
import cv2, numpy as np, sys, os
d=sys.argv[1]
im=cv2.imread(sys.argv[2], cv2.IMREAD_UNCHANGED)
im[im[:,:,3]==0,:3]=0
a=im[:,:,3]
mask=(a>8).astype(np.uint8)
n,lab,stats,cent=cv2.connectedComponentsWithStats(mask,8)
ids=[i for i in range(1,n) if stats[i][4]>=30]
birds=sorted(ids,key=lambda i:-stats[i][4])[:5]
def pose_of(cx,cy):
    if cy<500: return ['talk','think','happy'][min(2,int(cx//512))]
    return 'shock' if cx<768 else 'celebrate'
CANVAS=640; PAD=14; OUT=(239,230,214)  # outline colour (RGB, light warm)
def outline(rgba, r):
    al=rgba[:,:,3]
    k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+1,2*r+1))
    dil=cv2.dilate(al,k)
    dil=cv2.GaussianBlur(dil,(3,3),0)
    base=np.zeros_like(rgba); base[:,:,0]=OUT[2]; base[:,:,1]=OUT[1]; base[:,:,2]=OUT[0]; base[:,:,3]=dil
    fa=al.astype(np.float32)/255; ba=dil.astype(np.float32)/255
    oa=fa+ba*(1-fa)
    out=np.zeros_like(rgba,dtype=np.float32)
    for c in range(3):
        out[:,:,c]=(rgba[:,:,c]*fa+base[:,:,c]*ba*(1-fa))/np.maximum(oa,1e-6)
    out[:,:,3]=oa*255
    return out.clip(0,255).astype(np.uint8)
os.makedirs(d+'/out',exist_ok=True)
meta={}
for b in birds:
    pose=pose_of(*cent[b])
    members=[i for i in ids if pose_of(*cent[i])==pose]
    deco=[i for i in members if i!=b]
    xs=[stats[i][0] for i in members]; ys=[stats[i][1] for i in members]
    xe=[stats[i][0]+stats[i][2] for i in members]; ye=[stats[i][1]+stats[i][3] for i in members]
    x0,y0,x1,y1=min(xs),min(ys),max(xe),max(ye)
    bx,by,bw,bh,_=stats[b]
    # place: bird horizontally centred, feet at bottom - PAD
    ox=CANVAS//2-(bx+bw//2); oy=CANVAS-PAD-(by+bh)
    for layer,sel in (('bird',[b]),('deco',deco)):
        L=np.zeros((CANVAS,CANVAS,4),np.uint8)
        m=np.isin(lab,sel)
        yy,xx=np.nonzero(m)
        tx,ty=xx+ox,yy+oy
        ok=(tx>=0)&(tx<CANVAS)&(ty>=0)&(ty<CANVAS)
        if (~ok).any(): print(pose,layer,'clipped',(~ok).sum())
        L[ty[ok],tx[ok]]=im[yy[ok],xx[ok]]
        L=outline(L,5) if sel else L
        cv2.imwrite(f'{d}/out/{pose}-{layer}.png',L)
    meta[pose]=(len(deco))
print(meta)
