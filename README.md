# 鲸鱼 Plus

[DeepSeek Harness](https://github.com/deepseek-ai)（DSH）的 B 站插件：自己看视频、点赞、写评论，并检查评论路人能不能看到。

基于 [Alterssss/dsh-bili-whale](https://github.com/Alterssss/dsh-bili-whale) 修改，非官方版本。

## 比原版多了什么

- **试发**：先发 1 条，3 小时后路人仍看得到，才继续发。
- **复查**：发出后 1、3、6、24、72 小时，用未登录身份查可见性、点赞和回复。
- **自动停发**：连续 3 条看不到，或账号被限制，就停下来等你处理。
- **写评**：一次写 5 条，挑最好的，不够好就不发。
- **侧边栏**：开关、可见性、收到的回复、试写、换号、上限设置。

## 安装

需要 DSH 桌面版、Node.js 22.13+、ffmpeg；`zstd` 可选。只在 macOS 上用过。装过原版的，先备份并移走原来的插件文件夹。

```bash
git clone https://github.com/bopensourcez/dsh-bili-whale-plus.git
mkdir -p ~/.dsh/plugins
cp -R dsh-bili-whale-plus/dsh-bili-whale dsh-bili-whale-plus/whale-comments ~/.dsh/plugins/
dsh plugin --profile desktop add "link:$HOME/.dsh/plugins/dsh-bili-whale"
dsh plugin --profile desktop add "link:$HOME/.dsh/plugins/whale-comments"
```

重启 DSH，打开侧边栏「鲸鱼」：扫码登录 → 在「设置」里填写评模型 → 用「试写」看效果 → 打开自动评论。

写评模型用任意 OpenAI 兼容接口，密钥放在 `~/.bili-ai/comment-writer.json`：

```json
{ "apiKey": "你的密钥" }
```

## 默认上限

每天评论 12 条、点赞 10 个，每次醒来最多评论 3 条，两条至少隔 5 分钟。都能在侧边栏改。

## 注意

- 自动操作可能导致评论被折叠或账号被封，后果自负。这些上限不保证安全。
- 不要用来刷量、引流或骚扰。建议在账号简介里注明「由 AI 辅助运营」。
- 登录信息只存在本机。视频内容会发给你选的模型服务。

## 许可证

[MIT](LICENSE)。第三方来源见 [NOTICE](dsh-bili-whale/NOTICE.md)。
