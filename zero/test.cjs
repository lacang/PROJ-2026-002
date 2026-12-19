// 对当次构建的 bundle 验证状态转移和排盘金样，Node 宿主只记录绘制指令。
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
let frame,stored='[]',artId
let seed=17
const ctx = {shelf(json){if(!json)return stored;stored=json;return true},entropy:()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed},paint(x,y,c,n,v){
  if(c<0)artId=-1-c
  if(typeof v==='string'){
    assert(!/undefined|null|NaN/.test(v))
    assert(x>=0 && y>=0 && y+n<=170 && x+[...v].reduce((w,k)=>w+(k.charCodeAt(0)<128?Math.ceil(n/2):n),0)<=320,v)
    frame.push(v)
  }else assert(x>=0&&x+n<=320&&y>=0&&y+v<=170)
}}
vm.runInNewContext(fs.readFileSync('build/app.js','utf8'),ctx)
const tick=Date.parse('2026-10-26T14:59Z')
function run(keys,ms=tick){
  for(const key of keys||['']){
    frame=[];artId=-1
    assert.equal(ctx.step(key,ms),false,keys+' '+key)
  }
  return frame.join('|')
}
assert.doesNotMatch(run(''),/一事一占/)
assert.match(run('M'),/一事一占/)
run('994EE')
assert.match(run('S',tick+60000),/甲戌/);run('E')
assert.match(run('0202602301234O'),/无效/)
assert.match(run('E0202610262330O'),/23:30/)
assert.match(run('S'),/空 申酉/);run('E')
assert.match(run('11O'),/录满/)
assert.match(run('777777O'),/乾为天/)
assert.match(run('C'),/静卦/)
assert.match(run('B9O'),/乾为天/)
assert.match(run('C'),/泽天夬/)
assert.match(run('E1678967O'),/火水未济/)
assert.match(run('C'),/风泽中孚/)
assert.match(run('C'),/初至上 678967/)
assert.match(run('E20200002292300O2'),/八字 · 女/)
assert.match(run('Z'),/大运/)
assert.match(run('E'),/23:30/)
assert.match(run('R'),/一事一占/)
assert.match(run('365O'),/请输入 1/)
assert.match(run('BB12O23O'),/雷山小过.*泽风大过.*泽山咸/)
assert.match(run('O64O64O'),/坤为地/)
assert.match(run('E0202622221234O'),/无效/)
assert.match(run('E0202610262400O'),/无效/)
assert.match(run('E0190101010000O21C'),/大运/)
assert.match(run('E0209912312359O22C'),/大运/)
assert.match(run('E'),/设时/)
assert.equal(ctx.step('E',tick),true)
console.log('PASS · 时钟、晚子时、异常输入、六爻、梅花、八字与退出')

// 奇门金样沿用 test/qimen.test.ts，检查 9 宫均可直达。
assert.match(run('0202601050800O4'),/阳遁1局.*冬至.*天蓬.*休门/)
for(let i=1;i<=9;i++)assert.match(run(String(i)),new RegExp(i+'宫'))
assert.match(run('0'),/值使.*2宫.*休门/)
assert.match(run('EE0202610181200O40'),/丙午.*戊戌.*乙丑.*壬午.*申酉/)
assert.match(run('OS'),/已存本机/)
assert.match(run('S'),/已有此盘/)
assert.match(run('ER7O'),/阴遁6局/)
assert.match(run('E7BO'),/尚无/)
assert.equal(stored,'[]')
console.log('PASS · 奇门节气、伏吟、中五寄宫、九宫、跨时回看、删除')

assert.match(run('E0202610261600O51'),/木三局.*武曲 天相/)
assert.match(run('O'),/主星.*武曲 得.*天相 庙.*文昌 陷 化科/)
assert.match(run('O'),/宫干飞化.*太阳.*武曲.*自化/)
for(let i=0;i<12;i++){
  run('C')
  let pages=0
  do{
    pages++
    assert(pages<14)
    run('O')
  }while(!frame.join('|').includes('1 命盘'))
  run('O')
}
assert.match(run('E1'),/命主.*身主/)
assert.match(run('2'),/童限/)
assert.match(run('0202001011200O'),/早于出生/)
assert.match(run('0202801011200OCC'),/流月/)
assert.match(run('EE50200002292300O22C'),/流年.*丙午.*27/)
assert.match(run('S'),/已存本机/)
assert.match(run('EE7O'),/紫微.*女/)
console.log('PASS · 紫微十二宫、星曜、四化、童限、运限改期与出生时间回看')

assert.match(run('E60'),/愚者.*正位/)
for(let i=0;i<78;i++){
  assert.equal(artId,3+i)
  assert.match(run('R'),/逆位/)
  assert.equal(artId,1003+i)
  assert.match(run('O'),/牌面图景/)
  run('ORC')
}
assert.match(run('E2O99O'),/请输入/)
assert.match(run('BB13O'),/牌已落位/)
assert.equal(artId,2)
assert.match(run('EEO'),/正位|逆位/)
assert.match(run('S'),/完整盘面/)
run('EO')
for(const [i,n] of [1,3,3,10,6,5,5,7,12].entries()){
  if(i===0)run('R')
  run(String(i+1)+'O')
  const unique=new Set()
  for(let j=0;j<n;j++){
    assert.match(run('O'),/牌已落位/)
    assert.match(run('O'),/正位/)
    assert(artId>=3&&artId<=80)
    unique.add(artId)
    run('O')
  }
  assert.equal(unique.size,n)
  assert.match(frame.join('|'),/全阵/)
  for(let j=0;j<n;j++)run('C')
  if(n===12){
    const summary=frame.join('|')
    assert.match(run('S'),/已存本机/)
    assert.equal(run('EE7O'),summary)
  }else run('E')
}
console.log('PASS · 78 张图鉴、正逆位、9 牌阵、无重复、翻牌、退出确认、整阵回看')
stored='not json'
assert.match(run('EE7'),/无法读取/)
assert.match(run('E4S'),/未保存/)
assert.equal(stored,'not json')

let payload='',remaining=180,debug=0
ctx.device=(op,data)=>{
  if(op==='wifi'||op==='tail'){payload=data;return 'http://192.168.0.10:50000/sample'}
  if(op==='plain')payload=''
  if(op==='left')return remaining
  if(op==='battery')return 100
  if(op==='watch')return 1
  if(op==='debug')debug=debug?0:600
  if(op==='debug'||op==='debugLeft')return debug
  return 0
}
assert.match(run('Q'),/同一 Wi-Fi/)
assert.match(payload,/时家奇门/)
assert.match(run('R'),/Tailnet/)
remaining=0
assert.match(run(''),/分享已结束/)
assert.match(run('Q'),/离线文字/)
assert.equal(payload,'')
assert.match(run('C'),/2 \/ /)
assert.match(run('EE0200001010000O8'),/2026-10-26/)
assert.match(run('8'),/100%/)
assert.doesNotMatch(run('C'),/换页/)
assert.match(run('C'),/日空/)
assert.match(run('E'),/2000-01-01/)
assert.match(run('9D'),/600 秒/)
assert.match(run('D'),/开启无线调试/)
console.log('PASS · 取盘切换与过期、实时独立时钟、静默切页、设备调试开关')
