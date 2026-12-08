#!/usr/bin/env node
import { readFileSync } from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { initProject, writeChecklist, writeRenderHandoff, writeScript } from "./commands.js";
import { packageRoot } from "./paths.js";

const pkg = JSON.parse(readFileSync(path.join(packageRoot(), "package.json"), "utf8")) as { version: string };

const program = new Command();
program
  .name("releaseclip")
  .description("把产品更新日志和本地素材整理成竖屏短视频草稿、复核清单和素材来源记录。不渲染、不上传。")
  .version(pkg.version)
  .showHelpAfterError();

program
  .command("init")
  .argument("[dir]", "项目目录", ".")
  .option("-n, --name <name>", "项目名称，默认用目录名")
  .option("-f, --force", "覆盖已有模板文件")
  .description("创建项目目录，放入更新日志、复核清单、来源记录和示例")
  .action(async (dir: string, options: { name?: string; force?: boolean }) => {
    await run(() => initProject({ dir, name: options.name, force: Boolean(options.force) }));
  });

program
  .command("script")
  .description("根据 changelog 写口播草稿。没有 API key 时写占位稿，不访问网络")
  .option("-p, --project <dir>", "项目目录", ".")
  .option("-c, --changelog <file>", "更新日志路径")
  .option("-o, --out <file>", "口播稿输出路径")
  .option(
    "-m, --media <path>",
    "本地截图或录屏，可重复传入",
    (value: string, previous: string[]) => {
      previous.push(value);
      return previous;
    },
    [] as string[],
  )
  .action(async (options: { project: string; changelog?: string; out?: string; media?: string[] }) => {
    await run(() =>
      writeScript({
        projectDir: options.project,
        changelog: options.changelog,
        out: options.out,
        media: options.media ?? [],
        env: process.env,
      }),
    );
  });

program
  .command("checklist")
  .description("写出人工复核清单：事实、字幕、素材来源、音乐授权")
  .option("-p, --project <dir>", "项目目录", ".")
  .option("-o, --out <file>", "清单输出路径")
  .action(async (options: { project: string; out?: string }) => {
    await run(() => writeChecklist({ projectDir: options.project, out: options.out }));
  });

program
  .command("render")
  .description("写出 HyperFrames 交接 JSON 和下一步。不安装、不调用 HyperFrames，不出片")
  .option("-p, --project <dir>", "项目目录", ".")
  .option("-o, --out <file>", "交接 JSON 路径")
  .option("--fps <n>", "记入交接文件的帧率", "30")
  .option("--quality <level>", "记入交接文件的质量：draft、standard、high", "draft")
  .action(async (options: { project: string; out?: string; fps: string; quality: string }) => {
    await run(() =>
      writeRenderHandoff({
        projectDir: options.project,
        out: options.out,
        fps: options.fps,
        quality: options.quality,
      }),
    );
  });

async function run(action: () => Promise<{ lines: string[] }>): Promise<void> {
  try {
    const result = await action();
    for (const line of result.lines) console.log(line);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

await program.parseAsync(process.argv);
