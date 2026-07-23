# 百炼图文仿写客户端

Electron 桌面端：抖音/小红书登录解析 → 文案润色/仿写 → `qwen-image-2.0` 生图 → 导出由人工发布。

## 开发（macOS）

```bash
npm install
npm run dev
```

1. 打开「设置」填写百炼 API Key  
2. 「平台登录」中登录抖音/小红书  
3. 工作台粘贴链接解析，或手动贴文案/上传图后开始仿写  

## 打包 Windows

```bash
npm run dist
```

产物在 `release/`。

## 说明

- API Key 使用 Electron `safeStorage` 加密保存在本机  

- 四主题可切换并持久化  
- 账单与余额请在设置页打开「百炼控制台」查看  

