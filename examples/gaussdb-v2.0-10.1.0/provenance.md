# 素材来源记录

这是 releaseclip 的第三方演示，不是华为云或 GaussDB 的官方发布。成片里的每一句口播和每一块画面都要能在这里找到。没有记录的素材不要放进视频。

文案由公开文档改写，不是逐字摘录。GaussDB、华为云是权利人的商标，这里只用来指认文档里的产品，不作为品牌资产使用。本目录不包含华为标识、产品截图或控制台录屏。

| 素材 | 类型 | 来源 | 授权 | 用在哪 | 备注 |
| --- | --- | --- | --- | --- | --- |
| changelog.md / script.md | 口播文案 | 下表三份公开文档，人工改写 | 转述用于本仓库演示；不声称获得华为授权或背书 | 全片口播与字幕 | 发布前仍以公告原文为准 |
| composition/index.html | 原创字卡 | releaseclip 根据口播生成的排版，无截图 | 本仓库原创画面 | 全片画面 | 无商标图形，无第三方截图 |
| 字体 | 字体 | 渲染机上的 Noto Sans CJK SC、文泉驿微米黑或 Droid Sans Fallback | 按各字体许可证使用；仓库不内嵌字体文件 | 字幕 | 成片若单独再分发字体文件，需另核许可证 |
| 背景音乐 | 音乐 | 不使用 | 不适用 | 全片 | 无配乐，无音效，无合成语音 |
| preview/*.png | 预览静帧 | 浏览器打开 composition/index.html 加 ?scene= 后截取 | 本仓库原创画面 | 审片 | 与成片同一套字卡 |
| demo.mp4 | 成片 | HyperFrames 0.10.23，`--quality high --crf 12`，渲染 composition/index.html | 本仓库原创画面 | 供审片 | 无音轨。1080×1920，30 fps，32 秒，960 帧，视频码率约 294 kb/s。正文每 1.55 秒出现一行。不是 releaseclip CLI 编码的；交接文件用 externalEncode 指向它 |

## 文案出处

页面内容会更新。下面的「页面更新时间」是抓取当天页面上标出的时间，不是本仓库的提交时间。

| 文档 | URL | 页面更新时间 | 用到的事实 |
| --- | --- | --- | --- |
| V2.0-10.x 版本（内核版本发布记录） | https://support.huaweicloud.com/bulletin-gaussdb/gaussdb-bulletin_0018.html | 2026-10-20 | V2.0-10.1.0（2026.10）里与本片有关的条目：在线 VACUUM FULL 与存量数据密钥轮转、表加密属性变更、极致 RTO 备机 RC、极致 RTO 新框架、传统审计、透明加密密钥管理、json_extract、安全加固。未入片的条目仍以该表为准 |
| GaussDB 版本策略 | https://support.huaweicloud.com/bulletin-gaussdb/gaussdb-bulletin_0006.html | 2026-11-04 | V2.0-10.1.0 的华为云 Release 时间为 2026 年 10 月。生命周期日期没有写进口播 |
| 数据库引擎版本说明 | https://support.huaweicloud.com/productdesc-gaussdb/gaussdb_01_012.html | 2026-10-20 | 数据库引擎 V2.0-10.1.0 对应内核引擎 507.1.0 |

许可说明：文字依据上述华为云公开文档改写，仅用于演示 releaseclip。不表示华为或华为云认可、赞助或参与本片。不要把华为云图标、产品界面截图或文档配图放进成片，除非另行取得明确许可。
