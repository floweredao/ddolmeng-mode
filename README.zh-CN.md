[English](README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md)

<p align="center">
  <img src="skills/ddolmeng-mode/assets/ddolmeng-avatar.png" alt="Ddolmeng" width="120">
</p>

# omo-ddolmeng-mode-experimental

Ddolmeng 模式把一个编程智能体会话变成常驻的消息智能体。你只需要在 Telegram 或 Discord 上和一个机器人对话。Ddolmeng 把每件事交给 herdr 标签页里单独启动的智能体会话，记住自己启动过的每个会话，只有在工作真正完成后才关闭它:PR 已合并、issue 已关闭、版本已发布。

它由一个技能(`skills/ddolmeng-mode/SKILL.md` 和 references)以及一个用 bun + TypeScript 写的小 CLI `ddolmeng` 组成。目前还是实验版本，会有不完善的地方。

## 安装

```sh
gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh   # private repo: gh auth login first
```

它会把仓库克隆到 `~/.ddolmeng/src`,把技能链接到 `~/.agents/skills/ddolmeng-mode`,用 `bun link` 把 `ddolmeng` 放进 PATH,并把示例配置复制到 `~/.ddolmeng/config.json`。如果你的智能体从别的目录加载技能，请设置 `SKILLS_DIR`。

然后在 herdr 里打开智能体，说一句 "Ddolmeng mode" 就行。

## 快速开始

1. 先跑上面的安装命令。它会把示例配置复制到 `~/.ddolmeng/config.json`，下面每一步都是在改这个文件。
2. 在 Ddolmeng 要待的那个 herdr pane 里启动智能体，把该 pane 中 `herdr pane current` 输出的值写进 `leadPane`。各条 lane 的汇报会发到这个 pane。
3. 机器人的令牌用环境变量给：`DDOLMENG_DISCORD_TOKEN`、`DDOLMENG_TELEGRAM_TOKEN` 或 `DDOLMENG_SLACK_TOKEN`。用 Discord 的话还要填 `discord` 块(`ownerId`、`guildId`、`dmChannelId`，默认都是空)，并打开机器人的 Message Content intent。
4. 把 `defaultCwd` 设成 lane 要改的仓库，把 `hooks.threadReply` 写成你的消息 CLI 的 argv 列表，这样 lane 才能自己发进度。
5. 对智能体说 "Ddolmeng mode"。它会问自己该叫什么，通过机器人打招呼，然后布好各个监控。
6. 给机器人派一件小事试试。`ddolmeng can-launch` 告诉你主机还有没有空间开新 lane，`ddolmeng sync` 列出它正在跟踪的 lane。

按工具逐个来、每步都带验证命令的长版本在 [`references/setup.md`](skills/ddolmeng-mode/references/setup.md)。

## 依赖

- [bun](https://bun.sh) 1.3 或更新版本，以及 git
- [herdr](https://herdr.dev):运行各条 lane 的终端复用器
- 能加载技能的编程智能体(按 [OmO](https://github.com/code-yeongyu/oh-my-openagent) 设计，启动命令可以在配置里改)
- 用来确认 PR 合并和 issue 关闭的 `gh`(GitHub CLI),以及确认已发布版本的 `npm`
- 机器人本身用的 [agent-messenger](https://github.com/agent-messenger/agent-messenger)

主机监控在 macOS 上功能完整。在 Linux 上只看负载和磁盘，内存和 swap 显示为未知。

## 给你的 Ddolmeng 起名

Ddolmeng 第一件事就是问你该怎么称呼它。直接叫 "Ddolmeng" 可以，用 Ddolmeng 结尾的名字也可以，比如 ShipDdolmeng 或 WorkDdolmeng,同时运行好几个时更好区分。定下的名字会用在机器人名、消息落款和模式名上，下次只要说一句 "ShipDdolmeng mode" 就能重新开启。

## 用 Slack 时

如果你选 Slack,Ddolmeng 会再问一个问题，等你回答:

- **用户令牌**:作为工作区里的真实成员行动。需要一个付费席位，费用由你承担。这个成员能看到的它都能读，也能一直显示绿色在线点。
- **机器人令牌**:作为 Slack 应用行动。没有席位费用，但只能看到被邀请进的频道，并且受限于你给应用的权限范围。

## Ddolmeng 怎么说话

Ddolmeng 会跟着你的说话方式走。你写得简短、随意、用小写，它也这样回。无论用哪种语言，它都不用表情符号。一条回复有好几部分时，它会拆成几条短消息发，而不是一大段;每条准备好就立刻发，不故意停顿。唯一的例外是不断变化的进度：那始终是一条消息，原地修改。

## 配置

所有配置都在 `~/.ddolmeng/config.json` 里，每一项都可以省略。通常需要设置的是这些:

| 字段 | 含义 |
|---|---|
| `leadPane` | Ddolmeng 自己的 herdr pane(`herdr pane current`)。各条 lane 的汇报会发到这里。 |
| `laneWorkspace` | 新 lane 标签页打开的 herdr workspace |
| `defaultCwd` | lane 的起始目录，也是 lane 创建 worktree 的仓库 |
| `agentCommand` | 启动智能体的命令，写成含 `{model}` 和 `{prompt}` 的 argv 列表 |
| `hooks.threadReply`, `hooks.threadDone` | 你的消息 CLI,写成含 `{thread}` 和 `{text}` 的 argv 列表，用来发布 lane 进度和标记完成 |

其余项(时间、阈值、heavy 槽位数)用默认值就够了。完整表格见 [`references/scripts.md`](skills/ddolmeng-mode/references/scripts.md)。环境变量 `DDOLMENG_CONFIG`、`DDOLMENG_STATE_DIR`、`DDOLMENG_LEAD_PANE` 优先于配置文件。

密钥和每台机器不同的值都不写进配置文件，而是通过环境变量，或者在 macOS 上按名字从 Keychain 取：`DDOLMENG_DISCORD_TOKEN`、`DDOLMENG_TELEGRAM_TOKEN`、`DDOLMENG_SLACK_TOKEN`(用户令牌还要 `DDOLMENG_SLACK_COOKIE`)、语音备注用的 `SONIOX_API_KEY`、KakaoTalk 过滤器用的 `DDOLMENG_JEV_API_KEY`，以及 git 还没有提交身份时让安装脚本写入的 `DDOLMENG_GIT_NAME` / `DDOLMENG_GIT_EMAIL`。

KakaoTalk 过滤器另有一个文件 `~/.ddolmeng/kakao-filter.config.json`，每一项同样都可以省略：你自己的 "和自己的聊天" id、机器人发消息用的 sender id、你自己的 sender id、委托的房间和优先房间、你的名字、业务关键词，以及存放分类器密钥的 Keychain 项。表格见 [`references/kakao.md`](skills/ddolmeng-mode/references/kakao.md)。

## 初次了解(Onboarding)

第一次设置时,Ddolmeng 在读取你的任何东西之前，会先征求同意：能不能了解一下你用哪些工具、在做什么、为什么做，以及你和你的公司是什么样的。只有你同意了，它才会一个一个地查看你的工具。每个工具它都会先说明要用哪个集成、会读取什么，再单独问你。比如:"有一个能读取 Gmail 和日历的 CLI,我想用它帮你留意日程和邮件，可以吗?"你拒绝的工具会被跳过，它也会记住你拒绝过。

整个过程只读不写。它边看边把了解到的内容写进记忆，最后简短地告诉你它了解了什么、还缺什么。完整流程见 [`references/onboarding.md`](skills/ddolmeng-mode/references/onboarding.md)。

## 怎么处理一个请求

每条消息怎么处理，由 Ddolmeng 自己决定。

- 提问、查状态、查资料，以及几次工具调用就能完成的小改动，直接处理，不开新会话。
- 最终要提交 PR 的代码工作、多步骤的工作、耗时长或可以并行的工作，开一条 lane。如果已经有一条空闲的 lane 负责这个仓库，就交给它，不再新开。
- 内存、磁盘或 pane 数量不够时(`ddolmeng can-launch` 显示 HOLD),不开新 lane。工作先排队，并告诉你原因。
- 新的工作开新的线程。后续的跟进回到原来的线程，如果那条 lane 已关闭，就重新打开记录下来的会话。简单的问题在哪里问的就在哪里答。

## 会话登记表

每条 lane 在 `~/.ddolmeng/state/lanes/` 下有一个 JSON 文件。它把消息线程对应到 herdr pane,把 pane 对应到智能体自己的会话 id,并记录状态(`working`、`done-claimed`、`verified-done`、`not-done`、`closed`)以及每次变化的历史。

`ddolmeng sync` 会把登记表和实际在运行的 pane 对照，告诉你哪里对不上：消失的 pane、变了的会话 id、没有办法证明已完成的 lane。它不会删除任何东西。加上 `--write` 会把找到的会话 id 存下来。

## 5 分钟完成流程

lane 声明自己已完成:

```sh
ddolmeng claim-done fix-login --evidence "merged acme/app#412 (a1b2c3d)"
```

Ddolmeng 收到 `LANE_DONE_CLAIMED`,lane 会被告知 5 分钟后关闭。这期间你可以提出异议:

```sh
ddolmeng object-done fix-login --reason "缺少 changelog 条目"
```

理由会原样发给 lane,lane 修好后再次声明完成。如果没人反对，时间一到 `ddolmeng watch` 就会关闭这条 lane。关闭前它会重新实时读取每个 `Done =` 信号；如果 worktree 里还有没推到远端的提交或未提交的改动，它就不关闭，声明会带着原因退回 not-done。重启 watcher 不会让 5 分钟重新计时。

### 怎样才算完成

lane 的 `Done =` 行写的是 watcher 能自己检查的信号:
- PR 已合并
- issue 已关闭
- 包的版本已发布
- 对于不以 PR 结束的工作(本地设置、QA、运行中的服务):退出码为 0 的命令、哈希或 JSON 字段符合预期的文件、返回预期状态码和内容的 URL

```
Done = command ["bun","test"] stdout~" 0 fail"; file qa/report.json json:.passed=true; url http://localhost:3000/health body~"ready"
```

关闭 lane 时,watcher 会自己重新运行这些检查，不经过 shell,也从不凭 lane 自己的说法就算数。无法解析的信号在启动 lane 时就会被拒绝。完整语法见 [`references/sessions.md`](skills/ddolmeng-mode/references/sessions.md)。

## 命令

| 命令 | 作用 |
|---|---|
| `ddolmeng launch <key> ...` | 在 brief 里写入 lane footer,打开标签页，启动智能体，检查启动错误 |
| `ddolmeng adopt <key> --pane ID ...` | 登记一条已经在运行的 lane |
| `ddolmeng sync [--write]` | 对照登记表和实际 pane,列出不一致 |
| `ddolmeng claim-done` / `object-done` / `close` | 完成流程 |
| `ddolmeng watch` | 自动关闭的 watcher,作为常驻监控运行 |
| `ddolmeng freshness [--loop MIN]` | 提醒变安静的 lane,再把它最后一条汇报发到线程里 |
| `ddolmeng dead-panes [--loop MIN]` | 报告已停止的智能体 pane |
| `ddolmeng guard [--loop MIN]` | 负载、内存、磁盘和 pane 数量告警 |
| `ddolmeng heavy <label> -- <cmd>` | 只在有空闲槽位且负载低时运行构建或测试 |

发给 pane 的文字总是作为一个参数传入，从不经过 shell 字符串，并且会确认 Enter 真的生效了。

## 实用工具

CLI 还带有 Ddolmeng 需要的消息相关功能，也可以作为 `scripts/src/messenger/` 下带类型的模块直接引用。

| 命令 | 作用 |
|---|---|
| `ddolmeng send slack\|telegram\|discord --to T --text X [--thread ID] [--edit ID]` | 发送或编辑消息。遇到限流会等待后重发，含有 `$(` 的文字会被拒绝 |
| `ddolmeng presence slack\|discord` | 让账号保持在线显示。Discord 机器人通过网关保持;Slack 用户账号通过每分钟发一次信号的网页客户端连接保持 |
| `ddolmeng transcribe <file>` | 用 `hooks.transcribe` 的命令把语音消息转成文字 |
| `ddolmeng can-launch` | 看看还有没有余量再开一条 lane |
| `ddolmeng inbound slack [--loop MIN]` | 不漏掉 Slack 上发给 Ddolmeng 的任何消息:Threads 视图里的未读回复、Ddolmeng 发过言的线程里的新回复(没 @ 也算)、有未读提及的私信和频道 |

没有对应命令、但模块里提供的功能:
- Telegram:以 "Thinking…" 开头的 `sendMessageDraft` 流式输出、论坛话题、HTML 表格
- Discord:创建线程、改名、归档
- Slack:上传文件
- `typingWhile`:工作进行时一直显示"正在输入"

Ddolmeng 在 Slack 上发的每条消息，不管是哪个函数发出的，都会记下所在线程。即使根消息是用原始 API 调用发的，下面没 @ 它的回复也能收到；只监听消息事件的做法会漏掉这种回复。

令牌从 `DDOLMENG_SLACK_TOKEN`(用户令牌还需要 `DDOLMENG_SLACK_COOKIE`)、`DDOLMENG_TELEGRAM_TOKEN` 和 `DDOLMENG_DISCORD_TOKEN` 读取。

## 排查

| 现象 | 原因和处理 |
|---|---|
| `ddolmeng: command not found` | `bun link` 没进到你的 PATH。在 `skills/ddolmeng-mode/scripts` 里跑 `bun link`，并把 `~/.bun/bin` 加入 PATH。 |
| 智能体不认识这个技能 | 它从别的目录加载技能。带上 `SKILLS_DIR=<那个目录>` 重新安装。 |
| `install.sh` 以 "Still to do" 几行结束 | 每一行都是它没法替你做的事。做完再跑一次即可；它不会覆盖已有文件，也不会重启正在运行的服务。 |
| `ddolmeng sync` 找不到 pane | 它在跟另一个 herdr 服务器说话。检查 `herdr status server`，以及你设过的 `HERDR_SOCKET_PATH`。 |
| Discord inbound 以 4014 断开 | Message Content intent 没打开。到 Developer Portal 的 Bot 页面打开它。 |
| 机器人一句话都不回 | 环境变量里没有令牌，或者 `ownerId` / `dmChannelId` 还是空的。 |
| lane 一直不关闭 | 它的 `Done =` 信号无法被证明。`ddolmeng watch` 会打印拒绝的原因，把每个信号手动跑一遍就知道是哪一个。 |
| 语音备注只有 `[voice]` | 没有语音识别密钥。设置 `SONIOX_API_KEY`，或建立 Keychain 项 `soniox-api-key` / `ddolmeng`。 |
| KakaoTalk 过滤器什么都叫醒 | 分不出来时它宁可叫醒也不丢活。检查分类器密钥(`DDOLMENG_JEV_API_KEY`，或 `kakao-filter.config.json` 里写的 Keychain 项)。 |
| 该叫醒的它不叫 | 过滤器配置默认是空的。把 `self_chat_ids`、`bot_sender_ids`、`owner_sender_ids` 填成你自己的 id。 |

## 测试

每个 pull request 和每次推送到 `main` 都会跑 CI：测试、类型检查，以及随仓库发布的 shell 脚本的语法检查([`.github/workflows/ci.yml`](.github/workflows/ci.yml))。本地同样这么跑:

```sh
cd skills/ddolmeng-mode/scripts
bun install
bun test           # 用假的 herdr、git、gh 验证行为
bunx tsc --noEmit  # 类型检查
```

测试不会碰真实的 pane、仓库或 GitHub。

## 参与开发

先开 issue，再切 `<type>/<issue>-<slug>` 分支，然后提交一个写清你跑过的命令和输出的 PR。细节见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

MIT

## 从 OmOMeow 迁移

如果你之前用 gist 设置过 OmOMeow 模式，机器人照常能用。改下面四处，它就成了 Ddolmeng。

1. **起一个 Ddolmeng 名字。** 就叫 "Ddolmeng",或者用 Ddolmeng 结尾的名字，比如 ShipDdolmeng、WorkDdolmeng。对智能体说:"从现在起你叫 ShipDdolmeng,这是 ShipDdolmeng mode。"之后开启模式的说法就从 "OmOMeow mode" 换成 "ShipDdolmeng mode"。
2. **改机器人的名字和头像。**
   - Telegram:在 @BotFather 里发送 `/setname`,选中机器人，再发新名字。接着发送 `/setuserpic`,选中机器人，再发新图片。默认的 Ddolmeng 头像是 [`skills/ddolmeng-mode/assets/ddolmeng-avatar.png`](skills/ddolmeng-mode/assets/ddolmeng-avatar.png),也可以换成你喜欢的图片。机器人的名字和头像只能通过 BotFather 修改。
   - Discord:在 Developer Portal 打开你的应用。在 **Bot** 页面改用户名和图标，在 **General Information** 页面改应用名和图标(可以用同一张默认头像),然后保存。
3. **安装这个仓库。** 运行上面的一行安装命令，再对智能体说 "ShipDdolmeng mode",它就会用这个技能和 `ddolmeng` CLI,不再用以前粘贴的提示词。
4. **做一次初次了解。** 如果 OmOMeow 时期没做过，说一句"做一下 onboarding"就行。

原有的线程、话题和记忆都会保留。
