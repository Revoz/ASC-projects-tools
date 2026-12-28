/* invented tank shapes for the tests. They belong to no real tank. In node: require('./fixtures.js')(APP.engine) */
(function(root){
const AS={
 demoA:{par:true,T:2.4,Hs:4,bottom:'cone',foamZ:3.5,foamD:.9,foamW:.16,zBearing:-.34,zShaftEnd:-.4,mountH:.15,lantern:.5,impH:.18,
  baffles:{n:4,W:.2,gap:.05,z0:0,z1:3.3,anglesDeg:[28,118,208,298],inclDeg:30},
  legs:{n:0,height:0,w:0,anglesDeg:[]},lugs:{n:4,z:3.5,h:.40,w:.40,proj:.30,anglesDeg:[0,90,180,270]},
  spray:[0,90,180,270].map((a,i)=>({tag:'S'+(i+1),angleDeg:a,r:1.05,z:3.8})),
  manways:[{tag:'M1',at:'top',dn:600,angleDeg:180,r:.7,z:4},{tag:'M2',at:'shell',dn:600,angleDeg:90,r:1.2,z:.7}],
  dn:{in:100,out:100,vent:100,over:100,level:25,temp:25,lsh:25,sample:15,cip:40},notes:['This is an example.']},
 demoB:{par:true,T:2.5,Hs:4.2,bottom:'cone',zBand:.4,hBand:3.6,zBearing:.33,zShaftEnd:.13,mountH:.13,lantern:.12,pitchM:1.2,armPitch:.3,
  baffles:null,legs:{n:4,height:1.5,w:.4,anglesDeg:[45,135,225,315]},
  spray:[35,145,215,325].map((a,i)=>({tag:'S'+(i+1),angleDeg:a,r:.96,z:4})),
  manways:[{tag:'M1',at:'top',dn:600,angleDeg:150,r:.72,z:4.2},{tag:'M2',at:'shell',dn:600,angleDeg:180,r:1.25,z:.7}],
  dn:{in:100,out:100,vent:100,over:100,level:50,temp:25,lsh:25,sample:15,cip:40},notes:['This is an example.']},
 demoC:{T:3,Hs:4.2,bottom:'cone',legs:{n:4,height:1.5,w:.3,anglesDeg:[45,135,225,315]},topCone:15,headerR:1.15,
  spray:[30,150,270].map((a,i)=>({tag:'S'+(i+1),angleDeg:a,r:1.14,z:4.1})),
  manways:[{tag:'M1',at:'top',dn:600,angleDeg:90,r:.85,z:4.2},{tag:'M2',at:'shell',dn:600,angleDeg:270,r:1.5,z:.4}],
  noz:{N1:{angleDeg:0,r:0},N3:{angleDeg:300,r:1.3},N4:{angleDeg:60,r:1.3},N5:{angleDeg:200,r:.65},N7:{angleDeg:250,r:.65},N8:{angleDeg:240,z:.09},N9:{angleDeg:340,r:.65}},notes:['This is an example.']}};
const FIX={demoA:{preset:'demoA',T:2.4,Hs:4,fill:80,bottom:'cone',coneAngle:120,mat:'304L',mode:'rate',impeller:'curved2',bearing:'tripod',ov:{D:1.3,nImp:3,spacing:1.2,C:.05,dShaft:110}},
 demoB:{preset:'demoB',T:2.5,Hs:4.2,fill:88,bottom:'cone',coneAngle:150,mat:'304L',mu:8000,goal:'visc',mode:'rate',impeller:'spiral',foaming:false,bearing:'tripod',ov:{D:2.34,C:.4,dShaft:110}},
 demoC:{preset:'demoC',kind:'storage',impeller:'none',T:3,Hs:4.2,fill:88,bottom:'cone',coneAngle:120,roof:'cone',roofSlope:15,support:'legs',ladder:false,platform:false,courses:[1.4,1.4,1.4],mat:'304L',mu:2000,duty:'mild',foaming:false}};
const add=E=>{Object.assign(E.shapes,AS);for(const k in FIX)E.presets[k]={label:'Example tank '+k,input:FIX[k]};return E;};
if(typeof module!=='undefined'&&module.exports)module.exports=add;else root.fixtures=add;
})(typeof window!=='undefined'?window:globalThis);
