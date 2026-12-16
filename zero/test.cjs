// 对当次构建的 bundle 验证状态转移和排盘金样，Node 宿主只记录绘制指令。
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
let frame
const ctx = {paint(x,y,c,n,v){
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
    frame=[]
    assert.equal(ctx.step(key,ms),false,keys+' '+key)
  }
  return frame.join('|')
}
assert.match(run(''),/22:59/)
assert.match(run('',tick+60000),/甲戌/)
assert.match(run('0202602301234O'),/无效/)
assert.match(run('E0202610262330O'),/空 申酉/)
assert.match(run('1O'),/录满/)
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
assert.match(run('R'),/22:59/)
assert.match(run('365O'),/请输入 1/)
assert.match(run('BB12O23O'),/雷山小过.*泽风大过.*泽山咸/)
assert.match(run('O64O64O'),/坤为地/)
assert.match(run('E0202622221234O'),/无效/)
assert.match(run('E0202610262400O'),/无效/)
assert.match(run('E0190101010000O21C'),/大运/)
assert.match(run('E0209912312359O22C'),/大运/)
assert.match(run('E'),/手动/)
assert.equal(ctx.step('E',tick),true)
console.log('PASS · 时钟、晚子时、异常输入、六爻、梅花、八字与退出')
