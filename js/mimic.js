/* 越传越歪里甲和乙怎么接手：看画写字（see），看字拼画（sketch）。
   只收到上一手的画或字，不知道起头的词，也不知道更早传过什么。同样的画或字，同一个机器每次做法都一样，所以理由不用存，摊开看时重算就行。
   甲性子急：看画只瞄最大的三件，敢猜敢添话，画也挑省事的画。乙一板一眼：从头看到尾，看不准就照直数图形，画得也全。
   返回的 text 不超过 10 个字，pieces 不超过 6 件（说好每幅三件的，就不超过 3 件，只画一样），正好合 tale.js 的规矩。why 是摊开看时给人看的理由，要说真话。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, S = QH.shapes || require('./shapes.js'), W = QH.words || require('./words.js'), A = QH.ai || require('./ai.js'), L = QH.looks || require('./looks.js');
  const CAP = 6, LEN = 10, NAMES = ['甲', '乙'];
  const SURE = 0.62, VAGUE = 0.42; // 过了 SURE 才直说是什么；不到 VAGUE 算没看懂

  /* ---- 会画也会认的东西：题库 120 个词，外加题库里没有但常说到的十来样 ---- */
  const MORE = {
    小人: ['C 3 1.2 1.5; L 3 3 2 90; L 3 2.6 2.5; L 2.5 4.7 1.5 135; L 3.5 4.7 1.5 45', 'C 3 1.2 1.5; T 3 3.2 2.5; L 2.5 5 1.5 90; L 3.5 5 1.5 90', 'C 3 1.5 2; R 3 3.9 2.5 90'],
    笑脸: ['C 3 3 4.5; C 2 2.3 1; C 4 2.3 1; A 3 4.1 2 180'],
    哭脸: ['C 3 3 4.5; C 2 2.3 1; C 4 2.3 1; A 3 4.1 2'],
    小狗: ['C 3 3 3.5; C 1 2.8 1.5; C 5 2.8 1.5; C 3 3.8 1', 'R 3 3 3.5; C 5 1.8 2; L 1.9 4.8 1.5 90; L 4.1 4.8 1.5 90; L .9 1.6 1.5 45'],
    鸡蛋: ['C 3 3 3.5'],
    小鸟: ['A 1.8 3 2.5; A 4.2 3 2.5', 'C 2.8 3.4 2.5; C 4.3 2 1.5; T 5.4 2 1 90; L 2.8 5.1 1 90'],
    机器人: ['R 3 3.8 3.5; R 3 1.8 2; L 3 .8 1 90; L 2.2 5.4 1 90; L 3.8 5.4 1 90'],
    爱心: ['A 2 2 2; A 4 2 2; T 3 4 4 180'],
    炸弹: ['C 2.7 3.6 3.5; L 4.4 1.6 1.5 135; C 5.2 .8 1'],
    宝剑: ['L 3 2.4 4 90; L 3 4.4 2.5; L 3 5.1 1 90'],
    靶子: ['C 3 3 5; C 3 3 3; C 3 3 1'],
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
    刷牙=笑脸 水壶,打针=铅笔 哭脸,吃药=糖果 哭脸,看病=小人 小床,感冒=小床 哭脸,发烧=太阳 哭脸,咳嗽=哭脸 白云,生病=小床 哭脸,超市=高楼 苹果,菜市场=胡萝卜 小鱼,收银员=红包 小人,快递=礼物 汽车,警察=帽子 小人,消防员=梯子 小人,医生=小人 爱心,护士=小人 爱心,厨师=平底锅 小人,司机=汽车 小人,农民=铲子 小人,画家=铅笔 小人,歌手=吉他 小人,演员=小人 星星,老板=小人 红包,邻居=房子 房子,服务员=小人 叉子,
    爸爸=上衣 小人,妈妈=裙子 小人,爷爷=眼镜 小人,奶奶=眼镜 裙子,弟弟=小人 气球,妹妹=小人 裙子,哥哥=小人 上衣,姐姐=裙子 小人,叔叔=小人 上衣,阿姨=小人 裙子,朋友=小人 小人,同学=书本 小人,同事=电脑 小人,情侣=爱心 小人,双胞胎=小人 小人,抱抱=小人 小人,拥抱=小人 小人,亲亲=爱心 笑脸,握手=小人 小人,吵架=闪电 小人,点赞=爱心 手机,自拍=手机 笑脸,直播=手机 小人,刷视频=手机,聊天=手机 笑脸,打电话=手机 小人,上网=电脑,打游戏=电脑 小人,游戏=手机,麻将=礼物 小人,扑克=爱心 信封,象棋=救生圈,下棋=救生圈 小人,跳绳=彩虹 小人,滑冰=滑板 小人,冲浪=滑板 小人,滑雪=滑板 雪人,瑜伽=小人,举重=哑铃 小人,拳击=小人 闪电,射箭=箭头 靶子,飞镖=箭头 靶子,乒乓球=平底锅 救生圈,网球=平底锅 救生圈,排球=救生圈,高尔夫=旗子,动物园=大象 长颈鹿,公园=大树 秋千,游乐场=摩天轮,幼儿园=秋千 小人,电影=电视,看电影=电视 爆米花,电影院=电视 爆米花,听歌=耳机,音箱=小鼓,键盘=电脑,鼠标=电脑,平板=手机,插座=笑脸,充电=手机 闪电,电池=手机 闪电,遥控器=手机,空调=电风扇,风扇=电风扇,微波炉=电视,吸尘器=铲子,扫地=铲子,拖把=铲子,扫把=铲子,拖地=铲子,马桶=水壶,厕所=水壶 房子,上厕所=水壶 小人,浴缸=帆船 水壶,牙刷=铅笔,牙膏=铅笔,毛巾=旗子,肥皂=糖果,梳子=尺子,口红=铅笔,项链=救生圈,手表=闹钟,手套=靴子,袜子=靴子,围巾=上衣,领带=上衣,口罩=笑脸 信封,背包=红包,书包=书本 红包,行李=红包,护照=书本,地图=书本 箭头,指南针=闹钟 箭头,望远镜=眼镜 放大镜,显微镜=放大镜,宇航员=火箭 小人,台风=风车 闪电,地震=高楼 闪电,火山=大山 闪电,海浪=彩虹 彩虹,小岛=椰子树,沙漠=太阳 大山,骆驼=大山 小狗,仙人掌=大树 闪电,瀑布=大山 水壶,河流=大桥,池塘=鸭子,青蛙=兔子,蝌蚪=小鱼,猴子=小猫 香蕉,老鹰=小鸟,孔雀=小鸟 小花,鹦鹉=小鸟,燕子=小鸟,海豚=鲸鱼,水母=章鱼,海龟=乌龟,蜻蜓=飞机,蚊子=飞机,松鼠=小猫,刺猬=毛毛虫,狐狸=小猫,袋鼠=兔子,凤凰=小鸟 闪电,独角兽=长颈鹿 冰淇淋,美人鱼=小鱼 裙子,僵尸=小人 哭脸,骷髅=哭脸,女巫=帽子 小人,巫师=帽子 星星,忍者=小人 宝剑,海盗=帆船 宝剑,骑士=宝剑 小人,打仗=宝剑 炸弹,战争=宝剑 炸弹,武器=宝剑,宝剑=宝剑,盾牌=靶子,弓箭=箭头 靶子,爆炸=炸弹,手枪=锤子,坦克=汽车 炸弹,目标=靶子,汤圆=救生圈,烧烤=糖葫芦,寿司=米饭 小鱼,巧克力=糖果,牛奶=茶杯,可乐=茶杯,火锅=平底锅 闪电,豆腐=礼物,包子=汉堡,馒头=汉堡,油条=胡萝卜,玉米=菠萝,番茄=苹果,西红柿=苹果,茄子=胡萝卜,辣椒=胡萝卜,洋葱=苹果,白菜=大树,黄瓜=胡萝卜,柠檬=苹果,椰子=椰子树,早饭=煎蛋 太阳,早餐=煎蛋 太阳,午饭=米饭 太阳,晚饭=米饭 月亮,肚子饿=米饭 哭脸,好饿=米饭 哭脸,春天=小花,夏天=太阳 西瓜,秋天=大树,冬天=雪人,很冷=雪人,好冷=雪人,中秋=月饼 月亮,端午=粽子,元宵=灯笼,国庆=旗子,情人节=爱心 小花,万圣节=灯笼 帽子,春节=鞭炮 灯笼,新年=鞭炮 灯笼,中午=太阳,时间=闹钟,着急=闹钟 哭脸,害怕=哭脸,生气=闪电 哭脸,愤怒=闪电 哭脸,惊讶=笑脸 闪电,吓一跳=哭脸 闪电,无聊=小人 白云,尴尬=笑脸 白云,孤独=小人 月亮,孤单=小人 月亮,做梦=小床 白云,梦想=白云 星星,思考=灯泡 小人,主意=灯泡,聪明=灯泡 笑脸,秘密=钥匙,自由=小鸟 白云,和平=小鸟,成功=奖杯,失败=奖杯 哭脸,比赛=奖杯 旗子,冠军=奖杯,第一名=奖杯,毕业=帽子 书本,放假=椰子树 太阳,周末=小床 太阳,出差=飞机 电脑,辞职=信封 小人,升职=梯子 小人,加薪=红包 笑脸,破产=红包 哭脸,中奖=奖杯 红包,股票=箭头 红包,修理=锤子,装修=锤子 房子,钉子=锤子,种树=铲子 大树,浇花=水壶 小花,减速=红绿灯,斑马线=红绿灯 小人,龙=毛毛虫,未来=火箭 机器人,过马路=红绿灯 小人,喝醉=茶杯 小人,逛街=裙子 小人,野餐=汉堡 帐篷,夕阳=太阳 大山,日出=太阳 大山,流星=星星 闪电,银河=星星 星星,外国=飞机,寄信=信封,写信=信封 铅笔,偷=小人 钥匙,小偷=小人 钥匙,锁=钥匙,开门=钥匙 房子,
    理发=剪刀 小人,纹身=小人 蝴蝶,螺丝=锤子,阳台=小花 房子,打哈欠=笑脸 小床,流鼻涕=哭脸 水壶,放屁=小人 白云,肌肉=哑铃 小人,影子=小人 小人,着凉=小床 哭脸,中暑=太阳 哭脸,下班=小人 太阳,发呆=笑脸 白云,洗碗=米饭 水壶,迷宫=箭头 小人,监狱=梯子 小人,打包=礼物,邮筒=信封,邮票=信封,贺卡=信封 爱心,木偶=小人,陀螺=风车,积木=房子,魔方=礼物,拼图=礼物,吹泡泡=气球 小人,打球=气球 小人,体育=哑铃 小人,跳舞=小人,坐车=汽车 小人,回家=房子 小人,出门=房子 小人,
    师=小人,员=小人,客=小人,妈=小人,爸=小人,爷=小人,奶=小人,婆=小人,娘=小人,弟=小人,妹=小人,哥=小人,姐=小人,叔=小人,姨=小人,婴=笑脸,孩=小人,官=帽子,兵=小人,王=皇冠,他=小人,她=小人,我=小人,你=小人,谁=小人,男=小人,女=裙子,嘴=笑脸,口=笑脸,牙=笑脸,鼻=笑脸,耳=耳机,肚=小人,腿=裤子,脚=靴子,手=小人,身=小人,胖=小人,瘦=小人,疼=哭脸,痛=哭脸,病=哭脸,泪=哭脸,惨=哭脸,怕=哭脸,吃=米饭,喝=茶杯,饿=米饭,渴=水壶,洗=水壶,厨=平底锅,菜=胡萝卜,肉=热狗,肠=热狗,面=米饭,汤=米饭,粥=米饭,油=水壶,莓=樱桃,桃=苹果,橘=苹果,橙=苹果,梨=苹果,瓶=水壶,碗=米饭,盘=煎蛋,枕=小床,梦=小床,醒=闹钟,懒=小床,布=旗子,帘=旗子,毯=旗子,绳=毛毛虫,画=铅笔,写=铅笔,字=铅笔,纸=信封,报=书本,志=书本,读=书本,学=书本,课=书本,本=书本,室=房子,堂=房子,店=房子,馆=房子,院=高楼,城=高楼,厂=高楼,路=路灯,街=路灯,岛=椰子树,海=帆船,河=大桥,湖=帆船,江=大桥,林=大树,木=大树,叶=大树,竹=大树,沙=椰子树,石=鸡蛋,冰=雪人,冷=雪人,热=太阳,晒=太阳,亮=灯泡,光=灯泡,黑=月亮,天=白云,雷=闪电,虹=彩虹,跑=小人,走=靴子,跳=小人,坐=椅子,骑=自行车,修=锤子,砸=锤子,切=菜刀,剪=剪刀,挖=铲子,拍=相机,看=眼镜,找=放大镜,听=耳机,唱=吉他,玩=跷跷板,乐=笑脸,喜=笑脸,恋=爱心,情=爱心,婚=爱心,亲=爱心,吻=爱心,买=红包,卖=红包,债=红包,贷=红包,富=红包,穷=哭脸,赢=奖杯,赛=奖杯,奖=奖杯,寄=信封,送=礼物,包=红包,箱=礼物,盒=礼物,剑=宝剑,炸=炸弹,枪=宝剑,战=宝剑,药=糖果,甜=糖果,豹=小猫,虎=小猫,狮=小猫,鼠=小猫,狼=小狗,猴=小人 香蕉,鹅=鸭子,鹰=小鸟,龙=毛毛虫,蜂=蝴蝶,蛙=兔子,贝=贝壳,轮=救生圈,圈=救生圈,环=救生圈,针=铅笔,棍=铅笔,棒=铅笔,箭=箭头,表=闹钟,早=闹钟,迟=闹钟,快=火箭,慢=乌龟,天空=白云,机器=机器人,
    被子=小床,被窝=小床,胡子=笑脸 剪刀,老人=眼镜 小人,化妆=笑脸 铅笔,便秘=小人 哭脸,双下巴=笑脸 小人,腹肌=哑铃 小人,辫子=裙子 小人,荔枝=樱桃,榴莲=菠萝,小说=书本,导演=相机 小人,记者=相机 小人,摇篮=小床 笑脸,罚站=小人 哭脸,宿舍=小床 房子,橡皮=铅笔,投影仪=电视,导航=箭头 汽车,杂技=小人 救生圈,魔术=帽子 兔子,京剧=小人 旗子,广场舞=小人 小人,太极=小人 救生圈,武功=小人 宝剑,武侠=小人 宝剑,大侠=宝剑 小人,皇帝=皇冠 小人,将军=宝剑 小人,侦探=放大镜 小人,间谍=眼镜 小人,密码=钥匙,撒娇=小猫 爱心,撑死=米饭 哭脸,健康=苹果 哑铃,长寿=乌龟,出生=鸡蛋,退休=椅子 小人,广告=电视,新闻=电视,蚯蚓=毛毛虫,蜈蚣=毛毛虫,蝎子=螃蟹,乌鸦=小鸟,麻雀=小鸟,鸽子=小鸟 信封,考拉=大树 小狗,珍珠=贝壳 鸡蛋,黄金=皇冠,有钱=红包,游艇=轮船,攀岩=大山 小人,捉迷藏=大树 小人,嫉妒=爱心 闪电,得意=笑脸 奖杯,发财=红包 笑脸,倒霉=闪电 小人,幸运=星星 笑脸,许愿=星星 蛋糕,退货=礼物 箭头,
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
  function sketch(text, who, cap = CAP) {
    const h = hash(NAMES[who] + '画' + text);
    const list = [...text.matchAll(/([一两二三四五六])[个条块道根只]?(圆圈|圆|线|三角|矩形|方块|弧)/g)].flatMap(m => Array(COUNT[m[1]]).fill(SHAPE[m[2]])).slice(0, cap);
    if (list.length) { // 照直数的，就照直摆
      const cols = list.length > 4 ? 3 : Math.min(2, list.length), rows = Math.ceil(list.length / cols), size = cols === 3 ? 1.5 : cols === 2 ? 2 : 4;
      return { pieces: number(list.map((shape, i) => S.clamp({ shape, x: 3 + (i % cols - (cols - 1) / 2) * 2, y: 3 + (Math.floor(i / cols) - (rows - 1) / 2) * 2.5, size, rot: 0 }))), why: '一件一件照着字数摆' };
    }
    const poses = POSES.filter(p => p[2].test(text)), rest = poses.reduce((t, p) => t.replace(p[2], ' '), text), own = readWords(text), cut = readWords(rest);
    // 动作字拿掉后还有别的东西可画，就别把“瞌睡”再当成床；整句只有它，才按原样认
    const words = cut.length ? cut : own, exact = words.filter(([k, v]) => v.length === 1 && v[0] === k), chosen = exact.length ? [...exact, ...words.filter(w => !exact.includes(w))] : words;
    const room = cap < CAP ? 1 : 2, seen = []; let spare = ''; // 件数给得少，就只画得下一样
    for (const [k, v] of chosen) for (const name of v) if (seen.length >= room) { if (room < 2 && !spare && name !== seen[0].name) spare = name; } else if ( !seen.some(s => s.name === name) || v.length === 2 && v[0] === v[1]) seen.push({ name, from: k });
    const lost = !seen.length; if (lost) seen.push({ name: '小人', from: '' });
    const pick = (name, cap) => { const all = things().get(name), ok = all.filter(p => p.length <= cap), few = Math.min(...ok.map(p => p.length)), fit = ok.filter(p => who || p.length === few); return fit.length ? fit[h % fit.length] : all.reduce((a, b) => b.length < a.length ? b : a).slice(0, cap); };
    const hasty = !who && seen.length === 2 && seen[0].name !== seen[1].name && h % 3 === 0 ? seen.pop().name : ''; // 甲有时画完头一样就交了
    // 甲有时没看仔细，只有一样东西可画时，画成了样子最像的另一样
    const meant = seen[0].name, slip = !who && !hasty && !lost && seen.length === 1 && !poses.length && h % 3 === 1; if (slip) seen[0].name = rank(pick(meant, cap)).find(r => r.name !== meant).name;
    const pose = poses.length && (seen.length === 1 || !['fat', 'tiny'].includes(poses[0][0])) ? poses[0][0] : '', turn = { flip: 180, lean: 45, lie: 90 }[pose] || 0;
    let pieces;
    if (seen.length === 2) pieces = seen.flatMap((s, i) => place(pick(s.name, 3), { k: 0.55, x: i ? 4.5 : 1.5, y: pose === 'fly' ? 1.7 : 3, rot: i ? 0 : turn }));
    else if (pose === 'fat') pieces = [S.clamp({ shape: 'circle', x: 3, y: 3, size: 5, rot: 0 }), ...place(pick(seen[0].name, cap - 1), { k: 0.6 })];
    else pieces = place(pick(seen[0].name, cap), { rot: turn, k: pose === 'fly' || pose === 'tiny' ? 0.5 : turn % 90 ? 0.75 : 1, y: pose === 'fly' ? 1.5 : 3 });
    const from = [...new Set(seen.map(s => s.from))], made = seen.length === 2 && seen[0].name === seen[1].name ? `两个${seen[0].name}` : seen.map(s => s.name).join('和'), same = !slip && seen.every(s => s.from === s.name);
    const base = slip ? `看到“${seen[0].from}”，要画${meant}，手太快，画成了差不多样子的${made}` : lost ? '没有一个字会画，只好画个小人' : same ? `认得${from.map(k => `“${k}”`).join('和')}，照着画` : `看到${from.map(k => `“${k}”`).join('和')}，画了${made}`;
    return { pieces: number(pieces), why: base + (hasty ? `，性子急，${hasty}就没画` : '') + (spare ? `；只许 ${cap} 件，${spare}就没画` : '') + (pose ? `；还看到“${text.match(poses[0][2])[0]}”，所以${turn && seen.length === 2 ? seen[0].name : ''}${poses[0][1]}` : '') };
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
  function act(what, cue, who, cap) {
    if (what === 'draw') return sketch(cue, who, cap);
    const key = who + JSON.stringify(cue.map(p => [p.shape, p.x, p.y, p.size, p.rot])); if (memo.size > 200) memo.clear(); if (!memo.has(key)) memo.set(key, see(cue, who)); return { ...memo.get(key) };
  }
  const api = { NAMES, CAP, LEN, SURE, things, hints, readWords, sketch, see, act };
  root.QH = Object.assign(root.QH || {}, { mimic: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
