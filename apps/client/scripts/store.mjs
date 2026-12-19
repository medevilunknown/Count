import { chromium } from '@playwright/test';
import { mkdir, copyFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const dir = '../../play-store/';
await mkdir(dir, { recursive: true });
for (const f of ['icon-512.png','icon-1024.png'])
  await copyFile('../../packages/art/dist/mobile/'+f, dir+f);
await sharp('../../packages/art/dist/mobile/feature-graphic-1024x500.png').removeAlpha().toFile(dir+'feature-graphic-1024x500.png');
const browser = await chromium.launch({channel:'chrome', args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--mute-audio']});
const url = 'http://127.0.0.1:2599/';
const click = (p,name)=>p.getByRole('button',{name,exact:true}).first().click();
async function shot(p,name){
  await p.evaluate(async()=>{await document.fonts.ready; await Promise.all([...document.images].map(i=>i.decode()))});
  await p.screenshot({path:dir+name+'.png',animations:'disabled'});
}
async function player(name,mouse){
  const p = await browser.newPage({viewport:{width:432,height:768},deviceScaleFactor:2.5,isMobile:true,hasTouch:true});
  p.setDefaultTimeout(6000);
  p.on('pageerror',console.error);
  await p.addInitScript(()=>{
    const start = AudioBufferSourceNode.prototype.start;
    window.framesPlayed = 0;
    AudioBufferSourceNode.prototype.start = function(...args){
      if(this.buffer?.sampleRate===16000 && this.buffer.getChannelData(0).some(x=>Math.abs(x)>.001)) window.framesPlayed++;
      return start.apply(this,args);
    };
  });
  await p.goto(url);
  await click(p,'Profile');
  await p.fill('#name',name);
  await p.getByRole('radio',{name:mouse}).click();
  if(name==='Pip') await shot(p,'04-profile');
  await click(p,'Save');
  return p;
}
try {
  const a=await player('Pip',/Scout/), b=await player('Fern',/Seer/);
  await shot(a,'03-home');
  await click(a,'Play');
  await click(a,'Create table');
  await b.goto(url+'?room='+await a.locator('.code').innerText());
  await click(b,'Ready');
  await click(a,'Ready');
  await click(a,'Start game');
  await a.getByRole('heading',{name:'Your bottom two cards'}).waitFor();
  await shot(a,'01-memory');
  for(const p of [a,b]) await p.getByRole('button',{name:/Got it/}).click();
  for(const p of [a,b]) await click(p,'No jump');
  await Promise.race([a,b].map(p=>p.getByRole('button',{name:'Draw',exact:true}).waitFor()));
  const cur=await a.getByRole('button',{name:'Draw',exact:true}).isVisible()?a:b;
  await click(cur,'Draw');
  await cur.getByText('You drew').waitFor();
  await shot(cur,'02-draw');
  for(const p of [a,b]){
    await click(p,'Chat and reactions');
    await click(p,'Join voice chat');
    await p.locator('.chat .voice').getByText(/Mic live/).waitFor();
  }
  await b.fill('#chat-input','Think you remember all four?');
  await click(b,'Send');
  await a.locator('.chat__bubble').waitFor();
  await a.fill('#chat-input','Just the two that matter!');
  await click(a,'Send');
  await a.locator('.chat__bubble').nth(1).waitFor();
  await shot(a,'05-chat');
  for(const p of [a,b]) await p.waitForFunction(()=>window.framesPlayed>3);
  await a.locator('.chat .voice button').first().click();
  await b.evaluate(()=>new Promise(resolve=>setTimeout(resolve,350)));
  const n=await b.evaluate(()=>window.framesPlayed);
  await a.evaluate(()=>new Promise(resolve=>setTimeout(resolve,400)));
  assert.equal(await b.evaluate(()=>window.framesPlayed),n);
  await a.locator('.chat .voice button').first().click();
  await b.waitForFunction(n=>window.framesPlayed>n,n);
  for (const p of [a,b]) await p.locator('.chat .voice button').last().click();
  console.log('Two-way audio, mute, unmute and leave passed');
} finally { await browser.close(); }
