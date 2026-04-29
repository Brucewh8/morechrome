#!/bin/bash

# 获取当前脚本所在目录的绝对路径，无论在哪里双击都可以精确定位
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

echo "=========================================="
echo "🚀 正在启动 MoreChrome 防关联指纹系统..."
echo "=========================================="

# 启动后端服务
echo "➡️ 启动 Backend 系统服务 (端口 3001)..."
cd "$DIR/backend"
npm start &
BACKEND_PID=$!

# 启动前端服务（强制绑定 localhost，禁止局域网访问）
echo "➡️ 启动 Frontend 管理界面 (端口 4479)..."
cd "$DIR/frontend"
npm run dev -- --host 127.0.0.1 --port 4479 --strictPort --clearScreen false &
FRONTEND_PID=$!

# 这里非常重要：注册一个极其强力的陷阱 (Trap)
# 只要用户按 Ctrl+C 或者直接点击窗口红叉关闭终端，都会触发这里自动杀掉那一堆 Node 僵尸进程！
# 增加端口终极清洗：防止 npm 启动造成的子孤儿进程漏网
trap "echo -e '\n🛑 正在安全关闭所有服务...'; kill -9 $BACKEND_PID $FRONTEND_PID 2>/dev/null; lsof -ti:3001 | xargs kill -9 2>/dev/null; lsof -ti:4479 | xargs kill -9 2>/dev/null; exit" SIGINT SIGTERM EXIT

echo "⏳ 等待服务初始化 (约 3 秒)..."
sleep 3

echo "=========================================="
echo "✅ 系统核心服务已全部就绪！"
echo "🌐 请在任意浏览器中手动访问以下地址进入控制面板："
echo "👉 http://localhost:4479"
echo "------------------------------------------"
echo "💡 (后台系统运行中，请保持本黑色窗口开启)"
echo "🛑 直接关闭本窗口即可一键销毁所有后台进程。"
echo "=========================================="

# 挂起等待监听，不要让窗口一闪而过
wait
