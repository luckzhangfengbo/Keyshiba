# AI 伴侣接入指南

从零开始把 AI 编程助手接到 KeyShiba 桌宠。全程复制粘贴，不用写代码。

## 它是什么

接 AI 伴侣就是让桌宠和你的 AI 助手联动，包含两件事：

- **MCP**：让 AI 能调用工具控制桌宠（捏宠物、换皮肤、改设置）。
- **Hooks**：让桌宠知道 AI 在干嘛，头顶实时显示 `思考 / 写代码 / 等你确认 / 完工 / 报错` 气泡并自动打字。

两个都配才完整：只配 MCP 看不到状态，只配 Hooks AI 不能主动操作。

## 第一步：准备

1. 安装并启动 KeyShiba，让宠物保持运行。MCP 和 Hooks 都依赖它的本机服务。
2. 确认服务正常（默认端口 27420）：

   ```powershell
   Get-NetTCPConnection -LocalPort 27420 -State Listen
   ```
   有输出就正常；没输出说明桌宠没开或端口改过。

3. 确认你在用哪个 AI 客户端。

## 第二步：复制配置（推荐）

1. 在桌宠身上**点右键**或点托盘图标，打开设置菜单。
2. 找到 **「AI 任务联动 & MCP」** 卡片（第 3 张，太阳/齿轮图标）。如果折叠着，先点标题把开关打开。
3. 展开后有两个按钮：

   | 按钮 | 用法 |
   | --- | --- |
   | **复制 MCP 配置** | 粘贴到客户端的 MCP 配置文件 |
   | **同步 AI 任务状态** | 整段发给 AI，让它自动配 Hooks（它就是 Hooks 配置） |

4. 点一下变成「已复制」（约 1.8 秒）即成功。
5. 粘贴后**重启客户端**生效。

## 第三步：手动配置（可选）

**MCP** — 放在客户端配置的 `mcpServers` 下：

```json
{
  "mcpServers": {
    "keyshiba": {
      "url": "http://127.0.0.1:27420/mcp"
    }
  }
}
```

Stdio 写法（通用兜底）：

```json
{
  "mcpServers": {
    "keyshiba": {
      "command": "D:\\zfb\\软件安装目录\\Keyshiba\\KeyShiba.exe",
      "args": ["--mcp"]
    }
  }
}
```

路径换成你自己的安装路径。

**Hooks** — 以 CodeBuddy 为例，合并进 `~/.codebuddy/settings.json`（保留原有内容），exe 路径换成你自己的：

```json
{
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "\"<exe路径>\" --hook --source WorkBuddy", "timeout": 3 }] }],
    "PreToolUse": [{ "matcher": ".*", "hooks": [{ "type": "command", "command": "\"<exe路径>\" --hook --source WorkBuddy", "timeout": 3 }] }],
    "PostToolUse": [{ "matcher": ".*", "hooks": [{ "type": "command", "command": "\"<exe路径>\" --hook --source WorkBuddy", "timeout": 3 }] }],
    "PostToolUseFailure": [{ "matcher": ".*", "hooks": [{ "type": "command", "command": "\"<exe路径>\" --hook --source WorkBuddy", "timeout": 3 }] }],
    "PermissionRequest": [{ "hooks": [{ "type": "command", "command": "\"<exe路径>\" --hook --source WorkBuddy", "timeout": 3 }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "\"<exe路径>\" --hook --source WorkBuddy", "timeout": 3 }] }],
    "SessionEnd": [{ "hooks": [{ "type": "command", "command": "\"<exe路径>\" --hook --source WorkBuddy", "timeout": 3 }] }]
  }
}
```

7 个事件覆盖：提交问题、调用工具前后、工具失败、等待确认、任务停止、会话结束。

## 各客户端配置文件位置

| 客户端 | 配置文件 |
| --- | --- |
| CodeBuddy / WorkBuddy | `~/.codebuddy/settings.json` + `~/.codebuddy/mcp.json` |
| Claude Code | `~/.claude/settings.json` |
| Cursor | `~/.cursor/hooks.json`（扁平结构） |
| Windsurf | `~/.codeium/windsurf/hooks.json` |
| Codex CLI | `~/.codex/config.toml` + `~/.codex/hooks.json` |
| Gemini CLI | `~/.gemini/settings.json` |
| Qwen Code | `~/.qwen/settings.json` |

`~` 是用户主目录，Windows 下通常是 `C:\Users\<用户名>`。其他客户端见 [MCP 工具参考](../参考手册/模型上下文协议工具.md)。

## 第四步：验证

重启客户端后：

1. 让 AI 列出 MCP 工具，能看到 `list_cats`、`set_agent_status` 就是 MCP 通了。
2. 发一条验收事件，桌宠应冒气泡：

   ```bash
   curl -X POST http://127.0.0.1:27420/hook -H "Content-Type: application/json" -d '{"status":"done","source":"测试","text":"连接成功"}'
   ```
   返回 `{"ok":true}` 即成功。
3. 让 AI 做件事，桌宠应自动敲键盘、切换状态气泡。

## 常见问题

- **配了 Stdio 看不到宠物**：正常，`--mcp` 模式不启动界面。另开一份桌宠即可。
- **没气泡**：桌宠没运行、端口改过、Hooks 没装对、或改完没重启客户端。
- **网页版 AI 接不上**：网页访问不了本机 `127.0.0.1`，用桌面客户端。
- **只看到工具没状态**：只配了 MCP，再点「同步 AI 任务状态」补 Hooks。
- **改坏了想还原**：用改之前的备份文件，或重新从桌宠界面复制。
