# MoreChrome

[English README](./README.md)

MoreChrome 是一个本地运行的多 Profile Chrome 管理器，提供代理管理、独立运行环境，以及面向自动化场景的轻量 MCP 服务。

## 功能

- 创建、编辑、启动、删除独立浏览器 Profile。
- 维护可复用代理，并把代理绑定到指定 Profile。
- 默认把运行时数据存放在仓库外，减少误提交风险。
- 提供本地 MCP 兼容接口，方便自动化脚本接入。
- 支持 Windows 的 Electron 打包，以及 macOS 原生启动器打包。

## 目录结构

```text
backend/   Express API、Profile 存储、浏览器启动逻辑、MCP 服务
frontend/  React + Vite 管理面板
electron/  Windows 桌面壳
macos/     macOS 启动器、图标和打包脚本
```

## 运行要求

- Node.js 18+
- npm
- 本机已安装 Google Chrome
- 如需桌面打包，需要 macOS 或 Windows 环境

## 本地开发

安装依赖：

```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

分别启动后端和前端：

```bash
npm --prefix backend start
npm --prefix frontend run dev -- --host 127.0.0.1 --port 4479
```

然后访问 [http://127.0.0.1:4479](http://127.0.0.1:4479)。

如果你在 macOS 上，也可以直接执行：

```bash
./start.command
```

## 配置

可提交的默认配置放在 [`backend/config.json`](./backend/config.json)。如果需要本机专用配置，请新建 `backend/config.local.json`，该文件已加入 Git 忽略。

示例：

```json
{
  "profileDataDir": "~/morechrome",
  "executablePath": "/path/to/Google Chrome"
}
```

Chrome 路径查找顺序：

1. `MORECHROME_CHROME_PATH`
2. `backend/config.local.json`
3. `backend/config.json`
4. 当前平台的默认安装路径
5. Puppeteer 自带浏览器路径

## 数据与隐私

- Profile、代理和设置等运行时数据默认保存在 `~/morechrome`，不在仓库内。
- 后端默认只监听本机回环地址 `127.0.0.1`。
- `backend/config.local.json` 这类本地覆盖文件不会进入 Git。
- 构建产物、日志、缓存文件和 `node_modules` 不应纳入版本控制。

## 打包

Windows：

```bash
npm run dist:win
```

macOS：

```bash
./macos/build_app.sh
```

## 许可证

本项目使用 [`AGPL-3.0-only`](./LICENSE)。

- 允许商业使用。
- 如果你分发修改版本，必须按 AGPLv3 提供对应源码。
- 如果你把修改版本作为网络服务提供给用户使用，也必须向这些用户提供对应源码。
- 本软件按“无担保”方式提供。

## 推送前的仓库清理

这个仓库此前已经跟踪了依赖目录和前端构建产物。首次公开推送前，建议先把它们从 Git 索引中移除，但保留本地文件：

```bash
git rm -r --cached backend/node_modules frontend/node_modules frontend/dist .DS_Store backend/.DS_Store macos/.DS_Store
```

之后再检查暂存区并提交。
