# MoreChrome macOS App 封装

## 一键打包

打包产物仅支持 Apple Silicon（M 系列处理器，`arm64`），不支持 Intel Mac。

在仓库根目录执行：

```bash
./macos/build_app.sh
```

如需重生成应用图标（`macos/MoreChrome.icns`）：

```bash
./macos/generate_icon.sh
```

完成后会生成：

- `macos/build/MoreChrome.app`

## 运行

```bash
open "macos/build/MoreChrome.app"
```

App 启动后会：

1. 自动启动后端服务（`127.0.0.1:3001`）
2. 自动启动 MCP 服务（`127.0.0.1:39200`，JSON-RPC endpoint: `/mcp`）
3. 自动加载内置前端静态资源
4. 在原生 macOS 窗口内嵌 `WKWebView` 显示管理面板（非浏览器标签页）

## 依赖

- 需要本机存在 Node.js（支持 bundled node、Homebrew、`~/.nvm`、PATH 检测）
- 需要可用的 Xcode Command Line Tools（用于编译 native launcher）
- `backend/node_modules` 必须可用（脚本会直接打包进 App）
