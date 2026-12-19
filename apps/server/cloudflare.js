import { Table, randomCode } from '../../packages/engine/src/index.ts';

const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type','Cache-Control':'no-store'};
const json = (data,status=200)=>Response.json(data,{status,headers});
const valid = o => /^p-[a-f0-9]{24}$/.test(o?.playerId) && /^[a-f0-9]{48}$/.test(o?.secret);
const hash = async secret => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))),n=>n.toString(16).padStart(2,'0')).join('');
export default {
  fetch(req,env) {
    const path = new URL(req.url).pathname;
    if (req.method==='OPTIONS') return new Response(null,{headers});
    if (path==='/health') return Response.json({ok:true,voice:true},{headers:{...headers,'X-Count-Transport':'edge'}});
    if (path==='/privacy' || path==='/terms') {
      const privacy = path==='/privacy';
      return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>COUNT</title>
      <style>body{margin:3em auto;padding:1em;max-width:40em;font:18px/1.6 system-ui;color:#253324;background:#fff6df}</style>
      <h1>COUNT · ${privacy?'Privacy Policy':'Terms of Use'}</h1>
      ${privacy?'<p>COUNT stores a guest ID, secret, preferences and practice stats on your device. Online play sends guest credentials over TLS. Cloudflare processes connection information, game actions, display names and chat to run matches. We store a hash of your secret, guest ID and statistics until deletion. Names and ordinary chat are held in memory during play. Reported messages and involved IDs are stored for moderation until review and deletion.</p><p>Joining voice enables the microphone. Cloudflare relays audio to other voice participants at your private table. COUNT does not record it. Mute stops transmission. Leave voice to release the microphone. No advertising or sale of personal data.</p><p>To remove server statistics, use Delete online statistics in Settings after leaving your table. Clear app storage to erase local data. For privacy questions or report removal contact the developer via the COUNT store listing.</p>':'<p>Play fairly. No harassment, hate, threats, sexual content, spam, impersonation or sharing private information. Mute players or report abusive chat in the Chat panel. Leave voice at any time. We may suspend access for abuse.</p>'}`,{headers:{'content-type':'text/html;charset=utf-8'}});
    }
    return env.GAME.getByName('count-v1').fetch(req);
  }
};

export class CountGame {
  rooms = new Map();
  constructor(ctx) {
    this.db=ctx.storage.sql;
    this.db.exec('CREATE TABLE IF NOT EXISTS stats(id TEXT PRIMARY KEY, digest TEXT, games INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, rounds INTEGER DEFAULT 0, countCalls INTEGER DEFAULT 0, countSuccess INTEGER DEFAULT 0, bestRound INTEGER)');
    this.db.exec('CREATE TABLE IF NOT EXISTS reports(at INTEGER, reporter TEXT, target TEXT, evidence TEXT)');
  }
  async fetch(req) {
    const path=new URL(req.url).pathname;
    if(path.startsWith('/api/rooms/')){
      const t=this.rooms.get(path.slice(11))?.table;
      return t?json({clients:t.members.length,maxClients:8,locked:!!t.game||t.members.length>=8}):json({},404);
    }
    if(req.method==='POST' && path==='/api/profile'){
      if(Number(req.headers.get('content-length')??9999)>2048)return json({},413);
      const o=await req.json().catch(()=>null);
      if(!valid({playerId:o?.id,secret:o?.secret}))return json({},400);
      const digest=await hash(o.secret);
      if(o.remove){
        if([...this.rooms.values()].some(r=>r.table.members.some(m=>m.id===o.id&&!m.bot))) return json({},409);
        this.db.exec('DELETE FROM stats WHERE id=? AND digest=?',o.id,digest);
        return json({ok:true});
      }
      const [stats]=this.db.exec('SELECT games,wins,rounds,countCalls,countSuccess,bestRound FROM stats WHERE id=? AND digest=?',o.id,digest);
      return stats?json(stats):json({},404);
    }
    if(path!=='/socket'||req.headers.get('Upgrade')?.toLowerCase()!=='websocket') return json({},404);
    const [client,ws]=Object.values(new WebSocketPair());
    ws.binaryType='arraybuffer';
    ws.accept();
    let room,id,busy=false,voice=false,frames=0,start=Date.now(),left=false,closed=false;
    const timeout=setTimeout(()=>{if(!id)ws.close(4001,'Join timed out')},10000);
    const close=()=>{
      if(closed)return;
      closed=true;
      clearTimeout(timeout);
      if(!id || room.peers.get(id)?.ws!==ws)return;
      room.peers.delete(id);
      room.table.dropped(id);
      const expire=()=>{
        if(room.peers.has(id))return;
        room.table.leave(id);
        if(!room.table.members.some(m=>!m.bot)){
          room.table.dispose();
          this.rooms.delete(room.table.code);
        }
      };
      if(left)expire();else setTimeout(expire,60000);
    };
    ws.addEventListener('close',close);
    ws.addEventListener('error',close);
    ws.addEventListener('message',async({data})=>{
      try {
        if(closed||busy)return;
        if(Date.now()-start>=1000){frames=0;start=Date.now()}
        if(++frames>50)return;
        if(typeof data!=='string'){
          if(!voice||!room?.table.game||data.byteLength!==1280)return;
          const packet=new Uint8Array(1306);
          packet.set(new TextEncoder().encode(id));
          packet.set(new Uint8Array(data),26);
          for(const peer of room.peers.values()) if(peer.ws!==ws&&peer.listening()&&peer.ws.readyState===1)peer.ws.send(packet);
          return;
        }
        if(data.length>4096)throw Error();
        const m=JSON.parse(data);
        if(!id){
          const o=m.options;
          if(!valid(o))throw Error();
          busy=true;
          const digest=await hash(o.secret);
          if(closed)return;
          const [existing]=this.db.exec('SELECT digest FROM stats WHERE id=?',o.playerId);
          if(existing&&existing.digest!==digest)throw Error();
          if(m.kind==='quick')room=[...this.rooms.values()].find(r=>r.table.isPublic&&!r.table.game&&r.table.members.length<8);
          if(m.kind==='create'||(m.kind==='quick'&&!room))room=this.create(m.kind==='quick',o);
          else if(!room)room=this.rooms.get(m.code);
          if(!room||room.table.canJoin(o)||room.peers.has(o.playerId)||room.table.members.some(x=>x.id===o.playerId&&x.bot))throw Error();
          this.db.exec('INSERT OR IGNORE INTO stats(id,digest) VALUES (?,?)',o.playerId,digest);
          id=o.playerId;
          room.peers.set(id,{ws,listening:()=>voice});
          room.table.join(o);
          busy=false;
          return;
        }
        if(m.t==='leave'){left=true;close();ws.close(1000);return}
        if(m.t==='voice'){voice=m.value===true&&!room.table.isPublic&&!!room.table.game;return}
        room.table.handle(id,m.t,m);
      }catch{ws.close(4001,'Unable to join or process request')}
    });
    return new Response(null,{status:101,webSocket:client});
  }
  create(isPublic,o){
    let code;
    do {code=randomCode(()=>crypto.getRandomValues(new Uint32Array(1))[0]/2**32)}while(this.rooms.has(code));
    const peers=new Map();
    const table=new Table(code,isPublic,{
      now:Date.now,random:Math.random,
      setTimeout(fn,ms){const timer=setTimeout(fn,ms);return {clear:()=>clearTimeout(timer)}},
      send(id,type,payload){const ws=peers.get(id)?.ws;if(ws?.readyState===1)ws.send(JSON.stringify({type,payload}))},
      onChatReport:r=>this.db.exec('INSERT INTO reports VALUES (?,?,?,?)',Date.now(),r.reporterId,r.reportedId,JSON.stringify(r.message)),
      onRoundEnd:(g,seats,bots)=>{
        const result=g.history.at(-1);
        seats.forEach((id,i)=>{if(!bots.has(id))this.db.exec('UPDATE stats SET rounds=rounds+1,countCalls=countCalls+?,countSuccess=countSuccess+?,bestRound=min(ifnull(bestRound,?),?) WHERE id=?',Number(result.caller===i),Number(result.caller===i&&!result.callerFailed),result.totals[i],result.totals[i],id)});
      },
      onMatchEnd:(g,seats,bots)=>seats.forEach((id,i)=>{if(!bots.has(id))this.db.exec('UPDATE stats SET games=games+1,wins=wins+? WHERE id=?',Number(g.winners.includes(i)),id)})
    },undefined,o.mode,o.rules);
    const room={table,peers};
    this.rooms.set(code,room);
    return room;
  }
}
