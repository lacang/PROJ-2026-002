// hecan/intent.js — 一事一占的问意分类
// 职责：用多字短语判定所问领域，禁止单字命中（「他」「情」不再误判感情）。
// 底本：六爻问事域通行口径（《增删卜易·取用章》）+ 本页自建短语表。
// 对外：OMEN_DOMAINS / domainOf / INTENT_KINDS。
// 副作用：无。未命中一律归「其他」，不猜。

export const OMEN_DOMAINS = Object.freeze([
  { id: 'wealth', domain: '财运', house: 2, liuyao: '财运', kind: 'outcome' },
  { id: 'career', domain: '事业', house: 10, liuyao: '事业', kind: 'outcome' },
  { id: 'love', domain: '感情', house: 7, liuyao: '感情', kind: 'outcome' },
  { id: 'health', domain: '疾病', house: 6, liuyao: '疾病', kind: 'outcome' },
  { id: 'travel', domain: '行人', house: 9, liuyao: '行人', kind: 'process' },
  { id: 'lost', domain: '失物', house: 2, liuyao: '失物', kind: 'outcome' },
  { id: 'other', domain: '其他', house: 1, liuyao: '其他', kind: 'mixed' },
]);

/** 长短语优先。单字一律不收。 */
const PHRASES = [
  { domain: '感情', phrases: ['夫妻关系', '夫妻', '感情', '恋爱', '婚姻', '结婚', '分手', '复合', '相亲', '男友', '女友', '男朋友', '女朋友', '对象', '配偶', '情人', '桃花', '表白', '离婚', '求婚'] },
  { domain: '财运', phrases: ['能不能到账', '到账', '财运', '求财', '这笔款', '款项', '工资', '收入', '投资', '生意', '买卖', '赚钱', '亏钱', '回款', '货款', '奖金', '加薪', '理财', '房价', '租金'] },
  { domain: '事业', phrases: ['事业', '工作', '升职', '求职', '跳槽', '面试', '考试', '官职', '职位', '岗位', '项目能不能成', '能不能录取', '录用', '调动', '调岗', '创业'] },
  { domain: '疾病', phrases: ['身体健康', '身体', '生病', '疾病', '看病', '病情', '康复', '手术', '医院', '健康', '失眠', '心情不好', '情绪', '焦虑能不能'] },
  { domain: '行人', phrases: ['出行', '远行', '行人', '出差', '旅行', '能不能回来', '何时归来', '路上', '搬家'] },
  { domain: '失物', phrases: ['失物', '丢失', '丢了', '寻找失物', '东西找不到'] },
];

const PROCESS_HINTS = ['方位', '方向', '怎么走', '过程', '时机未到', '哪边', '往哪'];

function hitDomain(q) {
  let best = null;
  for (const row of PHRASES) {
    for (const p of row.phrases) {
      if (q.includes(p) && (!best || p.length > best.len)) {
        best = { domain: row.domain, len: p.length, phrase: p };
      }
    }
  }
  return best;
}

export function domainByName(name) {
  return OMEN_DOMAINS.find((d) => d.domain === name) || OMEN_DOMAINS.find((d) => d.id === 'other');
}

/**
 * 判定问意。返回领域、所问宫、六爻用神域、主问类型（成败/过程）。
 * 调用方可传入 override 覆盖自动判定。
 */
export function intentLimits(question) {
  const q = String(question || '').trim();
  // 多领域只是提醒，用户必须明确选择主领域，或拆成两个独立问题。
  const domains = PHRASES.filter(row => row.phrases.some(p => q.includes(p))).map(row => row.domain);
  const compound = domains.length > 1;
  const option = /接受|拒绝|不接受|继续还是|或者|还是|二选一|辞职还是|去不去/.test(q);
  return { domains, compound, option, note: option ? '本规则不能区分互斥选项；结果不是接受或拒绝的行动依据。' : compound ? '多个领域命中；只按确认的主领域解读，其余请另起一问。' : '' };
}
export function domainOf(question, override) {
  const limits = intentLimits(question);
  if (override) {
    const hit = OMEN_DOMAINS.find((d) => d.id === override || d.domain === override);
    if (hit) return { ...hit, phrase: '用户指定', auto: false, ...limits };
  }
  const q = String(question || '').trim();
  const hit = hitDomain(q);
  const base = hit ? domainByName(hit.domain) : domainByName('其他');
  const process = PROCESS_HINTS.some((p) => q.includes(p));
  return {
    ...base,
    kind: process ? 'process' : base.kind,
    phrase: hit ? hit.phrase : '',
    auto: true, ...limits,
  };
}
