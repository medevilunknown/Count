import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
const base=process.argv[2] || 'http://127.0.0.1:2599';
const identity=()=>({playerId:'p-'+randomBytes(12).toString('hex'),secret:randomBytes(24).toString('hex'),name:'Mouse',character:'scout'});
const a=identity(),b=identity();
const sockets=[];
async function join(options,kind,code){
  const ws=new WebSocket(base.replace(/^http/,'ws')+'/socket');
  sockets.push(ws);
  ws.binaryType='arraybuffer';
  ws.sendMsg=m=>ws.send(JSON.stringify(m));
  ws.onopen=()=>ws.sendMsg({options,kind,code});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('join timeout')),8000);
    ws.onmessage=e=>{
      if(typeof e.data!=='string'){ws.audio=new Uint8Array(e.data);return}
      const {type,payload}=JSON.parse(e.data);
      ws[type]=payload;
      if(type==='lobby'){clearTimeout(timer);resolve()}
    };
  });
  return ws;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(ok){for(let i=0;i<100;i++){if(ok())return;await wait(50)}throw Error('timeout: '+ok)}
try{
  const x=await join(a,'create');
  const code=x.lobby.code;
  assert.equal((await fetch(base+'/api/rooms/'+code)).status,200);
  const y=await join(b,'join',code);
  for(const p of [x,y])p.sendMsg({t:'ready',ready:true});
  await until(()=>x.lobby.members.every(m=>m.ready));
  x.sendMsg({t:'start'});
  await until(()=>y.game);
  y.sendMsg({t:'chat',text:'Hello'});
  await until(()=>x.chat?.text==='Hello');
  x.sendMsg({t:'voice',value:true});
  await wait(350);
  x.send(new Uint8Array(1280));
  await wait(350);
  assert(!y.audio);
  y.sendMsg({t:'voice',value:true});
  await wait(350);
  x.send(new Uint8Array(1280));
  await until(()=>y.audio);
  assert.equal(new TextDecoder().decode(y.audio.slice(0,26)),a.playerId);
  y.close();
  await until(()=>x.lobby.members.some(m=>!m.connected));
  const z=await join(b,'join',code);
  await until(()=>z.game);
  assert.equal(z.game.view.seat,y.game.view.seat);
  console.log('Invite, chat, opt-in voice, seat reconnect passed');
}finally{
  for(const s of sockets)if(s.readyState===1){s.sendMsg({t:'leave'});s.close()}
  await wait(700);
  for(const o of [a,b]){
    const r=await fetch(base+'/api/profile',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:o.playerId,secret:o.secret,remove:true})});
    assert.equal(r.status,200);
  }
}
