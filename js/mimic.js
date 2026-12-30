/* 越传越歪里甲和乙怎么接手：看画写字（see），看字拼画（sketch）。
   只收到上一手的画或字，不知道起头的词，也不知道更早传过什么。同样的画或字，同一个机器每次做法都一样，所以理由不用存，摊开看时重算就行。
   甲性子急：看画只瞄最大的三件，敢猜敢添话，画也挑省事的画。乙一板一眼：从头看到尾，看不准就照直数图形，画得也全。
   返回的 text 不超过 10 个字，pieces 不超过 6 件，正好合 tale.js 的规矩。why 是摊开看时给人看的理由，要说真话。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, S = QH.shapes || require('./shapes.js'), W = QH.words || require('./words.js'), A = QH.ai || require('./ai.js'), L = QH.looks || require('./looks.js');
  const CAP = 6, LEN = 10, NAMES = ['甲', '乙'];
  const SURE = 0.62, VAGUE = 0.42; // 过了 SURE 才直说是什么；不到 VAGUE 算没看懂

  /* ---- 会画也会认的东西：题库 120 个词，外加题库里没有但常说到的几样 ---- */
  const MORE = {
    小人: ['C 3 1.2 1.5; L 3 3 2 90; L 3 2.6 2.5; L 2.5 4.7 1.5 135; L 3.5 4.7 1.5 45', 'C 3 1.2 1.5; T 3 3.2 2.5; L 2.5 5 1.5 90; L 3.5 5 1.5 90', 'C 3 1.5 2; R 3 3.9 2.5 90'],
    笑脸: ['C 3 3 4.5; C 2 2.3 1; C 4 2.3 1; A 3 4.1 2 180'],
    哭脸: ['C 3 3 4.5; C 2 2.3 1; C 4 2.3 1; A 3 4.1 2'],
    小狗: ['C 3 3 3.5; C 1 2.8 1.5; C 5 2.8 1.5; C 3 3.8 1', 'R 3 3 3.5; C 5 1.8 2; L 1.9 4.8 1.5 90; L 4.1 4.8 1.5 90; L .9 1.6 1.5 45'],
    鸡蛋: ['C 3 3 3.5'],
    小鸟: ['A 1.8 3 2.5; A 4.2 3 2.5', 'C 2.8 3.4 2.5; C 4.3 2 1.5; T 5.4 2 1 90; L 2.8 5.1 1 90'],
    机器人: ['R 3 3.8 3.5; R 3 1.8 2; L 3 .8 1 90; L 2.2 5.4 1 90; L 3.8 5.4 1 90'],
    爱心: ['A 2 2 2; A 4 2 2; T 3 4 4 180'],
    箭头: ['L 3 3 4; L 4.5 2.5 1.5 45; L 4.5 3.5 1.5 135']
  };
  const KEYS = { R: 'rect', T: 'tri', C: 'circle', L: 'line', A: 'arc' };
  const parse = t => A.toPieces(t.split(';').map(s => { const [k, x, y, size, rot] = s.trim().split(/\s+/); return [KEYS[k], +x, +y, +size, +rot || 0]; }));
  let shelf = null;
  /* 名字 → 几套画法。简笔的在前，件数少的好拼到一起。 */
  function things() {
    if (!shelf) { shelf = new Map(Object.entries(MORE).map(([n, l]) => [n, l.map(parse)])); for (const g of W.GROUPS) g.words.forEach((w, i) => shelf.set(w.name, [...L.of(g.name)[i], ...w.protos.map(A.toPieces)])); }
    return shelf;
  }

  /* ---- 字面意思：写到左边的字，就想到右边的东西，最多两样。只管看得见的字，不懂整句话 ---- */
  const HINTS = `加班=电脑 月亮,摸鱼=小鱼,失眠=小床 月亮,堵车=汽车 公交车,减肥=哑铃,迟到=闹钟,社恐=小人 帐篷,断网=电脑 剪刀,相亲=小花 小人,搬家=房子 汽车,健身=哑铃,工资=红包,外卖=自行车,手机=手机,香蕉皮=香蕉,起床=小床 太阳,拖延=乌龟 闹钟,周一=闹钟,早上=太阳,早安=太阳,早晨=太阳,电量=手机 闪电,没电=闪电,排长队=小人 小人,排队=小人 小人,头发=剪刀,吃撑=米饭 米饭,噩梦=小床 闪电,喷嚏=小人 白云,一见钟情=爱心 闪电,分手=爱心 剪刀,失恋=爱心 闪电,吹牛=气球,黑锅=小人 平底锅,白眼=眼镜,坑里=铲子 小人,大奖=奖杯,外星人=飞碟,杯子=茶杯,点名=小人 旗子,老师=小人 书本,落汤鸡=雨伞 鸭子,晕船=帆船,拔牙=笑脸 剪刀,怕黑=小人 月亮,公交=公交车,遛狗=小人 小狗,停水=水壶,洗澡=水壶,睡过站=公交车 小床,夜宵=热狗 月亮,太阳=太阳,热到=太阳,很热=太阳,好热=太阳,脑子进水=小人 水壶,心碎=爱心 闪电,心都碎=爱心 闪电,三明治=汉堡,金字塔=大山,筷子=叉子,蜡烛=蛋糕,电梯=梯子,怪兽=章鱼,狮子=小猫,老虎=小猫,垃圾桶=小鼓,土豆=鸡蛋,机器人=机器人,雪人=雪人,小丑=笑脸,笑脸=笑脸,哭脸=哭脸,笑=笑脸,开心=笑脸,高兴=笑脸,快乐=笑脸,哭=哭脸,难过=哭脸,伤心=哭脸,
    睡觉=小床 月亮,上班=电脑,开会=小人 小人,上学=书本,学习=书本 台灯,作业=书本 铅笔,考试=铅笔 书本,看书=书本,画画=铅笔,唱歌=吉他,音乐=吉他,跑步=小人,生日=蛋糕,结婚=爱心 小人,恋爱=爱心,约会=爱心 小花,旅行=飞机 帐篷,旅游=飞机 帐篷,露营=帐篷,过年=鞭炮 灯笼,购物=裙子 红包,拍照=相机,做饭=平底锅,吃饭=米饭,喝水=茶杯,打架=小人 小人,下雨=雨伞,下雪=雪人,打雷=闪电,刮风=风车,着火=闪电,爬山=大山 小人,游泳=救生圈,钓鱼=小鱼,地铁=公交车,火车=公交车,出租车=汽车,卡车=汽车,摩托=自行车,单车=自行车,轿车=汽车,直升机=飞机,小船=帆船,快艇=轮船,城堡=高楼,学校=高楼,公司=高楼,医院=高楼,森林=大树 大树,草原=小花,沙滩=贝壳,大海=鲸鱼,海边=椰子树,石头=鸡蛋,足球=救生圈,篮球=救生圈,戒指=救生圈,甜甜圈=救生圈,轮胎=救生圈,轮子=救生圈,圆圈=救生圈,纸箱=礼物,箱子=礼物,盒子=礼物,冰箱=高楼,窗户=电视,沙发=小床,桌子=椅子,镜子=放大镜,扇子=贝壳,话筒=冰淇淋,羽毛球=冰淇淋,啤酒=茶杯,咖啡=茶杯,奶茶=茶杯,饮料=茶杯,面包=汉堡,饺子=贝壳,橘子=苹果,橙子=苹果,桃子=苹果,梨=灯泡,草莓=胡萝卜,面条=米饭,鸡腿=冰淇淋,烤串=糖葫芦,棒棒糖=糖果,山楂=糖葫芦,萝卜=胡萝卜,公主=皇冠,国王=皇冠,女孩=裙子 小人,男孩=裤子 小人,宝宝=笑脸,魔法=星星 帽子,圣诞=圣诞树,飞船=飞碟,宇宙=星星 飞碟,地球=西瓜,鲨鱼=小鱼,金鱼=小鱼,小鸡=鸭子,公鸡=鸭子,天鹅=鸭子,老鼠=小猫,熊猫=小狗,恐龙=长颈鹿,蚂蚁=毛毛虫,蜜蜂=蝴蝶,苍蝇=蝴蝶,鬼=章鱼,幽灵=章鱼,箭头=箭头,方向=箭头,迷路=箭头,
    猫=小猫,狗=小狗,熊=小狗,猪=小狗,牛=小狗,羊=小狗,马=长颈鹿,鹿=长颈鹿,兔=兔子,象=大象,龟=乌龟,蛇=毛毛虫,虫=毛毛虫,蟹=螃蟹,虾=螃蟹,鸟=小鸟,鸡=鸭子,鸭=鸭子,鱼=小鱼,蛋=鸡蛋,花=小花,树=大树,草=小花,山=大山,桥=大桥,楼=高楼,塔=灯塔,船=帆船,车=汽车,房=房子,屋=房子,家=房子,门=房子,床=小床,椅=椅子,灯=台灯,钟=闹钟,书=书本,笔=铅笔,信=信封,眼=眼镜,脸=笑脸,头=笑脸,人=小人,帽=帽子,裙=裙子,裤=裤子,衣=上衣,鞋=靴子,靴=靴子,伞=雨伞,雨=雨伞,雪=雪人,风=风车,云=白云,月=月亮,夜=月亮,晚=月亮,日=太阳,星=星星,电=闪电,火=灯笼,水=水壶,杯=茶杯,茶=茶杯,酒=茶杯,锅=平底锅,刀=菜刀,叉=叉子,饭=米饭,饼=月饼,糖=糖果,糕=蛋糕,瓜=西瓜,果=苹果,球=气球,琴=吉他,鼓=小鼓,旗=旗子,钱=红包,礼=礼物,钥=钥匙,梯=梯子,锤=锤子,锯=锯子,铲=铲子,尺=尺子,爱=爱心,心=爱心,飞=飞机,网=蜘蛛,怒=闪电,累=小床,困=小床,睡=小床`;
  let dict = null;
  function hints() {
    if (!dict) { dict = new Map(HINTS.split(',').map(s => { const [k, v] = s.trim().split('='); return [k, v.split(' ')]; })); for (const n of things().keys()) dict.set(n, [n]); }
    return dict;
  }
  /* 这些字不当东西看，只管把画摆成什么样。 */
  const POSES = [
    ['flip', '倒过来画', /倒立|倒过来|翻过来|翻车|头朝下/], ['lean', '画歪了', /瞌睡|歪|醉|晕|摔|斜|滑倒|跳舞/], ['lie', '放倒了画', /躺|趴|倒下|倒了/],
    ['fat', '外面套了个大圆', /胖成球|圆滚滚|胖|鼓鼓/],
    ['fly', '画小了，挪到高处', /会飞|飞起来|飞走|飘|升空|逃跑/], ['tiny', '画小了', /迷你|很小|好小|小小|减肥|害羞|缩/]
  ];
  const COUNT = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 }, SHAPE = { 圆圈: 'circle', 圆: 'circle', 线: 'line', 三角: 'tri', 矩形: 'rect', 方块: 'rect', 弧: 'arc' };
  const hash = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h; };

  /* ---- 摆弄一堆图元 ---- */
  const box = ps => { const b = ps.map(S.bbox); return { x0: Math.min(...b.map(r => r.x0)), x1: Math.max(...b.map(r => r.x1)), y0: Math.min(...b.map(r => r.y0)), y1: Math.max(...b.map(r => r.y1)) }; };
  const snap = v => Math.min(S.MAX_SIZE, Math.max(S.MIN_SIZE, Math.round(v * 2) / 2));
  /* 整体转一转、缩一缩，中心挪到 (x, y)，再收回画板里。坐标取二十分之一格，存进链接再读回来还是原样。 */
  function place(ps, { rot = 0, k = 1, x = 3, y = 3 } = {}) {
    const b = box(ps), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), at = v => Math.round(Math.min(S.GRID, Math.max(0, v)) * 20) / 20;
    return ps.map(p => { const u = (p.x - cx) * k, v = (p.y - cy) * k; return S.clamp({ ...p, x: at(x + u * c - v * s), y: at(y + u * s + v * c), size: snap(p.size * k), rot: p.shape === 'circle' ? 0 : (p.rot + rot) % 360 }); });
  }
  const number = ps => ps.map((p, i) => ({ id: i + 1, shape: p.shape, x: p.x, y: p.y, size: p.size, rot: p.rot }));

  /* ---- 看字拼画 ---- */
  /* 从左到右认字，长的先认，认过的不再认。返回 [写的字, 想到的东西们]。 */
  function readWords(text) {
    const d = hints(), out = [], cs = [...text];
    for (let i = 0; i < cs.length;) { let n = Math.min(5, cs.length - i); while (n && !d.has(cs.slice(i, i + n).join(''))) n--; if (n) { const k = cs.slice(i, i + n).join(''); out.push([k, d.get(k)]); } i += n || 1; }
    return out;
  }
  function sketch(text, who) {
    const h = hash(NAMES[who] + '画' + text);
    const list = [...text.matchAll(/([一两二三四五六])[个条块道根只]?(圆圈|圆|线|三角|矩形|方块|弧)/g)].flatMap(m => Array(COUNT[m[1]]).fill(SHAPE[m[2]])).slice(0, CAP);
    if (list.length) { // 照直数的，就照直摆
      const cols = list.length > 4 ? 3 : Math.min(2, list.length), rows = Math.ceil(list.length / cols), size = cols === 3 ? 1.5 : cols === 2 ? 2 : 4;
      return { pieces: number(list.map((shape, i) => S.clamp({ shape, x: 3 + (i % cols - (cols - 1) / 2) * 2, y: 3 + (Math.floor(i / cols) - (rows - 1) / 2) * 2.5, size, rot: 0 }))), why: '一件一件照着字数摆' };
    }
    const poses = POSES.filter(p => p[2].test(text)), rest = poses.reduce((t, p) => t.replace(p[2], ' '), text), own = readWords(text), cut = readWords(rest);
    // 动作字拿掉后还有别的东西可画，就别把“瞌睡”再当成床；整句只有它，才按原样认
    const words = cut.length ? cut : own, exact = words.filter(([k, v]) => v.length === 1 && v[0] === k), chosen = exact.length ? [...exact, ...words.filter(w => !exact.includes(w))] : words;
    const seen = []; for (const [k, v] of chosen) for (const name of v) if (seen.length < 2 && (!seen.some(s => s.name === name) || v.length === 2 && v[0] === v[1])) seen.push({ name, from: k });
    const lost = !seen.length; if (lost) seen.push({ name: '小人', from: '' });
    const pick = (name, cap) => { const all = things().get(name), ok = all.filter(p => p.length <= cap), few = Math.min(...ok.map(p => p.length)), fit = ok.filter(p => who || p.length === few); return fit.length ? fit[h % fit.length] : all.reduce((a, b) => b.length < a.length ? b : a).slice(0, cap); };
    const hasty = !who && seen.length === 2 && seen[0].name !== seen[1].name && h % 3 === 0 ? seen.pop().name : ''; // 甲有时画完头一样就交了
    const pose = poses.length && (seen.length === 1 || !['fat', 'tiny'].includes(poses[0][0])) ? poses[0][0] : '', turn = { flip: 180, lean: 45, lie: 90 }[pose] || 0;
    let pieces;
    if (seen.length === 2) pieces = seen.flatMap((s, i) => place(pick(s.name, 3), { k: 0.55, x: i ? 4.5 : 1.5, y: pose === 'fly' ? 1.7 : 3, rot: i ? 0 : turn }));
    else if (pose === 'fat') pieces = [S.clamp({ shape: 'circle', x: 3, y: 3, size: 5, rot: 0 }), ...place(pick(seen[0].name, CAP - 1), { k: 0.6 })];
    else pieces = place(pick(seen[0].name, CAP), { rot: turn, k: pose === 'fly' || pose === 'tiny' ? 0.5 : turn % 90 ? 0.75 : 1, y: pose === 'fly' ? 1.5 : 3 });
    const from = [...new Set(seen.map(s => s.from))], made = seen.length === 2 && seen[0].name === seen[1].name ? `两个${seen[0].name}` : seen.map(s => s.name).join('和'), same = seen.every(s => s.from === s.name);
    const base = lost ? '没有一个字会画，只好画个小人' : same ? `认得${from.map(k => `“${k}”`).join('和')}，照着画` : `看到${from.map(k => `“${k}”`).join('和')}，画了${made}`;
    return { pieces: number(pieces), why: base + (hasty ? `，性子急，${hasty}就没画` : '') + (pose ? `；还看到“${text.match(poses[0][2])[0]}”，所以${turn && seen.length === 2 ? seen[0].name : ''}${poses[0][1]}` : '') };
  }

  /* ---- 看画写字 ---- */
  const pool = () => { if (!pool.list) pool.list = [...things()].map(([name, l]) => [name, l.map(A.features)]); return pool.list; };
  /* 每样东西按最像的画法打分，从高到低。near 给了就只比件数差不多的，省时间。 */
  function rank(ps, near = 9) { const f = A.features(ps); return pool().map(([name, l], i) => ({ name, i, score: Math.max(0, ...l.map(g => Math.abs(g.length - f.length) > near ? 0 : A.compare(f, g).score)) })).sort((a, b) => b.score - a.score || a.i - b.i); }
  const percent = s => (Math.floor(s * 1000) / 10).toFixed(1) + '%';
  /* 左右分成两堆，中间空着。分不开返回 null。 */
  function halves(ps) {
    const s = ps.map(p => ({ p, b: S.bbox(p) })).sort((a, b) => a.b.x0 - b.b.x0); let edge = -1;
    for (let i = 0; i < s.length - 1; i++) { edge = Math.max(edge, s[i].b.x1); if (s[i + 1].b.x0 > edge + 0.1) { const l = s.slice(0, i + 1).map(x => x.p), r = s.slice(i + 1).map(x => x.p); if (l.length > 1 && r.length > 1) return [l, r]; } }
    return null;
  }
  const UNIT = { circle: '个圆', line: '条线', tri: '个三角', rect: '个方块', arc: '条弧' }, NUM = ['', '一', '两', '三', '四', '五', '六', '七', '八'];
  const fits = t => [...t].length <= LEN;
  /* 图上确有其事的样子，甲爱拿来添话。 */
  function traits(ps) {
    const b = box(ps), w = b.x1 - b.x0, h = b.y1 - b.y0, n = id => ps.filter(p => p.shape === id).length, half = ps.length / 2, out = [];
    if (n('circle') > half) out.push(['圆滚滚的', '圆比别的都多']); if (n('line') > half) out.push(['带刺的', '线比别的都多']); if (n('tri') >= half) out.push(['尖尖的', '三角不少']); if (n('rect') > half) out.push(['方方的', '方块比别的都多']);
    if (h > w * 1.5) out.push(['瘦高的', '又高又窄']); if (w > h * 1.5) out.push(['扁扁的', '又宽又矮']);
    return out;
  }
  function see(ps, who) {
    const h = hash(NAMES[who] + '看' + ps.map(p => [p.shape, p.x, p.y, p.size, p.rot]).join('|')), out = (text, why) => ({ text, why }), eager = who === 0;
    const two = halves(ps); if (two) { // 左右两堆各像一样，就当两样东西
      const [a, b] = two.map(x => rank(x)[0]), plain = a.name === b.name ? `两个${a.name}` : `${a.name}和${b.name}`, tall = `${['背着', '想吃', '追着', '害怕'][h % 4]}${b.name}的${a.name}`, t = eager && a.name !== b.name && h % 5 && fits(tall) ? tall : plain;
      if (Math.min(a.score, b.score) >= SURE && fits(t)) return out(t, `左右分开看，左边像${a.name}（${percent(a.score)}），右边像${b.name}（${percent(b.score)}）${t === tall ? '；中间那点事是自己编的' : ''}`);
    }
    const glance = eager && ps.length > 3, seen = glance ? ps.slice().sort((a, b) => b.size - a.size || a.id - b.id).slice(0, 3) : ps, [top, next] = rank(seen), head = glance ? '只瞄了最大的三件，' : '';
    let best = top, pose = '';
    if (top.score < 0.85) for (const [name, rot] of [['倒立的', 180], ['歪倒的', 45], ['歪倒的', 315], ['躺着的', 90], ['躺着的', 270]]) { const [r] = rank(place(seen, { rot }), 1); if (r.score >= SURE && r.score > best.score + 0.12) { best = r; pose = name; } }
    if (pose) return out(pose + best.name, `${head}正着看最像${top.name}，只有 ${percent(top.score)}；转一转像${best.name}，有 ${percent(best.score)}`);
    const b = box(ps), span = Math.max(b.x1 - b.x0, b.y1 - b.y0), like = `${head}最像${top.name}，有 ${percent(top.score)}`;
    if (top.score >= SURE) {
      if (span <= 3 && b.y1 <= 3.2) return out(`会飞的${top.name}`, `${like}；又小又高，看着像在飞`);
      if (span <= 2.6) return out(`迷你${top.name}`, `${like}；画得很小`);
      if (eager) { // 添一句，挑哪句由画来定
        const adds = [...traits(ps).map(([t, y]) => [t + top.name, y]), ...next.score >= SURE ? [[`长得像${next.name}的${top.name}`, `可也有点像${next.name}，${percent(next.score)}`]] : []].filter(x => fits(x[0]));
        if (adds.length) { const [t, y] = adds[h % adds.length]; return out(t, `${like}；${y}`); }
      }
      return out(top.name, like);
    }
    if (eager || top.score >= VAGUE) { // 甲再没把握也要猜
      const t = eager ? [`摔坏的${top.name}`, `没画完的${top.name}`, `奇怪的${top.name}`][h % 3] : `有点像${top.name}`; return out(t, `${like}，没什么把握，${eager ? '也敢猜' : '老实说只是有点像'}`);
    }
    const n = S.SHAPE_IDS.map(id => [id, ps.filter(p => p.shape === id).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), say = n.map(([id, c]) => NUM[c] + UNIT[id]); while (!fits(say.join(''))) say.pop();
    return out(say.join(''), `${like}，不敢说，只好数图形`);
  }

  /* 甲和乙接一手。what 是 'draw' 或 'write'，cue 是上一手的字或画。看画费时间，看过的记下来，摊开看时不用再算。 */
  const memo = new Map();
  function act(what, cue, who) {
    if (what === 'draw') return sketch(cue, who);
    const key = who + JSON.stringify(cue.map(p => [p.shape, p.x, p.y, p.size, p.rot])); if (memo.size > 200) memo.clear(); if (!memo.has(key)) memo.set(key, see(cue, who)); return { ...memo.get(key) };
  }
  const api = { NAMES, CAP, LEN, SURE, things, hints, readWords, sketch, see, act };
  root.QH = Object.assign(root.QH || {}, { mimic: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
