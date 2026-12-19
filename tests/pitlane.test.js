import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Track,TRACK_WIDTH,onLand,pointInPoly} from '../src/lib/game/track.js';
import {activeBuildings} from '../src/lib/game/waterfrontLandmarks.js';
import {PARK_OUTLINE} from '../src/lib/game/frankKittsPark.js';
import {pitLayout,pitWidth,pitPosition,pitBounds,pitOpen,pitServicePlan,advancePitService,PIT_SPEED} from '../src/lib/game/pitlane.js';
import {Game} from '../src/lib/game/Game.js';
import {AICar} from '../src/lib/game/ai.js';
import {PlayerCar} from '../src/lib/game/car.js';

test('era-specific pit lanes fit the original aerial, avoid buildings and provide six distinct bays',()=>{
  for(const [layout,year] of [['original',1985],['grandprix',1991],['revised',1996]]){
    const t=new Track(layout),b=pitLayout(t),buildings=activeBuildings(year);
    assert.equal(b.bays.length,6);
    assert.ok(b.bays.every((s,i)=>i===0||s-b.bays[i-1]>10));
    for(let d=b.entry;d<=b.exit;d+=1)for(let l=6.1;l<pitWidth(b,t,d)+.2;l+=.5){
      const p=t.pointAt(d,b.side*l);
      assert.ok(onLand(p.x,p.z)&&t.distTo(p.x,p.z)>TRACK_WIDTH/2);
      assert.ok(!buildings.some(f=>f.pts?pointInPoly(p.x,p.z,f.pts):Math.hypot(p.x-f.oct[0],p.z-f.oct[1])<f.oct[2]));
      assert.ok(year<1990||!pointInPoly(p.x,p.z,PARK_OUTLINE));
    }
    const d=b.entry+b.center;
    assert.ok(pitPosition(b,t,d,b.side*b.offset).inBox);
    assert.ok(!pitPosition(b,t,d,0).inBox);
    assert.ok(pitOpen(b,t,b.entry+5));
    assert.ok(!pitOpen(b,t,d));
    const outside=pitBounds(b,t,d,0,false);
    assert.ok(outside.min>-5&&outside.max<5);
    const inside=pitBounds(b,t,d,b.side*b.offset,true);
    assert.ok(inside.min<=b.side*b.offset&&inside.max>=b.side*b.offset);
    assert.ok(inside.inPit);
    assert.ok(!pitBounds(b,t,b.exit+5,0,true).inPit);
    const car=new PlayerCar(t,'m3');t.pit=b;
    const p=t.pointAt(d,b.side*b.offset);car.place(p.x,p.z,t.headingAt(d));car.dist=d;car.inPit=true;car.fuel=100;
    const h=car.h;car.vx=Math.sin(h)*24;car.vz=Math.cos(h)*24;car.speed=24;
    car.update(.02,{throttle:1,brake:0,steer:0,handbrake:false});
    assert.ok(Math.hypot(car.vx,car.vz)<=PIT_SPEED+.01);
  }
});
test('fuel rises progressively, tyres are fitted individually and optional service modes respect choices',()=>{
  const spec={fuel:15,tyres:[.7,.6,.5,.4],damage:.3,remainingDistance:3180*5,trackLength:3180,perLap:16.5};
  const full=pitServicePlan(spec);
  const midway=advancePitService(full,1.25+full.fuelTime/2);
  assert.ok(midway.fuel>15&&midway.fuel<full.fuelTo);assert.deepEqual(midway.tyres,spec.tyres);
  const tyre=advancePitService(full,full.fuelTime/2+3.7);assert.equal(full.changed,2);assert.deepEqual(tyre.tyres,[1,1,.5,.4]);
  const done=advancePitService(full,100);assert.ok(done.done);assert.equal(done.fuel,full.fuelTo);assert.deepEqual(done.tyres,[1,1,1,1]);
  const f=pitServicePlan({...spec,mode:'fuel'}),t=pitServicePlan({...spec,mode:'tyres'});
  assert.ok(!f.tyres&&!f.repair);assert.equal(t.fuelTo,15);assert.equal(t.repair,false);
  assert.deepEqual(advancePitService(f,100).tyres,spec.tyres);assert.equal(advancePitService(t,100).fuel,15);
});
test('AI enters, stops at its own bay, exits and schedules further stops in long races',()=>{
  for(const layout of ['original','grandprix','revised']){
    const T=new Track(layout),pit=pitLayout(T),ai=new AICar(T,{dist:T.length+pit.entry-150,off:0,skill:1,model:'m3'});
    ai.v=38;Object.assign(ai,{tyre:1,pitLap:2,pitBay:4,pitPhase:null});
    const g={T,pit,ais:[ai],laps:10,cond:{wear:1,grip:1}};
    let stopped=false,exited=false;
    for(let i=0;i<4000;i++){
      Game.prototype._pitAI.call(g,.05);ai.update(.05,true,[]);
      if(ai.pitPhase==='service'&&!stopped){
        stopped=true;
        assert.ok(Math.abs(ai.dist-(T.length+pit.entry+pit.bays[4]))<3);
        assert.ok(Math.abs(ai.off-pit.side*pit.offset)<1.4);
        assert.equal(ai.v,0);
      }
      if(stopped&&!ai.pitPhase){exited=true;assert.ok(Math.abs(ai.off)<5.3,layout+' failed to merge before pit wall');break;}
    }
    assert.ok(stopped&&exited);assert.equal(ai.pitLap,6);
  }
});

test('player stops in the assigned bay, holds until completion and can leave without repeated service',()=>{
  const T=new Track('revised'),pit=T.pit=pitLayout(T);
  const P=new PlayerCar(T,'m3'),d=pit.entry+pit.center,position=T.pointAt(d,pit.side*pit.offset);
  P.place(position.x,position.z,T.headingAt(d));P.dist=d;P.inPit=true;P.fuel=15;P.tyres=[.6,.7,.8,.9];
  const g={T,pit,player:P,playerMesh:{userData:{}},laps:10,cond:{grip:1},state:'racing',pitService:'all',pitCount:0};
  const inp={throttle:0,brake:0,steer:0};
  assert.ok(Game.prototype._pitPlayer.call(g,.1,inp));
  assert.ok(g.pitStop);
  assert.ok(Game.prototype._pitPlayer.call(g,100,inp));
  assert.equal(g.pitStop,null);assert.equal(g.pitCount,1);assert.ok(P.fuel>15);assert.deepEqual(P.tyres,[1,1,1,1]);
  assert.equal(Game.prototype._pitPlayer.call(g,.1,inp),false);assert.equal(g.pitCount,1);
});
