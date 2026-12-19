// 320×170 公共画布与会话状态。基于 device.c 的 paint ABI，画面由掌机和离线预览共用。
export const ink=0x0c0e11,panel=0x1c1e23,jade=0x8dd8bd,gold=0xeac188,paper=0xf4f3f1,
  dim=0xa2a6b1,lilac=0xc4c4cd,blue=0x9eb9d3,rose=0xef7557
export const accents=[gold,gold,gold,gold,gold,gold,gold,gold]
export const s={view:'home',now:'',fixed:'',field:'',page:0,error:'',mode:0}
export const text=(x,y,str,color=paper,size=17)=>paint(x,y,color,size,String(str))
export const rect=(x,y,w,h,color)=>paint(x,y,color,w,h)
export const image=(id,x=0,y=0,reverse=false)=>paint(x,y,-1-id-(reverse?1000:0),id<2?320:78,id<2?170:134)
export const stamp=t=>new Date(t+28800000).toISOString().replace(/\D/g,'').slice(0,12)
export const pretty=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'  '+d.slice(8,10)+':'+d.slice(10)
export const date=d=>({year:+d.slice(0,4),month:+d.slice(4,6),day:+d.slice(6,8),hour:+d.slice(8,10),minute:+d.slice(10)})
export const go=(view,field='')=>Object.assign(s,{view,field,page:view==='hall'&&s.fromHall?s.art:0,error:''})
export const turn=(i,k,n)=>(i+(k==='Z'?-1:1)+n)%n
export const nav=k=>k==='Z'||k==='C'
export const accent=()=>accents[s.mode-1]||lilac
// 高字节指定圆角半径。两种宿主只在角部做 4×4 覆盖采样。
export function tile(x,y,w,h,c=panel){
  const r=Math.min(10,Math.floor(Math.min(w,h)/2))
  paint(x,y,c+(r<<24),w,h)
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
  text(307-w,7,tag,dim,14)
}
export function foot(str){
  rect(10,148,300,1,0x25262a)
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
