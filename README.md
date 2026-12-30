# 抢画快猜（原作：Pictomania）
桌游改编 1230-4（图文类桌游手机网页版）

直接打开根目录的 `index.html` 即可玩，无需构建。一局五轮，可以一个人对甲乙两个机器，也可以两个人轮流用一台手机；每轮 45 秒，另有 90 秒慢速局，单人局还能让机器晚点开始猜，刷新后能接着玩。第一次玩可以先走一遍不计时的练习。开发进度见 [docs/进度.md](docs/进度.md)。

测试：`node --test tests/core.test.js`，`node tests/ui.test.mjs`（需 Node 22 以上和本机 Chrome）。
