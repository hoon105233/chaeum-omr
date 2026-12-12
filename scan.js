/* 채움 OMR · 종이 답안 자동 판독 (브라우저 안에서만 처리) */
const SC={S:1.5};
/* ---- IndexedDB: 스캔 이미지 보관 ---- */
SC.idb=()=>SC._db||(SC._db=new Promise((ok,no)=>{const r=indexedDB.open('omr-img',1);r.onupgradeneeded=()=>r.result.createObjectStore('i');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}));
SC.put=async(k,blob)=>{const d=await SC.idb();return new Promise((ok,no)=>{const t=d.transaction('i','readwrite');t.objectStore('i').put(blob,k);t.oncomplete=ok;t.onerror=()=>no(t.error)})};
SC.get=async k=>{const d=await SC.idb();return new Promise((ok,no)=>{const q=d.transaction('i').objectStore('i').get(k);q.onsuccess=()=>ok(q.result||null);q.onerror=()=>no(q.error)})};
SC.delPrefix=async p=>{const d=await SC.idb();return new Promise(ok=>{const t=d.transaction('i','readwrite'),s=t.objectStore('i');s.openCursor().onsuccess=e=>{const c=e.target.result;if(c){if(String(c.key).startsWith(p))c.delete();c.continue()}};t.oncomplete=ok;t.onerror=ok})};
SC.keysOf=async p=>{const d=await SC.idb();return new Promise(ok=>{const out=[];d.transaction('i').objectStore('i').openCursor().onsuccess=e=>{const c=e.target.result;if(c){if(String(c.key).startsWith(p))out.push(c.key);c.continue()}else ok(out)}})};
const blobToURL=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
const urlToBlob=u=>fetch(u).then(r=>r.blob());
/* ---- 입력: 이미지·PDF → 페이지 목록 ---- */
SC.pdfjs=()=>SC._pdf||(SC._pdf=new Promise((ok,no)=>{if(window.pdfjsLib)return ok(window.pdfjsLib);const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';s.onload=()=>{pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';ok(window.pdfjsLib)};s.onerror=()=>no(new Error('pdf'));document.head.appendChild(s)}));
SC.toBlob=(cv,q=.92)=>new Promise(r=>cv.toBlob(r,'image/jpeg',q));
SC.pages=async file=>{const out=[];
 if(file.type=='application/pdf'||/\.pdf$/i.test(file.name)){const lib=await SC.pdfjs();const doc=await lib.getDocument({data:await file.arrayBuffer()}).promise;
  for(let i=1;i<=doc.numPages;i++){const pg=await doc.getPage(i),v0=pg.getViewport({scale:1}),sc=Math.min(3,2800/Math.max(v0.width,v0.height)),v=pg.getViewport({scale:sc});const cv=document.createElement('canvas');cv.width=Math.round(v.width);cv.height=Math.round(v.height);await pg.render({canvasContext:cv.getContext('2d'),viewport:v}).promise;out.push({name:file.name+' '+i+'쪽',blob:await SC.toBlob(cv)})}}
 else out.push({name:file.name,blob:file});
 return out};
SC.canvasOf=async blob=>{const bm=await createImageBitmap(blob);const m=Math.max(bm.width,bm.height),f=m>3600?3600/m:1;const cv=document.createElement('canvas');cv.width=Math.round(bm.width*f);cv.height=Math.round(bm.height*f);cv.getContext('2d').drawImage(bm,0,0,cv.width,cv.height);return cv};
/* ---- 용지 틀(템플릿): 지금 화면의 OMR에서 좌표를 직접 읽음 ---- */
SC.tpl=()=>{const host=document.createElement('div');host.style.cssText='position:fixed;left:-99999px;top:0';host.innerHTML=front(blank(),1)+back(blank(),1);document.body.appendChild(host);
 const sh=host.querySelectorAll('.sheet'),rel=(el,s)=>{const r=el.getBoundingClientRect(),o=s.getBoundingClientRect();return{x:r.left-o.left+r.width/2,y:r.top-o.top+r.height/2,w:r.width,h:r.height,l:r.left-o.left,t:r.top-o.top}};
 const T={bars:[],choice:[],grid:{},ab:[],code:[],sbox:[],ebox:[]},f=sh[0];
 f.querySelectorAll('.bar').forEach(e=>{const p=rel(e,f);if(p.y<60)T.bars.push(p)});T.bl=rel(f.querySelector('.bl'),f);
 f.querySelectorAll('[data-q]').forEach(e=>{const q=+e.dataset.q;(T.choice[q]=T.choice[q]||[])[+e.dataset.v-1]=rel(e.querySelector('.b'),f)});
 f.querySelectorAll('[data-g]').forEach(e=>{const k=e.dataset.g,c=+e.dataset.c;T.grid[k]=T.grid[k]||[];(T.grid[k][c]=T.grid[k][c]||[])[+e.dataset.v]=rel(e.querySelector('.b'),f)});
 f.querySelectorAll('[data-ab]').forEach(e=>T.ab[+e.dataset.ab]=rel(e.querySelector('.b'),f));
 sh[0].querySelectorAll('.cs').forEach(e=>T.code.push(rel(e,f)));
 f.querySelectorAll('[data-s]').forEach(e=>T.sbox[+e.dataset.s]=rel(e,f));sh[1].querySelectorAll('[data-e]').forEach(e=>T.ebox[+e.dataset.e]=rel(e,sh[1]));
 T.tl=T.bars.reduce((a,b)=>b.x<a.x?b:a);T.tr=T.bars.reduce((a,b)=>b.x>a.x?b:a);host.remove();return T};
/* ---- 기준 표시(위쪽 판독선·왼쪽 아래 기준점) 찾기 ---- */
SC.anchors=(cv,T)=>{const f=Math.min(1,1800/Math.max(cv.width,cv.height)),w=Math.round(cv.width*f),h=Math.round(cv.height*f);
 const c2=document.createElement('canvas');c2.width=w;c2.height=h;const x=c2.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(cv,0,0,w,h);const d=x.getImageData(0,0,w,h).data;
 const n=w*h,g=new Uint8Array(n),hist=new Int32Array(256);for(let i=0;i<n;i++){const v=(d[i*4]*77+d[i*4+1]*151+d[i*4+2]*28)>>8;g[i]=v;hist[v]++}
 let tot=n,sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];let sb=0,wb=0,mx=0,ot=128;for(let i=0;i<256;i++){wb+=hist[i];if(!wb)continue;const wf=tot-wb;if(!wf)break;sb+=i*hist[i];const mb=sb/wb,mf=(sum-sb)/wf,v=wb*wf*(mb-mf)*(mb-mf);if(v>mx){mx=v;ot=i}}
 const th=Math.min(ot,105),lab=new Int32Array(n),par=[0];let nl=0;const find=a=>{while(par[a]!=a){par[a]=par[par[a]];a=par[a]}return a};
 for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){const i=y*w+xx;if(g[i]>=th)continue;const L=xx>0?lab[i-1]:0,U=y>0?lab[i-w]:0;if(!L&&!U){par.push(++nl);lab[i]=nl}else if(L&&!U)lab[i]=L;else if(!L&&U)lab[i]=U;else{lab[i]=L;const a=find(L),b=find(U);if(a!=b)par[Math.max(a,b)]=Math.min(a,b)}}
 const bb={};for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){const l=lab[y*w+xx];if(!l)continue;const r=find(l),o=bb[r]||(bb[r]={x0:xx,x1:xx,y0:y,y1:y,a:0});if(xx<o.x0)o.x0=xx;if(xx>o.x1)o.x1=xx;if(y<o.y0)o.y0=y;if(y>o.y1)o.y1=y;o.a++}
 let C=[];for(const k in bb){const o=bb[k],bw=o.x1-o.x0+1,bh=o.y1-o.y0+1;if(o.a<18||bw<3)continue;const r=bh/bw;if(r<1.35||r>3.6)continue;if(o.a/(bw*bh)<.85)continue;C.push({x:(o.x0+o.x1)/2,y:(o.y0+o.y1)/2,w:bw,h:bh})}
 if(C.length<8)return null;const hs={};C.forEach(c=>{const k=Math.round(c.h/3);hs[k]=(hs[k]||0)+1});let bk=0,bc=0;for(const k in hs){const c=(hs[k]||0)+(hs[+k+1]||0)+(hs[+k-1]||0);if(c>bc){bc=c;bk=+k}}const mh=bk*3;C=C.filter(c=>Math.abs(c.h-mh)<=mh*.3);if(C.length<8)return null;
 const rots=[0,180,90,270];let best=null;
 for(const r of rots){const W=r%180?h:w,H=r%180?w:h;const P=C.map(c=>{let x=c.x,y=c.y;if(r==90){[x,y]=[h-c.y,c.x]}else if(r==180){x=w-c.x;y=h-c.y}else if(r==270){[x,y]=[c.y,w-c.x]}return{x,y,o:c}});
  const top=P.filter(p=>p.y<H*.4).sort((a,b)=>a.y-b.y);if(top.length<8)continue;const hh=mh;let win=[];for(const p of top){const g2=top.filter(q=>q.y>=p.y-hh*.5&&q.y<=p.y+hh*4);if(g2.length>win.length)win=g2}if(win.length<8)continue;
  const tl=win.reduce((a,b)=>b.x<a.x?b:a),tr=win.reduce((a,b)=>b.x>a.x?b:a);if(tr.x-tl.x<W*.5)continue;
  const bls=P.filter(p=>Math.abs(p.x-tl.x)<W*.05&&p.y>tl.y+H*.5);
  const dxT=T.tr.x-T.tl.x,v0={x:(tr.o.x-tl.o.x)/dxT,y:(tr.o.y-tl.o.y)/dxT},e0={x:-v0.y,y:v0.x},syn={x:tl.o.x+(T.bl.x-T.tl.x)*v0.x+(T.bl.y-T.tl.y)*e0.x,y:tl.o.y+(T.bl.x-T.tl.x)*v0.y+(T.bl.y-T.tl.y)*e0.y};
  let bl=bls.length?bls.reduce((a,b)=>b.y>a.y?b:a):{o:syn};if(bls.length&&Math.hypot(bl.o.x-syn.x,bl.o.y-syn.y)>.12*Math.hypot(w,h))bl={o:syn};
  const mp=a=>({x:a.o.x/f,y:a.o.y/f}),I=[mp(tl),mp(tr),mp(bl)];const M=SC.affine(I,T);
  let sc=0;for(const b of T.bars){const q=SC.map(M,b.x,b.y);if(C.some(c=>Math.hypot(c.x/f-q.x,c.y/f-q.y)<mh/f*.8))sc++}
  if(!best||sc>best.score)best={I,score:sc,M,rot:r};if(sc>=T.bars.length-2)break}
 return best&&best.score>=Math.min(14,T.bars.length-6)?best:null};
SC.affine=(I,T)=>{const [a,b,c]=I,tl=T.tl,tr=T.tr,bl=T.bl;const ex={x:(b.x-a.x)/(tr.x-tl.x),y:(b.y-a.y)/(tr.x-tl.x)},ey={x:(c.x-a.x)/(bl.y-tl.y),y:(c.y-a.y)/(bl.y-tl.y)};
 return{ex,ey,q:{x:a.x-tl.x*ex.x-tl.y*ey.x,y:a.y-tl.x*ex.y-tl.y*ey.y}}};
SC.map=(M,x,y)=>({x:M.q.x+x*M.ex.x+y*M.ey.x,y:M.q.y+x*M.ex.y+y*M.ey.y});
/* ---- 반듯하게 펴기(1180×834 틀 기준) ---- */
SC.warp=(cv,M,S=SC.S)=>{const W=Math.round(1180*S),H=Math.round(834*S),o=document.createElement('canvas');o.width=W;o.height=H;const x=o.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,W,H);
 const det=M.ex.x*M.ey.y-M.ey.x*M.ex.y,i11=M.ey.y/det,i12=-M.ey.x/det,i21=-M.ex.y/det,i22=M.ex.x/det;
 x.imageSmoothingQuality='high';x.setTransform(S*i11,S*i21,S*i12,S*i22,-S*(i11*M.q.x+i12*M.q.y),-S*(i21*M.q.x+i22*M.q.y));x.drawImage(cv,0,0);x.setTransform(1,0,0,1,0,0);return o};
/* ---- 마킹 읽기 ---- */
SC.measure=wc=>{const S=SC.S,ctx=wc.getContext('2d'),W=wc.width,H=wc.height,d=ctx.getImageData(0,0,W,H).data;const smp=[];for(let i=0;i<W*H;i+=11)smp.push((d[i*4]*77+d[i*4+1]*151+d[i*4+2]*28)>>8);smp.sort((a,b)=>a-b);const bg=Math.max(120,smp[Math.floor(smp.length*.9)]);
 const f=(p,rx=2.4,ry=5.4)=>{if(!p)return-1;const cx=p.x*S,cy=p.y*S,a=rx*S,b=ry*S;let s=0,k=0;for(let y=Math.floor(cy-b);y<=cy+b;y++)for(let x=Math.floor(cx-a);x<=cx+a;x++){const u=(x-cx)/a,v=(y-cy)/b;if(u*u+v*v>1||x<0||y<0||x>=W||y>=H)continue;const i=(y*W+x)*4;s+=1-((d[i]*77+d[i+1]*151+d[i+2]*28)>>8)/bg;k++}return k?Math.max(0,s/k):-1};f.d=d;f.W=W;f.H=H;f.bg=bg;return f};
/* 칸 테두리를 이용해 사진의 미세한 왜곡(원근·휘어짐)을 블록마다 보정 */
SC.ring=(m,p,dx,dy)=>{const S=SC.S,d=m.d,W=m.W,H=m.H,bg=m.bg,cx=(p.x+dx)*S,cy=(p.y+dy)*S,a=p.w/2*S,b=p.h/2*S;const dk=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=W||y>=H)return 0;const i=(y*W+x)*4;return 1-((d[i]*77+d[i+1]*151+d[i+2]*28)>>8)/bg};let on=0,off=0;const N=14;for(let k=0;k<N;k++){const t=k/N*Math.PI*2,c=Math.cos(t),sn=Math.sin(t);on+=Math.max(dk(cx+a*c*.88,cy+b*sn*.88),dk(cx+a*c,cy+b*sn),dk(cx+a*c*1.12,cy+b*sn*1.12));off+=dk(cx+(a+3*S)*c,cy+(b+3*S)*sn)}return(on-off)/N};
SC.ap1=(t,p)=>p&&Object.assign({},p,{x:t.cx+(p.x-t.cx)*t.sx+t.dx,y:t.cy+(p.y-t.cy)*t.sy+t.dy,w:p.w*t.sx,h:p.h*t.sy});
SC.ap=(t,p)=>!p?p:(Array.isArray(t)?t.reduce((q,x)=>SC.ap1(x,q),p):SC.ap1(t,p));
SC.fit=(m,pts0,o={})=>{pts0=pts0.filter(Boolean);const id={cx:0,cy:0,sx:1,sy:1,dx:0,dy:0};if(pts0.length<3)return id;const pre=o.pre||[],pts=pts0.map(p=>SC.ap(pre,p));
 const cx=pts.reduce((a,p)=>a+p.x,0)/pts.length,cy=pts.reduce((a,p)=>a+p.y,0)/pts.length,R=o.R||7,st=o.st||2,sub=o.sub||1,use=pts.filter((p,i)=>i%sub==0);
 const ev=(sx,sy,dx,dy)=>{let v=0;for(const p of use)v+=SC.ring(m,{x:cx+(p.x-cx)*sx,y:cy+(p.y-cy)*sy,w:p.w*sx,h:p.h*sy},dx,dy);return v/use.length-.003*(Math.abs(dx)+Math.abs(dy))-.15*(Math.abs(sx-1)+Math.abs(sy-1))};
 let best=Object.assign({},id,{cx,cy}),bv=-9;
 for(const sx of(o.scx||[.9,.93,.96,.98,1,1.02,1.04,1.07,1.1]))for(const sy of(o.scy||[.97,1,1.03]))for(let dy=-R;dy<=R;dy+=st)for(let dx=-R;dx<=R;dx+=st){const v=ev(sx,sy,dx,dy);if(v>bv){bv=v;best={cx,cy,sx,sy,dx,dy}}}
 const c0=best,F=[-1,0,1];for(const ddy of F)for(const ddx of F)for(const sx of [c0.sx-.015,c0.sx,c0.sx+.015])for(const sy of [c0.sy-.015,c0.sy,c0.sy+.015]){const dx=c0.dx+ddx*Math.max(1,st/2),dy=c0.dy+ddy*Math.max(1,st/2),v=ev(sx,sy,dx,dy);if(v>bv){bv=v;best={cx,cy,sx,sy,dx,dy}}}
 return best};
SC.shiftAll=(m,arr,pre)=>{const t=SC.fit(m,arr,{pre});return arr.map(p=>SC.ap([].concat(pre||[],[t]),p))};
SC.otsu=a=>{const v=a.filter(x=>x>=0).sort((p,q)=>p-q);if(v.length<6||v[v.length-1]-v[0]<.35)return .5;let best=.5,bv=-1;for(let k=1;k<v.length;k++){const m1=v.slice(0,k).reduce((p,q)=>p+q,0)/k,m2=v.slice(k).reduce((p,q)=>p+q,0)/(v.length-k),w=k*(v.length-k)*(m1-m2)*(m1-m2);if(w>bv){bv=w;best=(v[k-1]+v[k])/2}}return Math.max(.38,Math.min(.62,best))};
SC.readPage=(wc,T)=>{const m=SC.measure(wc),res={flags:[],c:[],info:{},ab:undefined};
 const G0=SC.fit(m,T.choice.flat(),{R:24,st:3,sub:2});res.g0=G0;const blk={};T.choice.forEach((r,q)=>{const k=(q>=20?4:0)+Math.floor((q%20)/5);(blk[k]=blk[k]||[]).push(...r)});const sft={};for(const k in blk)sft[k]=[G0,SC.fit(m,blk[k],{pre:[G0],R:5,st:1,scx:[.97,1,1.03],scy:[1]})];
 const CH=T.choice.map((r,q)=>{const o=sft[(q>=20?4:0)+Math.floor((q%20)/5)];return r.map(p=>SC.ap(o,p))});const cs=CH.map(r=>r.map(p=>m(p))),all=cs.flat();const thr=SC.otsu(all);res.thr=thr;
 const ct=SC.fit(m,T.code,{pre:[G0],R:14,st:2,scx:[.94,1,1.06],scy:[.96,1,1.04]}),cv8=T.code.map(p=>{const q=SC.ap([G0,ct],p);let b=0;for(const [a,c] of [[0,0],[1.5,0],[-1.5,0],[0,1.5],[0,-1.5]])b=Math.max(b,m({...q,x:q.x+a,y:q.y+c},1.8,1.8));return b}),ctr=SC.otsu(cv8),code=cv8.map(v=>v>Math.min(.5,Math.max(.3,ctr))?'1':'0').join('');res.cv8=cv8;const dist=s=>[...s].reduce((a,c,i)=>a+(c!=code[i]?1:0),0);res.code=code;
 const dF=dist('10110010'),dB=Math.min(dist('01001101'),dist('10110011')),fs=T.choice.flat().reduce((a,p)=>a+SC.ring(m,SC.ap([G0],p),0,0),0)/T.choice.flat().length;res.fs=fs;res.page=Math.abs(dF-dB)>=2&&Math.min(dF,dB)<=2?(dF<dB?1:2):(fs>.1?1:(fs<.1*.6?2:0));
 T.choice.forEach((r,q)=>{const s=cs[q],mx=Math.max(...s),srt=[...s].sort((a,b)=>b-a),lt=thr*.78,on=s.map((v,i)=>v>thr||(v>lt&&v>.32&&v==mx&&mx-srt[1]>=.1)?i:-1).filter(i=>i>=0);
  if(on.length==1){res.c[q]=on[0]+1;const o2=s.filter((v,i)=>i!=on[0]).reduce((a,b)=>Math.max(a,b),0);if(o2>thr-.12&&o2>.4)res.flags.push({q,why:'다른 칸에도 흔적이 있어요',cands:[on[0]+1,s.indexOf(o2)+1]})}
  else if(on.length>1){res.c[q]=undefined;res.flags.push({q,why:'두 곳 이상 칠해졌어요',cands:on.map(i=>i+1)})}
  else if(on.length==0&&mx>thr-.18&&mx>.32&&mx-srt[1]>=.04){res.c[q]=undefined;res.flags.push({q,why:'흐리게 칠해졌어요',cands:[s.indexOf(mx)+1]})}
  else res.c[q]=undefined});
 res.scores=cs;
 const gAll=Object.values(T.grid).flat(2),GT={ap:SC.ap,t:[G0,SC.fit(m,gAll,{pre:[G0],R:6,st:2,scx:[.96,1,1.04],scy:[.98,1,1.02]})]};
 ['sc','gr','cl','no'].forEach(k=>{const cols=T.grid[k]||[];let str='',bad=false;cols.forEach(col=>{const s=col.map(p=>m(GT.ap(GT.t,p))),on=s.map((v,i)=>v>thr?i:-1).filter(i=>i>=0);if(on.length==1)str+=on[0];else{bad=true;str+=on.length?'?':'-'}});res.info[k]=bad?'':str;if(bad)res.flags.push({info:k,why:{sc:'과목코드',gr:'학년',cl:'반',no:'번호'}[k]+' 칸을 확인해 주세요'})});
 if(res.info.cl)res.info.cl=String(+res.info.cl);if(res.info.no)res.info.no=String(+res.info.no);
 const ab=SC.shiftAll(m,T.ab,[G0]).map(p=>m(p));const mb=Math.max(...ab);if(mb>thr)res.ab=ab.indexOf(mb);
 return res};
/* ---- 잘라서 이미지로 보관 ---- */
SC.crop=async(wc,r)=>{const S=SC.S,o=document.createElement('canvas'),pad=2;o.width=Math.round((r.w-pad*2)*S);o.height=Math.round((r.h-pad*2)*S);o.getContext('2d').drawImage(wc,(r.l+pad)*S,(r.t+pad)*S,o.width,o.height,0,0,o.width,o.height);return SC.toBlob(o,.82)};
/* ---- 한 페이지 처리: 기준 찾기 → 펴기 → 읽기 ---- */
SC.process=async(blob,T)=>{const cv=await SC.canvasOf(blob),an=SC.anchors(cv,T);if(!an)return{ok:false};const wc=SC.warp(cv,an.M),res=SC.readPage(wc,T);res.ok=true;res.M=an.M;res.anchorScore=an.score;return res};
