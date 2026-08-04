# delta_rewrite_client

Electron 桌面端：抖音 / 小红书登录解析 → 文案润色 / 仿写 → 生图 → 导出后由人工发布。

当前版本：**v0.3.1**

## 功能概览

- **工作台**：素材 / 生成 / 规则分区；支持链接解析或手贴文案、上传参考图
- **提示规则**：润色 / 仿写 / 图生图 / 文生图 / 反向提示；支持本次加料与保存到规则库
- **获客**：关键词或作品链接采集抖音 / 小红书评论；本机按线索规则判断后写入线索中心；支持筛选、跟进状态与定时复采（无服务端）
- **侧栏分区**：养号（仿写润色）、获客（采集与线索）、通用（设置等）
- **备份恢复**：zip 备份（含历史任务图片）；自动备份、导入导出；目录大小可配置（默认 100MB）
- **多主题**、本机用量估算、结果图预览与另存
- **干净卸载**：安装目录内 `干净卸载` 入口，清理残留并打开备份文件夹供手动删除

## 环境要求

- Node.js 18+（建议 LTS）
- 开发：macOS / Windows
- 打包：支持 Windows 安装包、macOS DMG

## 开发

```bash
npm install
npm run dev
```

1. 「设置」填写模型服务 API Key（当前为[阿里云百炼](https://bailian.console.aliyun.com/)）  
2. 「平台登录」登录抖音 / 小红书（解析链接需要）  
3. 工作台粘贴链接解析，或手动贴文案 / 上传图后开始仿写  

```bash
npm run typecheck   # 类型检查
```

## 打包

```bash
# Windows 安装包 → release/
npm run dist

# macOS DMG → release/
npm run dist:mac
```

- Windows 安装目录内提供 `干净卸载.cmd`  
- macOS 与 `.app` 同级提供 `干净卸载.command`

## 数据与安全

- API Key 使用 Electron `safeStorage` 加密保存在本机，**不会**打进安装包  
- 账单与余额请在设置页打开对应服务控制台查看  
- 备份默认不含 API Key；换机后需重新填写 Key  
- 请勿将 `.env`、真实密钥提交到仓库

## 技术栈

- Electron + electron-vite  
- React + TypeScript  

## 开源协议

本项目采用 [MIT License](./LICENSE)。

允许商业使用、修改与二次分发；使用时请保留版权与许可声明（标注作者即可）。

Copyright (c) 2026 Delta
