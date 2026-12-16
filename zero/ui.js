// 320×170 公共画布与会话状态。基于 device.c 的 paint ABI，画面由掌机和离线预览共用。
export const ink=0x101324,panel=0x242740,jade=0x96e9d4,gold=0xffc791,paper=0xfff9f0,
  dim=0xb6b8d2,lilac=0xc6b2ff,blue=0x99d3ff,rose=0xffadc0
export const accents=[jade,gold,rose,blue,lilac,0xffc891]
export const s={view:'home',now:'',fixed:'',field:'',page:0,error:'',mode:0}
export const text=(x,y,str,color=paper,size=17)=>paint(x,y,color,size,String(str))
export const rect=(x,y,w,h,color)=>paint(x,y,color,w,h)
export const image=(id,x=0,y=0,reverse=false)=>paint(x,y,-1-id-(reverse?100:0),id<2?320:78,id<2?170:134)
export const stamp=t=>new Date(t+28800000).toISOString().replace(/\D/g,'').slice(0,12)
export const pretty=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'  '+d.slice(8,10)+':'+d.slice(10)
export const date=d=>({year:+d.slice(0,4),month:+d.slice(4,6),day:+d.slice(6,8),hour:+d.slice(8,10),minute:+d.slice(10)})
export const go=(view,field='')=>Object.assign(s,{view,field,page:0,error:''})
export const turn=(i,k,n)=>(i+(k==='Z'?-1:1)+n)%n
export const nav=k=>k==='Z'||k==='C'
export const accent=()=>accents[s.mode-1]||lilac
export function tile(x,y,w,h,c=panel){
  rect(x+4,y,w-8,h,c)
  rect(x+2,y+1,2,h-2,c);rect(x+w-4,y+1,2,h-2,c)
  rect(x+1,y+2,1,h-4,c);rect(x+w-2,y+2,1,h-4,c)
  rect(x,y+4,1,h-8,c);rect(x+w-1,y+4,1,h-8,c)
}
export function width(str,n){
  return [...str].reduce((a,c)=>a+(c.charCodeAt(0)<128?Math.ceil(n/2):n),0)
}
export function center(x,y,str,color=paper,size=17){
  text(x-Math.floor(width(str,size)/2),y,str,color,size)
}
export function header(title,tag){
  const w=width(tag,14),color=accent()
  text(9,5,title,color,width(title,17)+w>282?14:17)
  tile(300-w,3,w+14,21,0x302f4d)
  text(307-w,6,tag,paper,14)
}
export function foot(str){
  rect(10,148,300,1,0x32334c)
  center(160,152,s.error||str,s.error?gold:dim,14)
}
export function lines(str,max){
  const rows=[]
  let line=''
  for(const c of str){
    if(width(line+c,14)>max){rows.push(line);line=''}
    line+=c
  }
  if(line)rows.push(line)
  return rows
}
