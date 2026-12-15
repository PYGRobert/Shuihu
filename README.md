# 梁山客星（Shuihu）

水浒题材 H5 策略游戏 MVP —— 石碣背面，第109位好汉。

**手机直接玩**：开启 GitHub Pages 后访问 `https://pygrobert.github.io/Shuihu/`

## 玩法（首章 · 智取生辰纲 · 三旬）
- **一旬 = 布防阶段**：横板舆图同时挂出常驻/随机/章回点位，自由派人，旬末统一掷骰结算
- **威望 = 同时在外容量**：好汉一旬不可兼差，派谁去哪、放弃哪个点位即是取舍（This is the Police 式）
- **骰子 DC 制**：d20 + 领队关键属性 + 助手加成 vs 门槛；专属角标（智/勇/全/特）匹配减 DC；运势≥7 失败重骰（福佑）
- **聚义轮转**：每旬至多一人来投，此旬不结交即走
- **态度轴**：绿林（红）↔ 官府（绿），决定好汉归心与三种结局

## 结构
- `mvp/` 游戏本体（纯静态，无构建）：`js/data.js` 数据 / `js/engine.js` 引擎 / `js/ui.js` 界面
- `mvp/tools/verify.js` 引擎级验证（node）
- `mvp/tools/smoke-dom.js` jsdom DOM 冒烟（需 `npm i jsdom`）

## 本地验证
```bash
node mvp/tools/verify.js
npm i jsdom && node mvp/tools/smoke-dom.js
```

数值均为待验 placeholder，设计总纲见工作区 docs/。
