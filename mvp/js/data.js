/* 梁山客星 MVP · 数据层
 * v0.7：属性1-20（骰面=属性）；银两=流通货币（派人免扣，月薪/开销/结交用）；
 * 人力卡池（不占威望，助手+1/张上限3，杂务d6）；兵=人力进阶态。
 * 数值除注明外均 [PLACEHOLDER · 验证路径见 docs/核心设计v0.7]。
 */
'use strict';

const HEROES = {
  chaogai:  { id:'chaogai',  name:'晁盖', nickname:'托塔天王', tier:'天罡', star:'寨主', seat:0, cost:14, upkeep:20, tag:'全', anchor:-40, favor:70, stamina:3, maxStamina:3, likes:['fight','scheme'], hates:['bribe'], flaw:null,
              attrs:{ yong:14, zhi:12, yun:14, shen:12 },
              bio:'郓城东溪村保正，家豪富，仗义疏财，专爱结识天下好汉。曾独身夺回邻村青石宝塔，人号托塔天王。' },
  liutang:  { id:'liutang',  name:'刘唐', nickname:'赤发鬼', tier:'寻常', star:'天异星', seat:21, cost:4, upkeep:12, tag:'勇', anchor:-80, favor:62, stamina:3, maxStamina:3, likes:['fight','raid'], hates:['bribe'], flaw:null,
              attrs:{ yong:14, zhi:6, yun:8, shen:12 },
              bio:'鬓边一搭朱砂记，紫黑阔脸。闻生辰纲不义之财，特来报与晁盖。' },
  baisheng: { id:'baisheng', name:'白胜', nickname:'白日鼠', tier:'闲汉', star:'地耗星', seat:106, cost:4, upkeep:8, tag:'特', anchor:0, favor:45, stamina:3, maxStamina:3, likes:['spy'], hates:['fight'], flaw:null,
              attrs:{ yong:4, zhi:8, yun:12, shen:14 },
              bio:'安乐村闲汉，挑担卖酒为生。打探消息、扮客行脚，是把好手。' },
  wuyong:   { id:'wuyong',   name:'吴用', nickname:'智多星', tier:'寻常', star:'天机星', seat:3, cost:8, upkeep:12, tag:'智', anchor:0, favor:50, stamina:3, maxStamina:3, likes:['scheme','spy'], hates:['raid'], flaw:null,
              attrs:{ yong:4, zhi:18, yun:10, shen:6 },
              bio:'郓城县学究，道号加亮先生。胸藏韬略，腹隐机谋，常以诸葛亮自比，人称智多星。' },
  gongsun:  { id:'gongsun',  name:'公孙胜', nickname:'入云龙', tier:'寻常', star:'天闲星', seat:4, cost:8, upkeep:12, tag:'特', anchor:-40, favor:50, stamina:3, maxStamina:3, likes:['scheme'], hates:['bribe'], flaw:null,
              attrs:{ yong:8, zhi:14, yun:16, shen:8 },
              bio:'蓟州道士，自幼好习枪棒，学成法术，能呼风唤雨、驾雾腾云，江湖人称入云龙。' },
  ruans:    { id:'ruans',    name:'三阮', nickname:'阮氏三雄', tier:'寻常', star:'天剑星', seat:27, cost:8, upkeep:12, tag:'勇', anchor:-80, favor:55, stamina:3, maxStamina:3, likes:['fight','raid'], hates:['bribe'], flaw:null,
              attrs:{ yong:16, zhi:6, yun:10, shen:14 },
              bio:'石碣村阮氏三雄：小二、小五、小七，打鱼为生，一身水磨功夫，敢在官军眼皮底下做事。' },
  likui:    { id:'likui',    name:'李逵', nickname:'黑旋风', tier:'天罡', star:'天杀星', seat:22, cost:20, upkeep:20, tag:'勇', anchor:-80, favor:40, stamina:3, maxStamina:3, likes:['fight','raid'], hates:['bribe','scheme'], flaw:'莽撞',
              attrs:{ yong:20, zhi:2, yun:4, shen:10 },
              bio:'沂州黑大汉，两柄板斧。做事全凭一腔热血，不计后果。' },
  songjiang:{ id:'songjiang', name:'宋江', nickname:'及时雨', tier:'天罡', star:'天魁星', seat:1, cost:16, upkeep:20, tag:'全', anchor:40, favor:55, stamina:3, maxStamina:3, likes:['bribe','scheme'], hates:['raid'], flaw:null,
              attrs:{ yong:6, zhi:16, yun:18, shen:6 },
              bio:'郓城县押司，刀笔精通，吏道纯熟。平生仗义疏财，好结江湖好汉，人皆呼及时雨、呼保义。' }
};

/* 常驻点位：每旬都在。v0.7：派人免扣银；cost=点位一次性银两开销；
 * labor=可收人力卡数；manpowerOnly=只收人力（杂务，掷d6特例）；win/lose产出（fail-forward） */
const STATIONS = [
  { id:'farm', title:'庄务耕作', kind:'常驻', pos:{x:74,y:47}, key:'zhi', dc:8, tags:['智','特'], max:2, labor:2, cost:0, favorKind:'scheme',
    text:'庄上田亩渔塘要人打理。派个稳妥的管着，粮米折银自有进项。',
    win:{ grain:45 }, lose:{ grain:15 },
    winText:'田渔打理得当，粮米折银入仓。', loseText:'收成平平，聊胜于无。' },
  { id:'guanfu', title:'打点官府', kind:'常驻', pos:{x:63,y:29}, key:'zhi', dc:9, tags:['智'], max:1, cost:25, favorKind:'bribe',
    text:'县里上下要打点，这份薄礼省不得。办得漂亮，官府那边自有照应。',
    win:{ axis:8 }, lose:{ axis:3 },
    winText:'礼到话到，县里卖了面子。', loseText:'礼收了，面子只给了一半。' },
  { id:'drill', title:'操练巡庄', kind:'常驻', pos:{x:33,y:80}, key:'yong', dc:8, tags:['勇'], max:2, labor:3, cost:10, favorKind:'fight',
    text:'庄客操练、水泊巡哨，长威望的正经事。费些银两置办器械，练得狠了，庄客也能成兵。',
    win:{ prestige:3, soldiers:1 }, lose:{ prestige:1 },
    winText:'操练有方，庄上声威渐涨，一名庄客练成了兵。', loseText:'走了个过场，好歹没出岔子。' },
  { id:'repair', title:'修庄缮屋', kind:'常驻', pos:{x:79,y:38}, key:'shen', dc:5, tags:[], max:3, labor:3, manpowerOnly:true, cost:0,
    text:'庄墙屋舍要人修修补补。好汉不屑干这个，庄客们人多手快。',
    win:{ grain:8 }, lose:{ grain:3 },
    winText:'庄墙补好了，省下一笔开销。', loseText:'修修停停，好歹能住。' },
  { id:'fish', title:'水泊渔猎', kind:'常驻', pos:{x:24,y:72}, key:'shen', dc:6, tags:[], max:3, labor:3, manpowerOnly:true, cost:0,
    text:'八百里水泊的鱼虾，是庄上最稳的进项。撒网下笱，人越多收得越多。',
    win:{ grain:12 }, lose:{ grain:5 },
    winText:'鱼虾满篓，折了银两。', loseText:'风浪大了些，收成薄。' }
];

/* 随机点位：每旬抽2个。v0.7 DC量程8-13；refugee改流民来投（收编为人力，非赈灾） */
const EVENTS = [
  { id:'greed', title:'贪官索贿', kind:'随机', pos:{x:66,y:33}, key:'yong', dc:11, tags:['勇','智'], max:3,
    text:'郓城县押司路过庄子，索要常例钱。不给怕要寻衅。',
    axisOnWin:-10, axisOnLose:-5, grainWin:0, grainLose:-20, prestigeWin:3,
    ignore:{ grain:-20, axis:2 }, ignoreText:'你闭门不见，押司冷笑而去，常例钱还是被讹了去。' },
  { id:'rob', title:'劫富济贫', kind:'随机', pos:{x:57,y:62}, key:'yong', dc:10, tags:['勇'], max:3,
    text:'探得山下有一伙客商，是贪官家眷，带着不义之财路过。劫是不劫？',
    axisOnWin:-15, axisOnLose:-8, grainWin:80, grainLose:0, prestigeWin:4,
    ignore:{}, ignoreText:'你按兵不动，那注不义之财从眼皮底下过去了。' },
  { id:'refugee', title:'流民来投', kind:'随机', pos:{x:28,y:7}, key:'zhi', dc:9, tags:['智','特'], max:2, labor:0,
    text:'黄河北岸决了口，一批流民路过庄外，拖家带口，只求一条活路。收编他们，庄上便多几双手。',
    axisOnWin:-6, axisOnLose:0, grainWin:-20, grainLose:-20, prestigeWin:4, manpowerWin:3,
    ignore:{}, ignoreText:'庄门紧闭，流民绕庄而去。你保了粮，他们继续往南走。' },
  { id:'duel', title:'江湖仇杀', kind:'随机', pos:{x:28,y:57}, key:'yong', dc:11, tags:['勇'], max:3,
    text:'两伙江湖人在庄外械斗，伤了人，官司怕要连累到庄上。',
    axisOnWin:-8, axisOnLose:-4, grainWin:0, grainLose:-10, prestigeWin:3, manpowerLose:1,
    ignore:{ axis:-4 }, ignoreText:'你没出面，械斗惊动了官府，庄上被记了一笔。' },
  { id:'spy', title:'官差探庄', kind:'随机', pos:{x:69,y:50}, key:'shen', dc:9, tags:['特','智'], max:2,
    text:'有陌生人在庄外打听晁盖庄上的底细，形迹可疑。',
    axisOnWin:-4, axisOnLose:6, grainWin:0, grainLose:0, prestigeWin:2,
    ignore:{ axis:3 }, ignoreText:'你没理会，那人把庄上底细摸了个大概，回县里交差了。' }
];

/* 到来窗口：轮流来投，每旬至多一人，本旬不结交即走（left），冷却后可再刷新。 */
const WINDOWS = [
  { hero:'wuyong',  order:1, cost:60,  needFavor:0,  referrer:null,
    text:'庄外来了个学究模样的人，眉清目秀，面白须长，自称有一套取那注富贵的计策，只不知他肚里有多少墨水。',
    hint:'智谋之士 · 似有设局之能' },
  { hero:'gongsun', order:2, cost:60,  needFavor:0,  referrer:null,
    text:'一个道士打扮的先生来到庄前，背负松文古定剑，说那注富贵是套不义之财，特来相投，言语间颇有仙风。',
    hint:'方外之人 · 似有特殊手段' },
  { hero:'songjiang', order:3, cost:90, needFavor:0, referrer:'chaogai',
    text:'县里那位押司托人捎来密信，说愿与庄上暗通消息，担着血海干系也肯周全。此人面黑身矮，刀笔精通，江湖上人人卖他面子。只是结交官府中人，庄上弟兄会怎么看？',
    hint:'刀笔吏 · 江湖人望 · 需庄主作保 · 偏官府' },
  { hero:'ruans',   order:4, cost:80,  needFavor:50, referrer:'wuyong',
    text:'庄上那位学究说，石碣村有三条好汉，一身水磨功夫，打鱼为生，却敢在官军眼皮底下做事。只是要有人引荐才肯来。',
    hint:'水上好手 · 兄弟三人 · 需引荐' },
  { hero:'likui',   order:5, cost:120, needFavor:40, referrer:null,
    text:'庄外一个黑凛凛大汉闹事，赤着一双黄睛，使两柄板斧，因赌输了钱要借粮。此人凶悍异常，收是不收？',
    hint:'悍勇绝伦 · 恐难驾驭' }
];

/* 章回点位：xun1/xun2为抉择（不占派遣），xun3黄泥冈为举事（占派遣，必须派人，否则错过） */
const MAINLINE = [
  { xun:1, title:'七星聚义之始', pos:{x:74,y:43},
    text:'晁盖夜梦北斗七星坠于屋脊。刘唐来报生辰纲消息：北京梁中书搜刮十万贯不义之财，要送去东京与蔡京庆寿。取是不取？',
    choice:[ {label:'取！此乃不义之财', axis:-12, prestige:+4, note:'偏绿林 · 众好汉归心'},
             {label:'再议，风险太大', axis:+6, prestige:-2, note:'偏稳 · 报信人面上无光'} ] },
  { xun:2, title:'定计', pos:{x:74,y:43},
    text:'消息传开，来投的、献策的都说此财可取。计将安出？有人主张设局用药，不伤一人；也有人主张纠集好手，半路强劫。',
    choice:[ {label:'设局智取，不伤一人', axis:-4, prestige:+3, grain:-30, note:'耗粮置办药酒枣担 · 需庄上有会用计之人', flag:'plan_scheme'},
             {label:'半路强取，好汉动手', axis:-14, prestige:+2, note:'偏绿林 · 官府必追查 · 需武勇之士', flag:'plan_force'} ] },
  { xun:3, title:'黄泥冈 · 生辰纲', kind:'climax', max:3, pos:{x:16,y:38},
    text:'杨志押着生辰纲到了黄泥冈。军汉们热渴难耐，卖酒的汉子挑着桶上岗来了。成败在此一举。',
    plans:{
      scheme:{ key:'zhi', dc:13, tags:['智','特'], favorKind:'scheme',
        note:'智取：需会设局之人（智）+ 扮客卖酒的好手（特），两路齐全计策才圆。',
        winText:'蒙汗药翻了杨志一行，十万贯生辰纲尽数取走，不伤一人。江湖震动。',
        loseText:'杨志警觉，押纲突围而去。只夺得部分财物，官府画影图形追查。' },
      force:{ key:'yong', dc:10, tags:['勇'], favorKind:'fight',
        note:'强取：武勇之士越多越稳，硬碰杨志手中那口刀。',
        winText:'一声唿哨，好汉们从松林里杀出，杨志寡不敌众，生辰纲尽数夺下。只是走了消息，官府画影图形追查。',
        loseText:'杨志好武艺，护着纲担且战且走。只夺得部分财物，庄上还折了人手。' }
    } }
];

const ENDINGS = [
  { id:'ren', name:'人客星 · 替天行道', cond:s=>s.axis<=-15,
    text:'你终不肯受那招安。石碣背面，你的名字刻在"人"位——百姓记得黄泥冈上那一场不伤一人的富贵。客星亮起，江湖传唱。' },
  { id:'di', name:'地客星 · 守水泊', cond:s=>s.axis>-15&&s.axis<15,
    text:'不招安，也不远走。你守着八百里水泊，耕渔自足。石碣背面，你的名字刻在"地"位——土地认得你。' },
  { id:'tian', name:'天客星 · 待诏', cond:s=>s.axis>=15,
    text:'朝廷的诏书迟早要来。你打点了官府，名声传到了东京。石碣背面，你的名字刻在"天"位——是福是祸，且看下回。' }
];

const CFG = {
  startPrestige:12, startGrain:200, startAxis:0,
  prestigeRecover:2, prestigeFloor:6,
  favorDiscountMax:0.5, favorDriftK:0.06,
  dispatchFavorMult:2,
  upkeepTiers:{ '天罡':20, '寻常':12, '闲汉':8 }, // 月薪梯队（v0.7，替代旧monthlyUpkeepPerHero）
  laborUpkeep:2, laborCap:12, laborRecruitCost:10, laborAssist:1, laborAssistMax:3, laborDie:6,
  songjiangUpkeepCut:0.15, likuiUpkeepMult:1.5, wuyongFarmBonus:0.2, // 银两钩子
  eventsPerXun:2,
  assistDiv:4, // 助手加值=floor(关键属性/4)
  dcTagCut:4, rerollYun:14, // 福佑门槛随1-20量程上调（原7/10→14/20）
  pClamp:[0.05,0.95],
  windowCooldown:1,
  climaxMissAxis:-4
};

const ATTR_CN = { yong:'勇武', zhi:'智谋', yun:'运势', shen:'身手' };

if (typeof module!=='undefined') module.exports={HEROES,WINDOWS,EVENTS,STATIONS,MAINLINE,ENDINGS,CFG,ATTR_CN};
if (typeof window!=='undefined') window.DATA={HEROES,WINDOWS,EVENTS,STATIONS,MAINLINE,ENDINGS,CFG,ATTR_CN};