// 由内核导出图集顺序，杜绝牌面索引与牌名错位。构建时运行，写入 build。
import {RWS_DECK} from '../liuyao-core/src/cards/rws/deck.ts'
import {writeFileSync} from 'node:fs'
writeFileSync('build/cards.json',JSON.stringify(RWS_DECK.cards.map(c=>c.image)))
