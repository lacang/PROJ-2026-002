// 重放生产脚本的传感器入口，既测意外触发，也测连续六爻和实际可见的落面。
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
let faces=[],rolls=0,t=0,rows=[],impacts=0
const ui={imuReady:true,entropy:()=>0x125af800+rolls++,paint(){},
  disc(x,y,r,c){if(r===-1)return;assert(x-r>=0&&x+r<215&&y-r>=0&&y+r<141);faces.push(c<0?1:0)},
  tossFrame(hit){if(hit>35)impacts++},
  shelf(v){if(!v)return JSON.stringify(rows);rows=JSON.parse(v);return true}}
vm.runInNewContext(fs.readFileSync('build/app.js','utf8'),ui)
const values=[]
function key(k){
  faces=[]
  assert.equal(ui.step(k,1793001600000+t),false)
}
function sample(x=0,gyro=0){
  t+=15
  const action=ui.sense(t,x,0,9.81,gyro,0,gyro/2)
  if(action===2){
    key('O')
    values.push(6+faces.slice(-3).reduce((a,b)=>a+b,0))
  }
}
function idle(){for(let i=0;i<55;i++)sample()}
function shake(n){for(let i=0;i<n;i++)sample(8*Math.sin(i*.4),2*Math.cos(i*.4))}
key('');key('O');key('1')
if(process.argv[2]){
  for(const row of JSON.parse(fs.readFileSync(process.argv[2]))){
    t=row[0]
    assert.notEqual(ui.sense(...row),2)
  }
}
idle();sample(15);idle()
for(let i=0;i<80;i++)sample(i/16,.08)
idle()
assert.equal(rolls,0)
shake(170)
assert.equal(rolls,0)
idle();idle()
assert.equal(rolls,1)
key('E');shake(48);idle()
assert.equal(rolls,1)
key('E')
for(let i=2;i<=6;i++){
  idle();shake(48);idle()
  assert.equal(rolls,i)
}
assert.equal(ui.wantMotion,false)
shake(60);idle()
assert.equal(rolls,6)
assert.equal(rows.length,0)
key('O')
assert.equal(rows[0][2],values.join(''))
assert(impacts>=6)
console.log('PASS · 静置、磕碰、慢倾、连续摇、收手、暂停、六轮封顶、碰撞和落面入盘')
