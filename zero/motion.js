// 单位为 m/s²、rad/s、毫秒。先静置校准，去掉随姿势慢变的重力分量。
// 连续往返两次换向才蓄势，收手后投出。持续摇动只算一轮。
export function detector(){
  let g,last,axis,first,turn,quiet=0,count=0,power=0,twist=0,lateral=0
  return (t,...data)=>{
    const a=data.slice(0,3),w=data.slice(3)
    if(!g||t-last>180||t<=last){
      g=a;last=t;count=quiet=power=twist=lateral=0
      return
    }
    const dt=t-last
    last=t
    const v=a.map((x,i)=>x-g[i])
    g=g.map((x,i)=>x+v[i]*dt/(160+dt))
    const force=Math.hypot(...v),speed=Math.hypot(...w)
    const still=force<1.6&&speed<.72
    quiet=still?quiet+dt:0
    if(!count&&quiet>=200)count=-1
    if(count>0&&count<3&&(t-first>950||t-turn>440)){
      count=power=twist=lateral=0
    }
    if(count&&force>3.2){
      if(count===-1){
        first=turn=t;count=1;axis=v.map(x=>x/force)
      }else if(t-turn>=55&&v.reduce((sum,x,i)=>sum+x*axis[i],0)<-2.6){
        axis=axis.map(x=>-x);turn=t;count++
      }
      power=Math.min(1.6,Math.max(power,force/12+speed*.09))
      if(Math.abs(w[2]+w[0]*.5)>Math.abs(twist))twist=w[2]+w[0]*.5
      if(Math.abs(v[0])>Math.abs(lateral))lateral=v[0]
    }
    if(count>=3&&quiet>=135){
      const release={power,twist,lateral}
      count=quiet=power=twist=lateral=0
      return {release}
    }
    return {x:g[0],y:g[1],vx:v[0],vy:v[1],turn:w[2],spin:w[0]+w[1],armed:count>=3,dt}
  }
}
const clamp=(x,r)=>Math.min(r,Math.max(-r,x))
export function tray(){
  return [0,1,2].map(i=>({x:40+65*i,y:77,z:0,angle:i===1?Math.PI:0,yaw:(i-1)*.12,vx:0,vy:0}))
}
export function lean(coins,sample){
  const t=Math.min(.045,sample.dt/1000)
  coins.forEach((p,i)=>{
    const k=i-1
    p.vx+=(190*(105+65*k-p.x)-24*p.vx-100*sample.vx-92*sample.x-60*sample.turn)*t
    p.vy+=(170*(77-p.y)-22*p.vy+100*sample.vy+92*sample.y+140*k*sample.turn)*t
    p.x=105+65*k+clamp(p.x+p.vx*t-105-65*k,8)
    p.y=77+clamp(p.y+p.vy*t-77,12)
    p.yaw+=(clamp(-sample.turn*.27-sample.x*.037,.95)+k*.12-p.yaw)*t*11
    const rest=Math.round(p.angle/Math.PI)*Math.PI
    p.angle+=t*14*(rest+clamp(sample.spin*.23+sample.vy*.07,.95)-p.angle)
  })
  collide(coins)
}
// 等质量钱币在盘内的接触冲量。高度错开时允许投影交叠。
function collide(coins){
  let impact=0
  for(let i=0;i<2;i++){
    const a=coins[i],b=coins[i+1],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
    if(d>=58||d<1||Math.abs(a.z-b.z)>9)continue
    const nx=dx/d,ny=dy/d,j=Math.max(0,((a.vx-b.vx)*nx+(a.vy-b.vy)*ny)*.78)
    impact=Math.max(impact,j)
    for(const p of [a,b]){
      const sign=p===a?-1:1
      p.x+=sign*nx*(58-d)/2;p.y+=sign*ny*(58-d)/2
      p.vx+=sign*nx*j;p.vy+=sign*ny*j
    }
  }
  return impact
}
export function flight(coins,word,{power,twist,lateral},frame){
  const dt=1/120,gravity=1260
  for(const [i,p] of coins.entries()){
    const u=((word>>>(3+8*i))&255)/255
    const sign=twist<0?-1:1
    p.vz=170+power*79+u*45+i*14
    p.vx=clamp(-lateral*4,60)+(u-.5)*108+(1-i)*32
    p.vy=(u-.5)*76
    p.spin=sign*(10+power*6+u*7)
    p.w=clamp(twist,4)*.86+(u-.5)*4
    // 额外的半周角冲量等概率取两值。与原有正背无关，碰撞、阻尼对两面完全对称。
    const ticks=Math.ceil(2*p.vz/(gravity*dt)-1e-8)
    const face=(word>>i)&1
    // 按键路径保留历史回放的低三位约定。体感路径直接叠加随机半周，由落地姿态判面。
    const wouldBack=Math.cos(p.angle+p.spin*ticks*dt)<0
    if(lateral!==null?face:wouldBack!==!!face)p.spin+=sign*Math.PI/(ticks*dt)
    p.hit=false
  }
  let sound=0
  for(let j=1;j<=144;j++){
    for(const [i,p] of coins.entries()){
      p.z+=(p.vz-gravity*dt/2)*dt;p.vz-=gravity*dt
      p.angle+=p.spin*dt;p.yaw+=p.w*dt
      p.x+=p.vx*dt;p.y+=p.vy*dt
      if(p.z<=0){
        if(p.vz<-35)sound=Math.max(sound,-p.vz)
        p.z=0;p.vz=p.vz<-35?-p.vz*.32:0
        if(!p.hit){p.hit=true;p.rest=Math.round(p.angle/Math.PI)*Math.PI;p.spin*=.09}
      }
      if(p.hit){
        p.spin+=((p.rest-p.angle)*790-40*p.spin)*dt
        p.w*=.92;p.vx*=.84;p.vy*=.84
      }
      if(p.x<31||p.x>180){p.x=Math.max(31,Math.min(180,p.x));p.vx*=-.6}
      if(p.y<68||p.y>87){p.y=Math.max(68,Math.min(87,p.y));p.vy*=-.55}
    }
    sound=Math.max(sound,collide(coins))
    if(j%4===0){
      frame(sound);sound=0
      if(coins.every(p=>p.hit&&p.z===0&&Math.abs(p.spin)<.18&&Math.abs(p.rest-p.angle)<.014))break
    }
  }
  for(const p of coins){p.angle=p.rest;p.vx=p.vy=0}
  return coins.map(p=>Number(Math.cos(p.angle)<0))
}
