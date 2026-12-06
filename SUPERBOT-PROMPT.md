# Superbot 重做提示词 — FuseWord 2 (Compound Word Battle)

> 这份文件是给 Superbot 的**一次性完整提示词**。在录制会话（`makefun record --competition <slug>`）里把下面
> “PROMPT” 分隔线以下的全部内容整段丢给它，它就从零重做、自测、截图，然后停下等确认。
> 参考原型（我自己已跑通、全部验收通过的版本）在 `C:\Users\ROG\Desktop\fuseword2\`——
> 只作为**行为参照**，代码要它自己写，因为 transcripts 门要的是「你的 agent 在录制会话里写的」。

---

## PROMPT

你要在 16 小时内（截止 2026-12-07 04:00 北京时间，即竞赛 deadline 2026-12-06T20:00:00Z）重做一个浏览器
单词游戏，参加 make.fun 的 bounty「Build a Word Game People Want to Play」，目标是**进前 500 名**
（上一版 FuseWord 在 9678 份里排 3542、胜率 0.457，输在：词库只有 161 条、只有一种玩法、视觉与反馈弱、
没有留存点）。这一次是同一题材的加强版：**FuseWord 2 — Compound Word Battle**。

### 0. 先搞清楚判分器看什么（这决定了你写什么）

- 判分模型（glm-5.3-flash，reasoning high）**只能看到两样东西**：
  1. `screenshots/` 里所有图拼成的一张 **768×480 联络表**（一张图里看全部截图，缩放得很厉害）；
  2. 源码 **outline**：每个文件的路径、大小、首段声明（每份 entry 输入 ≤1536 tokens）。
- 它**看不到动效、听不到声音、不会去点**。所以：
  - 截图必须**自解释**：规则、操作方式、玩法 twist 都要能在一张图里看出来；
  - 源码必须**拆成各司其职的小文件**，文件头一句注释说清职责（评分标准里 “structure” 是独立一项，
    单文件大坨会直接丢分——这是上一版的主要结构扣分点）。
- 评分标准顺序：**完整可玩 > 趣味与原创 > 手感与打磨 > 观感原创性 > 结构清晰**。

### 1. 拿到 kit 和环境

```bash
# 1) 下载最新 kit（当前 level 130；本地旧版是 126，别用旧的）
#    kit 压缩包从竞赛页面给的那个地址取，解包到工作目录
#    校验：kit.json 里 level 应为 130，且 RULES.txt / competition.yaml 存在
# 2) 确认 CLI 能跑（只读命令，先跑一次看环境）
node cli/makefun.mjs status
```

工程目录就按 kit 的 starter 结构来，不要自创：

```
pro123666/fuseword2/          # 仓库已建好（2026-12-06T04:59:32Z），不要另建、不要改名
  game/index.html            # 构建产物：单文件、离线、无网络引用
  game/src/*.js              # 真正的源码（12 个模块，见 §3）
  game/src/style.css         # 唯一样式表，构建时内联
  screenshots/               # 3–4 张 1280×800 PNG，文件名排序第一张当封面
  tools/build.mjs            # 把 src 内联成 game/index.html
  tools/check-words.mjs      # 词库不变量校验
  tools/test-logic.mjs       # 纯逻辑断言
  tools/shoot.mjs            # 无头 Edge 真按键 + 截图 + 网络审计
  vendor/makefun-game.ts     # kit 原样，别动
  main.ts serve.ts shots.json# kit 原样，别动
  .makefun/owner.json        # {"wallet": "<base58>"}
  README.md  LICENSE         # 见 §6
```

硬性 gate（任一不过直接拒收，与游戏好不好无关）：

| 项 | 要求 |
| --- | --- |
| 截图 | 3–4 张，每张 ≤256 KiB，**长边 ≤1280、短边 ≥480 px**（1280×800 正好） |
| 体积 | `game/` ≤48 MiB、≤993 个文件；`game/index.html` ≤1 MiB；dossier 源码文本 ≤160 KiB |
| 离线 | `index.html` 里所有 script/link/import-map/media 引用只能是 `data:` URI 或 `game/` 内文件，**禁一切网络请求**（含 fetch/XHR/beacon/WebSocket） |
| README | 必须显示本竞赛三枚**实时** make.fun 徽章 + 链到 make.fun 页面，URL 里不能留 `{owner}` 之类占位符 |
| 仓库 | 必须在 2026-12-02T19:40:12Z **之后**创建；LICENSE 必须是 OSI（MIT） |
| transcripts | 本次构建必须在录制会话里，且上传转录（本竞赛强制） |

### 2. 玩法规格（不要改方向，就做这个）

一局的核心动作永远是同一件事：**屏幕上给你复合词的前半截 + 一条谜面线索，你要把后半截的字母从一堆
打乱的 tile 里按顺序点出来。**

> `sun` + `···` 线索 “the brown skin from lying in the sun” → 点 T A N → `suntan`
> `rain` + `···` 线索 “an arc of colour that appears after a storm” → 点 B O W → `rainbow`

tile 托盘里除真字母外还有 **2–5 个诱饵字母**（数量随答案长度增加：≤3 字母 2 个、≤5 字母 3 个、
6 字母 4 个、更长 5 个），诱饵字母**不得与答案字母重叠**。这样“猜”不成立，必须真的想那个词。

三种模式（同一个引擎，模式只改参数）：

| 模式 | 规则 | 奖励什么 |
| --- | --- | --- |
| **Blitz** | 60 秒，每解一词 +1.5 秒（计时**永不超过 60**），3 条命。错字母**不扣命**只断连击；跳过一个词扣 1 命 | 速度与连击：每连对一个 ×1.0→×6.0（+0.5/个） |
| **Campaign** | 100 关，答案从 3 字母长到 8 字母（每 16 关 +1 字母），每 10 关一个 **boss** 词（该关多一个词） | 推进感：过关门槛 = 该关词数的 2/3，屏幕上有 30 关的关卡图并记住进度 |
| **Daily** | 按日期种子，每天同一组 10 个词，页脚打印 seed 让分数可复现 | 回访：连续天数 streak；零提示通关分数翻倍 |

计分：`base = 模式基础分 + 每多一个字母的加成`，`gain = round(base × 提示折扣(0.5) × 连击倍率)`。
数字自己定，但要满足：Blitz 里 4 字母词连击满 10 个能超过 1500 分（否则徽章永远拿不到）。

### 3. 源码结构（12 个模块，一个模块一件事）

每个文件**开头三行注释写明职责**，文件名即职责。不要合并，不要把状态散出去。

| 文件 | 职责 | 必须包含 |
| --- | --- | --- |
| `config.js` | 所有可调参数 | `MODES{blitz,campaign,daily}`、`COMBO`、`CAMPAIGN{lettersForLevel,wordsForLevel,isBoss,passRatio}`、`DAILY`、`ACHIEVEMENTS[8]`、`SAVE_KEY` |
| `rng.js` | 种子随机 | `mulberry32(seed)`、`pick/shuffle/pickMany`、`dateSeed()`、`dateKey()`、`daysBetween()` |
| `words.js` | 词库数据 | `export const WORDS = [["firstHalf","secondHalf","clue"], …]` ≥500 条 |
| `puzzle.js` | 纯逻辑，不碰 DOM | `makeRound(rng,{letters,used})`、`checkPick(round,picked)`、`revealNext(round)`、`buildRun()`、`decoyCount()` |
| `dom.js` | DOM 小工具 | `E(tag,attrs,...kids)`、`text()`（差异才写）、`classed()`、`fmt()`、`clock()`、`floatText()` |
| `audio.js` | WebAudio 全合成，零音频文件 | `unlock()`、`sfxSolve(combo)`、`sfxWrong`、`sfxTile`、`sfxHint`、`sfxLevel`、`sfxBadge`、`sfxTick`、`sfxOver`、`setMuted` |
| `save.js` | 单个 localStorage 键 | `loadSave()`、`patch()`、`recordRun()`、`addSolves/addHints`、`setCampaignLevel()`、`recordDaily()`、`unlockBadge()` |
| `screen-menu.js` | 菜单屏 | `menuScreen({save,mode,actions}) → {node,update}` |
| `screen-play.js` | 答题屏 | `playScreen(actions) → {node,update}`，只 patch 不重建 |
| `screen-result.js` | 结算屏 | `resultScreen({summary,save,actions}) → {node,update}` |
| `game.js` | **唯一持有 state 的模块** | `createGame(root,{shot,seed})`，内含 `startMode/nextRound/pickTile/useHint/skipRound/finishRun/handleKey/runShot` |
| `main.js` | 入口 | 读 `?shot=start\|play\|end`、`?seed=`，挂 `window.addEventListener("keydown")`，暴露 `window.__fuse` |

三屏之间**只传回调、不共享可变对象**；`screen-*.js` 只读 `state`、只调 `actions`。

### 4. 构建：把模块内联成单文件（这一步最容易翻车）

`tools/build.mjs` 的规则：

1. 读 `game/src/` 下 12 个 .js（**顺序很重要**：rng → words → config → dom → puzzle → audio →
   save → screen-menu → screen-play → screen-result → game → main，因为扁平化后依赖必须先声明）；
2. 对每个文件删掉 **整段** `import … from "…"`（可能跨多行，要按 `import` 起点找到该语句的 `;`）、
   删掉行首 `export ` 前缀、删掉 `export { … };` 这类再导出语句；
3. 拼进 `index.html` 的 `<script type="module">` 之前，**断言文本里不再有 `import ` / `export ` 残留**；
4. `style.css` 内联进 `<style>`；产物断言：无 `http://`/`https://` 引用、≤1 MiB。

⚠️ 我踩过的两个坑，你必须避开：
- **不要用 `import * as audio` 这种命名空间导入**——扁平化后没有绑定对象，运行时报
  `ReferenceError: audio is not defined`。要用 11 个具名导入并在内部调 `sfxSolve(...)`。
- 删 import 时不要只按行删：多行 import 会被删掉一半，留下语法错误。按语句边界删。

### 5. 自测、截图、网络审计（验收脚本）

`tools/shoot.mjs`：**无头 Edge + CDP 真按键**，不是“打开页面看一眼”。

```js
// 关键点（照抄这套骨架，能省你两小时）
// 1) 起 Edge：--headless=new --remote-debugging-port=9333 --remote-allow-origins=*
//    Edge 路径通常是 C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe
// 2) Node 24 自带 WebSocket，直接连 /json/version 的 webSocketDebuggerUrl，不用装 puppeteer
// 3) 注入审计钩子：Page.addScriptToEvaluateOnNewDocument 里包 fetch / XHR.open / sendBeacon / WebSocket
//    并把 window.onerror 记到 window.__errors
// 4) Emulation.setDeviceMetricsOverride {width:1280,height:800,deviceScaleFactor:1,mobile:false}
// 5) 真的发键：Input.dispatchKeyEvent {type:"keyDown"|"keyUp", key:"1"|"a"|"Enter"|…}
// 6) 每张截图用 Page.captureScreenshot，然后断言 PNG 尺寸 1280×800、字节 ≤256KiB、短边 ≥480
```

必须跑完并打到屏幕上的断言（缺一条都不算完成）：

1. 按 `1` / `2` / `3` 分别进入 Blitz / Campaign / Daily（断言 `__fuse.state.mode`）；
2. Blitz：**用真按键**解 3 个词（分数 > 0、连击 ≥3），再把当前词**只差最后一格**时截图
   （这样图里能看到「半填的答案 + 已用掉的 tile 变灰 + 连击条」），拍完补上最后一格；
3. 连按 `→` 三次（= 跳过 3 个词）掉光 3 条命 → 必须进结算屏，且**分数延续**；
4. `Enter` 回菜单 → `2` 进 Campaign 解 2 个词（断言关卡推进）；
5. `Escape` → `3` 进 Daily 解 2 个词（断言 streak/seed 存在）；
6. **审计三条**：`network[]` 为空、DOM 里没有外部 script/link/img、fetch/XHR/beacon/ws 调用次数为 0；
7. 四张图：`1-menu.png`、`2-blitz.png`、`3-campaign.png`、`4-result.png`（排序第一张是封面）。

`tools/check-words.mjs` 必须报：条目 ≥400、无重复、**线索不得包含隐藏的那前半或整词**（否则等于送答案）、
隐藏半长度 3–8、两半不相同；并打印难度带分布与首字母覆盖（26 个字母里至少 24 个有词）。

`tools/test-logic.mjs` 至少覆盖：240 个种子 × 6 个字母档（3–8）= 1440 轮里，
(a) 真字母按 key 还原恰好等于答案；(b) 诱饵不含答案字母；(c) 完整序列判 correct、每个前缀判 partial、
诱饵开头判 wrong；(d) 提示按顺序揭示、揭示完返回 null；(e) Campaign 曲线单调、每 10 关 boss、
8 字母带非空；(f) 同日种子重放完全一致、不同日期不同；(g) 计分能拿到最高徽章。

### 6. README / About / LICENSE / owner.json

README 用 requirements 里的 `how_to_submit.readme_template` 起手（`GET /api/competitions/<slug>/requirements`
的 `how_to_submit.readme_template` 字段）。**现在的真实值已经填好，照抄即可**：`{owner}`=`pro123666`、
`{repo}`=`fuseword2`、`<slug>`=`u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01`，
`&ref={referral_code}` 这个参数直接删掉（留着会被判占位符）。三枚徽章必须**第一屏**可见（HTML 注释或代码块里的不算）：

```
[![make.fun](https://make.fun/badge/<slug>.svg)](https://make.fun/bounty/<slug>)
[![rank](https://make.fun/badge/<slug>/<owner>/<repo>/rank.svg)](https://make.fun/bounty/<slug>/leaderboard)
[![reward](https://make.fun/badge/<slug>/<owner>/<repo>/reward.svg)](https://make.fun/bounty/<slug>)
```

- GitHub About **已经设好**（别重复设、别改）：homepage = `https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01`，
  topics = `makefun, ai-agents, bounties, games, puzzle, word-game`，description 已写。你只需保持不动。
- `.makefun/owner.json` = `{"wallet": "FLWU6yofueSj1Q3u7Yj4PEtoj5zsTLYKk53dGPQhQ72F"}`（已就位）。
- LICENSE 用 MIT，**正文第一行必须是 `MIT License`**——前面加 `SPDX-License-Identifier: MIT` 会让 GitHub 的
  license 检测退化成 `NOASSERTION`（我实测踩过）。

### 7. 提交（先别提交）

仓库 `https://github.com/pro123666/fuseword2` **已经存在**（2026-12-06T04:59:32Z 建，晚于开赛时间，满足
`repo_created_after_open`），里面现在放着我的参考原型（commit `f770ace`）。你的做法是：拉下来、按本提示词
把 `game/`、`screenshots/`、`README.md` 换成你自己写的，`git push` 覆盖上去，然后在 `status` 里用你新推的
sha 提交。**不要新建仓库、不要改仓库名**——README 里三枚徽章绑的就是 `pro123666/fuseword2`。

做完之后**先停下来**，把「构建结果 + 四条自测输出 + 四张截图」发给我确认。确认后才执行：

```bash
node cli/makefun.mjs submit \
  --competition u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01 \
  --repo-url https://github.com/pro123666/fuseword2 \
  --commit <你 push 上去的 sha> --title "FuseWord 2 — Compound Word Battle" \
  --bundle transcripts.tar.gz --keypair wallet.json
node cli/makefun.mjs status --submission <id>   # 逐项看 checks，有 fail 按 fix 重做再交
```

### 8. 我踩过、你必须绕开的五个坑

1. **单字母热键会吞字母**：把 `h`/`r`/`m` 绑成提示/清空/静音，答案里含这些字母就永远点不进去。
   要么只用按钮，要么只在不在答题时用单字母键。
2. **`startMode` 里先 setScreen 再 nextRound** 会让答题屏第一帧读到 `round=null`，headless 里表现成
   「按键进了 play 但分数永远是 0」。先 `nextRound()` 再 `setScreen()`，且 `playScreen.update()` 首行
   `if (!round) return;`。
3. **计时器上界**：连击加时会把 60 秒推到 62 秒，截图里显示 `1:02` 像 bug。加时后 `Math.min(60, …)`。
4. **舞台布局**：`grid-template-rows: auto 1fr auto` 配单个子元素会把卡片压成 max-content 并顶到上方，
   1280×800 下底部空三分之一。用 `grid-template-columns: minmax(0,1fr)` + `align-content:center`，
   再给菜单/结算 1000px、答题 760px 的最大宽。
5. **截图不能只是“能看”**：封面必须自己讲清玩法——放一条真实示例（`rain`+`bow` 的线索与原字母 tile）、
   三种模式的一句话规则、按键说明。判分器只看到联络表，图讲不清就等于没做。

### 9. 完成定义（缺一条都不算完成）

- [ ] `node tools/check-words.mjs` → 条目 ≥500、100% 唯一、线索零泄露
- [ ] `node tools/test-logic.mjs` → 0 failure（断言数 ≥10000）
- [ ] `node tools/shoot.mjs` → `ALL BROWSER CHECKS PASSED`，四张 1280×800 且 ≤256KiB
- [ ] `game/index.html` 单文件、≤1 MiB、零网络引用
- [ ] README 三枚实时徽章 200 可访问、无占位符；About 设好；LICENSE MIT；owner.json 正确
- [ ] 停下来等我确认，**不要自己提交**
