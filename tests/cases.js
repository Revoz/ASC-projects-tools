(function(root){root.CASES={
 demoC:{kind:'storage',impeller:'none',preset:'demoC',T:3,Hs:4.2,fill:88,bottom:'cone',coneAngle:120,roof:'cone',roofSlope:15,support:'legs',ladder:false,platform:false,courses:[1.4,1.4,1.4],mu:2000,foaming:false},
 slab:{kind:'storage',T:3.2,Hs:4.8,bottom:'flat',roof:'cone',roofSlope:15,support:'slab',ladder:true,platform:true,foaming:false,mu:1,rheo:'newton',outdoor:true},
 stoleg:{kind:'storage',T:2.4,Hs:3.6,bottom:'cone',coneAngle:120,support:'legs',ladder:true,platform:true,foaming:true},
 stoflat:{kind:'storage',T:2.8,Hs:3.4,bottom:'flat',roof:'flat',ladder:true},
 stodish:{kind:'storage',T:2.2,Hs:3,bottom:'dished',roof:'dished',support:'skirt',ladder:true},
 stoopen:{kind:'storage',T:2.5,Hs:2.6,bottom:'flat',roof:'open',ladder:true},
 reac:{kind:'reactor',T:2.2,Hs:2.9,bottom:'dished',jacket:{type:'dimple'},insulation:.08,support:'legs',press:'closed',mu:2000,foaming:false},
 reachp:{kind:'reactor',T:2.2,Hs:3,jacket:{type:'halfpipe'},insulation:0,support:'skirt',press:'pressure',pDesign:2,mu:8000,goal:'hx',impeller:'anchor',foaming:false,ladder:true},
 reaconv:{kind:'reactor',T:1.6,Hs:2,jacket:{type:'conventional'},insulation:.05,support:'lugs',mu:300,foaming:false},
 openmix:{kind:'mixer',T:2.2,Hs:2.5,bottom:'cone',coneAngle:120,roof:'open',support:'legs',mu:800,foaming:false},
 small:{kind:'storage',T:.9,Hs:1.2,bottom:'cone'},small2:{kind:'reactor',T:.9,Hs:1.1},
 mixcone:{kind:'mixer',T:2.5,Hs:3,roof:'cone',roofSlope:20,support:'lugs'},big:{kind:'storage',T:4.6,Hs:6.2,ladder:true}}})(typeof window!=='undefined'?window:globalThis);
