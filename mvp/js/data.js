/* 梁山客星 MVP · 数据层
 * v0.8.4：传闻文案改「听来的消息」（酒肆闲谈等），探请统一人脉；纯人力杂务合并为庄上杂务复合点（加减号派人）。
 * v0.8.2：传闻每人独立判定（三国志式，各掷各的探/请骰，一人请成即成）；运势→人脉（贵人相助重骰）；
 * 多传闻光点错位（修同坐标覆盖bug）。v0.8.1：传闻一站式常驻（探+请一次执行，过月才散）；
 * 人力/乡勇分离（庄客干杂务，乡勇跟打斗+2助手，10庄客训1乡勇）；
 * 好感月度漂移+离心提示+≤0出走；常驻共赏酒宴（花银全员+6）；日常用度。属性骰化/银两口径承 v0.7。
 * 数值除注明外均 [PLACEHOLDER · 验证路径见 docs/核心设计v0.8]。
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

/* 常驻点位：每旬都在。v0.8：派人免扣银；cost=点位一次性银两开销（feast为dynamicCost动态）；
 * labor=可收庄客数；braves=可收乡勇数（仅勇武点位）；noRoll=花银即成不掷骰。
 * v0.8.4：纯人力杂务（修屋/渔猎）合并为一个 chore 复合点，加减号派庄客，不选好汉。 */
const STATIONS = [
  { id:'farm', title:'庄务耕作', kind:'常驻', pos:{x:64,y:49}, key:'zhi', dc:8, tags:['智','特'], max:2, labor:2, braves:0, cost:0, favorKind:'scheme',
    text:'庄上田亩渔塘要人打理。派个稳妥的管着，粮米折银自有进项。',
    win:{ grain:45 }, lose:{ grain:15 },
    winText:'田渔打理得当，粮米折银入仓。', loseText:'收成平平，聊胜于无。' },
  { id:'guanfu', title:'打点官府', kind:'常驻', pos:{x:67,y:23}, key:'zhi', dc:9, tags:['智'], max:1, labor:0, braves:0, cost:25, favorKind:'bribe',
    text:'县里上下要打点，这份薄礼省不得。办得漂亮，官府那边自有照应。',
    win:{ axis:8 }, lose:{ axis:3 },
    winText:'礼到话到，县里卖了面子。', loseText:'礼收了，面子只给了一半。' },
  { id:'drill', title:'操练巡庄', kind:'常驻', pos:{x:62,y:61}, key:'yong', dc:8, tags:['勇'], max:2, labor:3, braves:2, cost:10, favorKind:'fight', train:true,
    text:'庄客操练、水泊巡哨，长威望的正经事。费些银两置办器械，攒够十名庄客，便能练出一名乡勇跟随打斗。',
    win:{ prestige:3 }, lose:{ prestige:1 },
    winText:'操练有方，庄上声威渐涨。', loseText:'走了个过场，好歹没出岔子。' },
  { id:'feast', title:'共赏酒宴', kind:'常驻', pos:{x:78,y:46}, key:'zhi', dc:0, tags:[], max:3, labor:0, braves:0, cost:0, dynamicCost:true, noRoll:true,
    text:'杀牛宰马，大碗喝酒。花些银两置办酒席，弟兄们同坐一席，人心便齐一分。',
    win:{}, lose:{},
    winText:'酒酣耳热，众好汉抚掌称快，人心齐了一分。', loseText:'酒酣耳热，众好汉抚掌称快，人心齐了一分。' }
];

/* 庄上杂务（v0.8.4）：纯人力活计合并为一个复合点位，地图上只占一个点（独立配色）。
 * 点开后用加减号给每项分配庄客，不需选好汉。每项独立掷 d6，各自结算产出。
 * sub.labor=该项最多收几名庄客；dc 随人数递减由引擎按 laborAssist 计算。 */
const CHORES = {
  id:'chore', title:'庄上杂务', kind:'常驻', pos:{x:43,y:66}, chore:true, cost:0,
  text:'庄墙屋舍要修补，水泊鱼虾要撒网。都是庄客们的活计，好汉不屑干这个。人手拨到哪头，哪头就出进项。',
  note:'加减号拨庄客，每项独立掷骰。不占威望，不花银两。',
  sub:[
    { id:'repair', title:'修庄缮屋', key:'shen', dc:5, tags:[], labor:3, manpowerOnly:true,
      text:'庄墙屋舍修修补补，人多手快。',
      win:{ grain:8 }, lose:{ grain:3 },
      winText:'庄墙补好了，省下一笔开销。', loseText:'修修停停，好歹能住。' },
    { id:'fish', title:'水泊渔猎', key:'shen', dc:6, tags:[], labor:3, manpowerOnly:true,
      text:'八百里水泊的鱼虾，是庄上最稳的进项。',
      win:{ grain:12 }, lose:{ grain:5 },
      winText:'鱼虾满篓，折了银两。', loseText:'风浪大了些，收成薄。' }
  ]
};

/* 随机点位：每旬抽2个。v0.8 DC量程8-13；refugee流民收编+6（来源加大）；braves=乡勇助手槽（勇武） */
const EVENTS = [
  { id:'greed', title:'贪官索贿', kind:'随机', pos:{x:50,y:35}, key:'yong', dc:11, tags:['勇','智'], max:3, labor:0, braves:2,
    text:'郓城县押司路过庄子，索要常例钱。不给怕要寻衅。',
    axisOnWin:-10, axisOnLose:-5, grainWin:0, grainLose:-20, prestigeWin:3,
    ignore:{ grain:-20, axis:2 }, ignoreText:'你闭门不见，押司冷笑而去，常例钱还是被讹了去。' },
  { id:'劫富济贫', kind:'随机', pos:{x:78,y:83}, key:'yong', dc:10, tags:['勇'], max:3, labor:0, braves:2,
    text:'探得山下有一伙客商，是贪官家眷，带着不义之财路过。劫是不劫？',
    axisOnWin:-15, axisOnLose:-8, grainWin:80, grainLose:0, prestigeWin:4,
    ignore:{}, ignoreText:'你按兵不动，那注不义之财从眼皮底下过去了。' },
  { id:'refugee', title:'流民来投', kind:'随机', pos:{x:32,y:15}, key:'zhi', dc:9, tags:['智','特'], max:2, labor:0, braves:0,
    text:'黄河北岸决了口，一批流民路过庄外，拖家带口，只求一条活路。收编他们，庄上便多几双手。',
    axisOnWin:-6, axisOnLose:0, grainWin:-20, grainLose:-20, prestigeWin:4, manpowerWin:6,
    ignore:{}, ignoreText:'庄门紧闭，流民绕庄而去。你保了粮，他们继续往南走。' },
  { id:'duel', title:'江湖仇杀', kind:'随机', pos:{x:17,y:50}, key:'yong', dc:11, tags:['勇'], max:3, labor:0, braves:2,
    text:'两伙江湖人在庄外械斗，伤了人，官司怕要连累到庄上。',
    axisOnWin:-8, axisOnLose:-4, grainWin:0, grainLose:-10, prestigeWin:3, manpowerLose:1,
    ignore:{ axis:-4 }, ignoreText:'你没出面，械斗惊动了官府，庄上被记了一笔。' },
  { id:'spy', title:'官差探庄', kind:'随机', pos:{x:46,y:47}, key:'shen', dc:9, tags:['特','智'], max:2, labor:0, braves:0,
    text:'有陌生人在庄外打听晁盖庄上的底细，形迹可疑。',
    axisOnWin:-4, axisOnLose:6, grainWin:0, grainLose:0, prestigeWin:2,
    ignore:{ axis:3 }, ignoreText:'你没理会，那人把庄上底细摸了个大概，回县里交差了。' }
];

/* 离心提示事件（v0.8）：有好汉好感< favorWarn 时，每旬挂一个，点名最低者。
 * 成+12 / 败+4 / 无人处理−6。kind:'alien' 走事件结算分支特判。 */
const ALIEN_EVENT = { id:'alien', title:'弟兄离心', kind:'随机', pos:{x:81,y:60}, key:'shen', dc:6, tags:[], max:1, labor:0, braves:0,
  text:'有弟兄近来闷闷不乐，席间也不言语，怕是与你生了嫌隙。去人说和说和，莫冷了人心。',
  favorWin:12, favorLose:4, ignoreFavor:-6,
  ignoreText:'你没理会，那弟兄愈发沉默，席间独自饮酒。' };

/* 传闻（v0.8.4）：常驻点位＝「听来的消息」，人还没到庄上，要派人去打听+相请。
 * source=消息来源（决定点位标题与叙事口吻），text 一律是「听说」而非「人已到庄外」。
 * 一次派驻两道检定，均用人脉：探（yun/dc7/特智）成→请（yun/dc7/目标词条）。
 * 探成请败状态持久，下旬只请。过旬不散，月末才过期。同脾气软门槛：请DC+inviteMismatchPenalty。不花银。 */
/* 聚义窗口（v0.8.5 信息分层）：
 * 未探明 = 通用渠道描述（江湖上有奇人异士，可派人打探联系），不透露是谁、什么特征；
 * 探明后 = reveal 揭示身份与本事，玩家据此判断值不值得请、派谁去请。
 * hint 为探明后的一句话评估；needFavor/referrer 为相请硬门槛（探明后才显示，避免未探先剧透）。 */
const WINDOWS = [
  { hero:'wuyong',  order:1, needFavor:0,  referrer:null, source:'酒肆闲谈',
    text:'酒肆里南来北往的客商，三碗酒下肚便说起江湖上的奇人异士。真真假假，听过就散。你若有心，不妨托个机灵的常来坐坐，细细打听——说不定就访着一位有用的人。',
    reveal:'访明白了：郓城乡下的学究吴用，道号加亮先生，人称智多星。胸藏韬略，腹隐机谋，常以诸葛亮自比，自言有一套取大富贵的计策，只是无人肯信。',
    hint:'智谋之士 · 似有设局之能' },
  { hero:'gongsun', order:2, needFavor:0,  referrer:null, source:'茶坊耳语',
    text:'茶坊里人多嘴杂，江湖上的异闻轶事传得最快。今日说这个，明日说那个，多半添油加醋。派个人去听着，久而久之，总能筛出几条实的。',
    reveal:'访明白了：蓟州道士公孙胜，人号入云龙。背一口松文古定剑，自幼好习枪棒，学成法术，能呼风唤雨。近来四处打听那注不义之财的下落。',
    hint:'方外之人 · 似有特殊手段' },
  { hero:'songjiang', order:3, needFavor:0, referrer:'chaogai', source:'官场风声',
    text:'县衙里当差的人嘴碎，酒后常漏些风声。江湖上谁有本事、谁讲义气，官面上反倒知道得清楚。只是这话不好白听，须有个稳妥的人去接。',
    reveal:'访明白了：郓城县押司宋江，人呼及时雨。刀笔精通，吏道纯熟，近来常替江湖人周全官司，担着血海干系也不推辞，江湖上人人卖他面子。只是结交官府中人，庄上弟兄会怎么看？',
    hint:'刀笔吏 · 江湖人望 · 需庄主作保 · 偏官府' },
  { hero:'ruans',   order:4, needFavor:50, referrer:'wuyong', source:'渔家闲话',
    text:'水泊上打鱼的、行船的，最知道水面上的人和事。谁有本事、谁不好惹，他们心里有数。只是打鱼的嘴紧，外人搭不上话，须有人引荐才肯多说。',
    reveal:'访明白了：石碣村阮氏三雄——小二、小五、小七。一身水磨功夫，敢在官军眼皮底下做事，打鱼为生却憋着一腔火气。外人搭不上话，须吴用引荐。',
    hint:'水上好手 · 兄弟三人 · 需引荐' },
  { hero:'likui',   order:5, needFavor:40, referrer:null, source:'江湖传闻',
    text:'江湖上传得凶的那些人，十个里有九个是吹的。可真有那么一两个，确是不好惹的角色。这等消息听着刺激，是真是假，得有人去走一趟才知道。',
    reveal:'访明白了：沂州黑旋风李逵。黑凛凛一条大汉，使两柄板斧，赌输了钱便闹事，凶悍异常，做事全凭一腔热血不计后果。这等人物，收是不收？',
    hint:'悍勇绝伦 · 恐难驾驭' }
];

/* 章回点位：xun1/xun2为抉择（不占派遣），xun3黄泥冈为举事（占派遣，必须派人，否则错过） */
const MAINLINE = [
  { xun:1, title:'七星聚义之始', pos:{x:73,y:35},
    text:'晁盖夜梦北斗七星坠于屋脊。刘唐来报生辰纲消息：北京梁中书搜刮十万贯不义之财，要送去东京与蔡京庆寿。取是不取？',
    choice:[ {label:'取！此乃不义之财', axis:-12, prestige:+4, note:'偏绿林 · 众好汉归心'},
             {label:'再议，风险太大', axis:+6, prestige:-2, note:'偏稳 · 报信人面上无光'} ] },
  { xun:2, title:'定计', pos:{x:73,y:35},
    text:'消息传开，来投的、献策的都说此财可取。计将安出？有人主张设局用药，不伤一人；也有人主张纠集好手，半路强劫。',
    choice:[ {label:'设局智取，不伤一人', axis:-4, prestige:+3, grain:-30, note:'耗粮置办药酒枣担 · 需庄上有会用计之人', flag:'plan_scheme'},
             {label:'半路强取，好汉动手', axis:-14, prestige:+2, note:'偏绿林 · 官府必追查 · 需武勇之士', flag:'plan_force'} ] },
  { xun:3, title:'黄泥冈 · 生辰纲', kind:'climax', max:3, pos:{x:20,y:38},
    text:'杨志押着生辰纲到了黄泥冈。军汉们热渴难耐，卖酒的汉子挑着桶上岗来了。成败在此一举。',
    plans:{
      scheme:{ key:'zhi', dc:13, tags:['智','特'], favorKind:'scheme', braves:0,
        note:'智取：需会设局之人（智）+ 扮客卖酒的好手（特），两路齐全计策才圆。',
        winText:'蒙汗药翻了杨志一行，十万贯生辰纲尽数取走，不伤一人。江湖震动。',
        loseText:'杨志警觉，押纲突围而去。只夺得部分财物，官府画影图形追查。' },
      force:{ key:'yong', dc:10, tags:['勇'], favorKind:'fight', braves:3,
        note:'强取：武勇之士越多越稳，硬碰杨志手中那口刀。乡勇可跟随助阵。',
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
  favorDiscountMax:0.5,
  dispatchFavorMult:2,
  upkeepTiers:{ '天罡':20, '寻常':12, '闲汉':8 }, // 日常用度梯队（v0.8改名，原月薪）
  laborUpkeep:2, laborCap:20, laborRecruitCost:10, laborAssist:1, laborAssistMax:3, laborDie:6,
  braveAssist:2, trainMen:10, // 乡勇助手+2/张；10庄客训1乡勇
  famePrestige:16, fameMen:3, // 慕名而来：威望≥16每旬+3庄客（人力来源加大）
  songjiangUpkeepCut:0.15, likuiUpkeepMult:1.5, wuyongFarmBonus:0.2, // 银两钩子
  eventsPerXun:2, rumorSlots:4, // v0.8.3：传闻同屏槽位上限（=地图金点位数），满了不再新开
  assistDiv:4, // 好汉助手加值=floor(关键属性/4)
  dcTagCut:4, rerollYun:14, // 贵人相助门槛：人脉≥14失败重骰一次（原福佑，机制不变）
  pClamp:[0.05,0.95],
  windowCooldown:1,
  climaxMissAxis:-4,
  /* v0.8.1 传闻一站式：探DC/请DC，同脾气软门槛（不合请DC+4） */
  scoutDc:7, scoutTags:['特','智'], inviteDc:7, inviteAxisDist:30, inviteMismatchPenalty:4,
  /* v0.8 人心（月度漂移） */
  favorDriftBase:60, favorDriftK:0.1, favorDriftClamp:12,
  favorWarn:20, alienWinFavor:12, alienLoseFavor:4, alienIgnoreFavor:-6,
  feastCostPer:8, feastFavor:6
};

const ATTR_CN = { yong:'勇武', zhi:'智谋', yun:'人脉', shen:'身手' }; // v0.8.2：运势→人脉（请检定骰面+贵人相助重骰）

if (typeof module!=='undefined') module.exports={HEROES,WINDOWS,EVENTS,STATIONS,CHORES,MAINLINE,ENDINGS,CFG,ATTR_CN,ALIEN_EVENT};
if (typeof window!=='undefined') window.DATA={HEROES,WINDOWS,EVENTS,STATIONS,CHORES,MAINLINE,ENDINGS,CFG,ATTR_CN,ALIEN_EVENT};