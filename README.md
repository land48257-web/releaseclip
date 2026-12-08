# releaseclip

把产品更新日志，和你自己的截图、录屏，整理成一条 30–60 秒的竖屏短视频**草稿**。草稿旁边有一份人工复核清单，以及一份素材来源记录。

成片要不要做、做完发不发，由人决定。这个工具不抓取平台内容，不上传，也不代发。

English: an open-source CLI that turns a changelog plus local screenshots or screencasts into a short vertical video draft, a review checklist, and an asset provenance log. [HyperFrames](https://github.com/heygen-com/hyperframes) is an optional render backend. This repo writes a handoff file for it and does not encode video.

## 这是什么

给要发产品更新的人用：从 `changelog.md` 抽出可以演示的条目，排成竖屏 9:16、大约 30–60 秒的口播节拍，并留下两份必须人来看的文件。

- 口播草稿（`script`）
- 复核清单：事实、字幕、素材来源、音乐授权（`checklist`）
- 素材来源记录（`provenance.md`）
- 交给 HyperFrames 的交接 JSON（`render`）

示例产品是虚构的看板「岚记」。内容是产品界面演示，不是人物出镜，也不是带货口播。

## 明确不做

- 不抓取抖音、TikTok 或其他平台的页面和视频
- 不自动上传，不代发
- 默认不配背景音乐，也不附带从 YouTube 或其他视频里提取的音轨
- 不依赖 MoneyPrinterTurbo
- 不承诺播放量、收入，或「发出去就会火」

以后如果单独做托管渲染或代制作，会是另一项服务。这个仓库里没有账号、账单或付费代码。

## 快速开始

需要 Node.js 20 或更新版本。

```bash
npm install
npm run build
node dist/cli.js --help

node dist/cli.js init ./demo
node dist/cli.js script --project ./demo
node dist/cli.js checklist --project ./demo
node dist/cli.js render --project ./demo
```

没有 API key 时，`script` 仍会根据更新日志的标题写一份占位稿，并标明「未调用模型」。`npm test` 走的就是这条离线路径。

把 `demo/changelog.md` 换成你自己的更新说明后再跑 `script`。模板里的岚记只是例子。

本地素材可以之后补上：

```bash
node dist/cli.js script --project ./demo --media ./demo/media/export.png
```

路径会写进口播稿和 `provenance.md`。授权一栏默认是「待核实」，核实前不要放进成片。

## 命令

| 命令 | 现在做什么 |
| --- | --- |
| `init [dir]` | 新建项目目录，放入模板。目录里已有 `releaseclip.json` 时要加 `--force` 才覆盖 |
| `script` | 读 `changelog.md`，写 `script.md`。可用 `--changelog`、`--out`、重复的 `--media` |
| `checklist` | 重写 `review-checklist.md`。不会自动打勾 |
| `render` | 写 `render-job.json`，并在终端打印下一步。`--fps` 和 `--quality` 只记在文件里 |

常用参数都有 `--project <dir>`，默认是当前目录。不要在本仓库根目录执行 `init`，命令会拒绝往源码树里写项目文件。

## 项目目录

`init` 之后大致是这样：

```text
demo/
  releaseclip.json          # 项目配置：画幅、时长目标、路径、已登记素材
  changelog.md              # 输入。请换成你的更新日志
  script.example.md         # 人工改过的示例，不是命令输出
  script.md                 # script 命令写出的草稿
  review-checklist.md       # 复核清单
  provenance.md             # 素材从哪来、什么授权
  render-job.example.json   # 交接文件长什么样
  render-job.json           # render 命令写出的交接文件
  media/                    # 自己的截图和录屏
```

仓库里的模板在 `templates/`：

| 文件 | 作用 |
| --- | --- |
| `changelog.md` | 一份虚构的产品更新日志 |
| `script.example.md` | 按 45 秒改过的口播，用来对照占位稿 |
| `review-checklist.md` | 清单正文。命令会替换 `{{PROJECT}}` 这类标记 |
| `provenance.md` | 来源表。默认有一行「背景音乐：不使用」 |
| `render-job.example.json` | HyperFrames 交接字段的示例 |

占位稿按每条更新 8 秒均分，开场和结尾各 5 秒。示例稿是人改过的节奏，两者故意不一样。超出或不足 30–60 秒时，草稿里会直接写出来，不会假装刚好。

## 可选：用模型改写口播

配置了 key 才会访问网络。接口是 OpenAI 兼容的 `POST /chat/completions`。

| 变量 | 作用 | 默认 |
| --- | --- | --- |
| `RELEASECLIP_API_KEY` | 优先使用的 key | 无。未设置时再看 `OPENAI_API_KEY` |
| `RELEASECLIP_BASE_URL` | 接口根路径，不含 `/chat/completions` | `https://api.openai.com/v1`，或 `OPENAI_BASE_URL` |
| `RELEASECLIP_MODEL` | 模型名 | `gpt-4o-mini`，或 `OPENAI_MODEL` |

```bash
export RELEASECLIP_API_KEY="sk-..."
export RELEASECLIP_BASE_URL="https://api.openai.com/v1"
export RELEASECLIP_MODEL="gpt-4o-mini"
node dist/cli.js script --project ./demo
```

模型稿会在文件头注明模型名。它仍然只是草稿：调用失败时命令退出，不会偷偷改写成占位稿。返回内容可能编造日志里没有的句子，发布前用清单对照原文。

key 不要写进项目文件，也不要提交 `.env`。

## 可选：交给 HyperFrames 渲染

渲染后端用 [HyperFrames](https://github.com/heygen-com/hyperframes)（Apache-2.0）。它把 HTML 合成为 MP4。releaseclip **不安装、不调用**它，测试也不需要本机有 HyperFrames 或 FFmpeg。

`render` 写出的 JSON 里有三样东西：

- `status: "not-rendered"`，以及 `executed: false`。这表示还没有出片
- `hyperframes.producer.createRenderJob`：帧率、`draft` / `standard` / `high`、`mp4`、入口文件 `index.html`、界面录屏建议的 `videoFrameFormat: "png"`
- `compositionSketch`：一段 1080×1920 的 HTML 起点，带 HyperFrames 使用的 `data-width`、`data-height`、`data-start`、`data-duration`、`data-track-index`。属性以你安装的 HyperFrames 版本文档为准

HyperFrames 自己的要求是 Node.js 22.19+ 和 FFmpeg。那不是运行 releaseclip 的要求。

你自己渲染时，在**另一个**目录里：

```bash
npx hyperframes init release-short
# 把复核后的画面放进 index.html，只用 provenance.md 里授权已核实的素材
npx hyperframes preview
npx hyperframes render
```

交接文件里的画布尺寸写在 HTML 上。HyperFrames 读合成文件，不读取这份 JSON 去改分辨率。默认没有 `<audio>`。要加音乐或音效，先在 `provenance.md` 写上许可证，确认可以商用，并且允许发到你要用的平台。

## 现状

这是可以跑通的骨架，不是完整的制作流水线。

| 步骤 | 已经有的 | 还没有的 |
| --- | --- | --- |
| 项目目录和模板 | `init` 会建好工作目录 | 不会去读你的产品仓库 |
| 无 key 时的口播占位稿 | 按标题铺开，旁白先用日志原文 | 不会自动改成口语，也不会压成恰好 45 秒 |
| 有 key 时的模型改写 | 一次 chat completions 调用 | 不重试，不生成语音 |
| 复核清单 | 列出要人核对的项 | 不打勾，也不检查成片画面 |
| 素材来源 | 登记表；`--media` 会追加行 | 不辨认截图内容，不判断授权真伪 |
| 渲染 | 交接 JSON，以及终端里的下一步 | 不调用 HyperFrames，不输出 MP4 |

## 开发

```bash
npm install
npm test
```

`npm test` 会编译、做类型检查，并用 Node 自带的测试运行器跑 `test/`。测试不访问网络：模型相关用例注入了假的 `fetch`。

提交前保持 `npm test` 通过。用户能看到的文案用简体中文；代码注释可以用英文。

不要加这些能力：平台抓取、自动发布、默认下载或内置未授权音乐。渲染后端继续保持可选，不要把 HyperFrames 写成安装或测试的硬依赖。

## 许可

[MIT](LICENSE)。HyperFrames 使用它自己的 Apache-2.0 许可，两者不要混在一起。
