# MoreChrome Windows 10 x64 打包

## 产物

执行下面命令后会生成：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm run dist:win
```

输出目录：

- `release/win-unpacked/`
- 主程序：`release/win-unpacked/MoreChrome.exe`

## 运行要求

- Windows 10 64 位
- 本机已安装 Google Chrome

后端会按以下顺序寻找 Chrome：

1. `MORECHROME_CHROME_PATH`
2. `backend/config.local.json` 或 `backend/config.json` 的 `executablePath`
3. Windows 默认安装目录：
   - `%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe`
   - `%ProgramFiles%\Google\Chrome\Application\chrome.exe`
   - `%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe`

## 说明

- Windows 桌面版基于 Electron，内置后端和前端，不依赖外部 Node.js。
- `win-unpacked` 是可直接拷贝到 Windows 机器运行的目录包。
