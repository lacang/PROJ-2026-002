// 实际发布包 + 网页复现码解码器。每项隔离会话，记录文字范围、熵源调用与藏盘。
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const bundle=new vm.Script(fs.readFileSync('build/app.js','utf8'))
const tick=Date.parse('2026-10-26T08:00Z')
function fresh(rows=[]){
  let paintLog,stored=JSON.stringify(rows)
  const host={
    n:0,frames:0,copy:'',
    entropy(){return [0,1,3,7,3,1][host.n++]},
    tossFrame(){host.frames++},
    previewCopy(v){host.copy=v},
    shelf(v){if(!v)return stored;stored=v;return true},
    paint(x,y,c,n,v){
      const text=typeof v==='string'
      const w=text?[...v].reduce((a,ch)=>a+(ch.charCodeAt(0)<128?Math.ceil(n/2):n),0):n
      assert(x>=0&&y>=0&&x+w<=320&&y+(text?n:v)<=170,[x,y,n,v].join(' '))
      if(text){assert(!/undefined|null|NaN|\[object Object\]/.test(v),v);paintLog.push(v)}
    },
    rows(){return JSON.parse(stored)},
    run(keys,ms=tick){
      for(const k of keys||['']){
        paintLog=[]
        assert.equal(host.step(k,ms),false,keys+' '+k)
      }
      return paintLog.join('|')
    }
  }
  bundle.runInNewContext(host)
  host.run('')
  return host
}
async function test(){
  const {decodeCode}=await import('../app/js/sharecode.js')
  for(const seq of ['','C','CC','CCC','CCCC','8','8C','8CC']){
    const ui=fresh()
    const original=ui.run(seq)
    assert.doesNotMatch(original,/换屏|一事一占|隐藏|ESC|Z\/C/)
    assert.match(ui.run('M'),/M 隐藏/)
    assert.match(ui.run('C'),/M 隐藏/)
    assert.equal(ui.run('ZB'),original)
    assert.equal(ui.run('MM'),original)
  }
  console.log('PASS · 8 面默认无菜单，M 或退格显隐，跨页保持，关闭后还原')
  const live=fresh()
  for(const day of ['2024-02-29','2025-07-30','2026-01-04','2026-10-26','2026-12-31']){
    for(let hour=0;hour<24;hour++){
      const ms=Date.parse(day+'T00:00+08:00')+(hour*3600+3599)*1000
      const face=live.run('',ms)
      assert.match(face,/建除.*换卦.*表里.*逆行/)
      assert.match(face,hour%2===0?/0:01/:/60:01/)
      assert.match(live.run('C',ms),/\d{2}–\d{2}/); for(let i=0;i<4;i++)live.run('C',ms)
    }
  }
  console.log('PASS · 闰日、闰月、年末及十二时辰，600 次换屏')
  const a=fresh()
  assert.match(a.run('O1O'),/老阴.*摇第 2 轮/)
  assert.match(a.run('E'),/确定弃卦/)
  a.run('E');a.run('',tick+3600000)
  assert.equal(a.n,1)
  assert.match(a.run('OOOOO',tick+3600000),/六爻已齐/)
  assert.equal(a.rows().length,0)
  a.run('O',tick+3600000)
  assert.equal(a.n,6)
  assert(a.frames>=96&&a.frames<=216)
  assert.deepEqual(a.rows()[0].slice(0,3),[1,'202610261600','678987'])
  a.run('Q')
  const codeOf=h=>decodeCode(h.copy.match(/QT2-[-_a-zA-Z0-9]+/)[0])
  assert.deepEqual(codeOf(a).yaoValues,[6,7,8,9,8,7])
  assert.equal(codeOf(a).source,'coins')
  assert.equal(fresh().run('O1OEO').includes('一 事 一 占'),true)
  console.log('PASS · 逐轮采样、动效帧、暂停、跨时辰、取消、确认')
  for(const [seq,kind] of Object.entries({'O1OOOOOOO':'liuyao','1678967O':'liuyao','10':'liuyao','O2O':'meihua','O3O':'qimen','O4O':'daliuren','O5O':'xiaoliuren','312O23O':''})){
    const h=fresh()
    h.run(seq)
    assert.equal(h.rows().length,1,seq)
    assert.match(h.run('R0'),/详解目录/)
    h.run('CO')
    for(let i=0;i<12;i++)h.run('CZO')
    h.run('Q')
    const text=h.copy
    assert(text.includes('时间口径')&&text.length>420,seq)
    if(kind){
      assert.equal(codeOf(h).kind,kind)
      assert.equal(codeOf(h).tzOffsetMinutes,480)
      assert.match(h.run('0'),/单码/)
    }else assert(!text.includes('QT2-'))
    const back=fresh(h.rows())
    back.run('7OQ')
    assert.equal(back.copy,text,seq)
  }
  console.log('PASS · 五术详解、保存回看、全文一致、网页版 QT2 解码')
  const p=fresh()
  p.run('O9127753EE')
  for(const k of ['','C','C','C','C'])p.run(k)
  p.run('O1'+'678967OQ')
  const code=codeOf(p)
  assert.equal(code.lateZi,'00')
  assert.equal(code.apparentSolarTime,true)
  assert.equal(code.city,'上海')
  assert.equal(p.rows()[0][3].sex,'男')
  const off=fresh()
  off.run('O94E4O')
  assert.equal(off.rows().length,0)
  assert.match(off.run('S'),/已存本机/)
  assert.match(fresh([[1,'202610261600','678967']]).run('7O'),/火水未济/)
  const q=fresh()
  q.run('4')
  for(const name of ['值符','值使','空','马','墓','迫','刑'])assert.match(q.run('B'),new RegExp('筛选 · '+name))
  const u=fresh()
  u.run('O5O')
  for(const n of '123456')assert.match(u.run(n),/本课落/)
  console.log('PASS · 设置、旧藏盘、手动保存、奇门筛选、小六壬六宫')
}
test().catch(e=>{console.error(String(e).slice(0,350),e.stack.split('\n').filter(l=>l.includes(' at ')).slice(-5));process.exitCode=1})
