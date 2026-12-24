// compare.cjs out.png [menu|play]: the dressing room through the camera of the concept picture, 1152 x 1536, or the menu, or play.
// Needs `npx vite preview --port 5199` running.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const mode=process.argv[3]||"concept";const [W,H]=mode=="concept"?[1152,1536]:[1400,900];
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.on("console",m=>m.type()=="error"&&console.log(m.text()));p.on("pageerror",e=>console.log(e.message));
  await p.goto("http://localhost:5199/wardrobe/?inspect");
  await p.waitForFunction("window.room", null, { timeout: 60000 });
  await p.evaluate(()=>room.renderer.setAnimationLoop(null));
  await p.waitForFunction("['upper-body','legs','feet'].every(s=>room.wardrobe.worn(s))",null,{timeout:60000});
  if(mode=="menu"){await p.evaluate(()=>{room.menu.toggle(true);for(let i=0;i<20;i++)room.step(.1)});}
  else if(mode=="play"){await p.evaluate(()=>{for(let i=0;i<20;i++)room.step(.05)});}
  else await p.evaluate(([W,H,a])=>{
    const {THREE,renderer,scene,character:c}=room;c.posing=true;for(let i=0;i<10;i++)c.update(.1);
    const [yaw,pit,d,f,cx,cy]=a;const cam=new THREE.PerspectiveCamera(2*Math.atan(H/2/(f*d))*180/Math.PI,W/H,.05,60);
    const t=new THREE.Vector3(0,.65,.08);cam.position.set(Math.sin(yaw)*Math.cos(pit),Math.sin(pit),Math.cos(yaw)*Math.cos(pit)).multiplyScalar(d).add(t);cam.lookAt(t);cam.setViewOffset(W,H,W/2-cx,H/2-cy,W,H);
    document.querySelector('#open').hidden=true;renderer.render(scene,cam);
  },[W,H,[-16.2*Math.PI/180,2.4*Math.PI/180,4,1051.6,576.8,773.5]]);
  await p.screenshot({ path: process.argv[2] });
  await b.close();
})();
