"""从 v136 视图构建无 DOM 的排盘入口，复用原算法、取用与古法原文。"""
import re
from pathlib import Path
web=Path('../app/js')
out=Path('build')
def source(name):
    return (web/(name+'.js')).read_text()
def grab(code,start,end):
    return code[code.index(start):code.index(end,code.index(start))]
def clean(code):
    return re.sub(r'^import .*$', '',code,flags=re.M)
for name,fn,extras in [('daliuren','daLiuRen','TI_DUAN, JIANG_MEAN, SS_MEAN, verdict, readPan'),
                       ('xiaoliuren','xiaoLiuRen','GONG, SHEN_MEAN, WX_MEAN, verdictXl, readPath')]:
    js=source(name+'view')
    core=clean(js[:js.index('function __render')])
    copy=grab(js,'function fmt(d)', 'export function '+fn+'Code')
    # 输出与图形共用同一次起课，避免第二次计算天象。
    copy,n=re.subn(r'const ([pr]) = (?:qiKe|xiaoLiuRenPan)\(at, geo\);',r'const \1 = geo;',copy)
    assert n==1
    adapter="""import {resolvePaipanTime} from '../basis.js'
import {timeBasis} from '../../app/js/timebasis.js'
import {sky as shouyeTianxiang} from '../basis.js'
const cfg={trueSolarTime:false}, BIRTH=null
const T=word=>word
const panTimeArgs=(at,geo)=>({...geo,year:at.getFullYear(),month:at.getMonth()+1,day:at.getDate(),hour:at.getHours(),minute:at.getMinutes()})
"""
    (out/(name+'.js')).write_text(adapter+core+copy+'\nexport {'+extras+'}\n')
v=clean(source('verdict').split('export function renderVerdict')[0])
# v136 有一条完全相同的出处映射重复，构建时只保留末条。
dup="  '《卜筮正宗·求名章》':'qiuming',"
if v.count(dup)==2:v=v.replace(dup,'',1)
(out/'najia.js').write_text("""import {analyzeNajia} from '../../liuyao-core/src/najiaAnalysis.ts'
import {getReadingDomain} from '../../liuyao-core/src/annotations/reading.ts'
"""+v)
